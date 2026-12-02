import logging

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import redirect_to_login
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from . import firma as firma_el
from . import services
from .forms import AdesioneAziendaForm, AdesionePrivatoForm
from .models import Adesione

logger = logging.getLogger(__name__)

MAX_DOMANDE_ORA = 6          # per indirizzo IP

FORMS = {Adesione.PRIVATO: AdesionePrivatoForm, Adesione.AZIENDA: AdesioneAziendaForm}


def _ip(request):
    inoltrato = request.META.get('HTTP_X_FORWARDED_FOR', '')
    return (inoltrato.split(',')[0].strip() if inoltrato else request.META.get('REMOTE_ADDR')) or None


def _mie_in_sessione(request):
    return request.session.get('adesioni', [])


def _ricorda(request, adesione):
    elenco = _mie_in_sessione(request)
    if str(adesione.token) not in elenco:
        request.session['adesioni'] = (elenco + [str(adesione.token)])[-10:]


def _accesso(request, adesione):
    """Chi può vedere la domanda: lo staff, l'utente a cui appartiene, il browser che
    l'ha compilata e chi ha il link personale finché questo è valido."""
    u = request.user
    if u.is_authenticated and (u.is_staff or adesione.utente_id == u.pk):
        return True
    if str(adesione.token) in _mie_in_sessione(request) and services.link_ancora_valido(adesione):
        return True
    return services.link_ancora_valido(adesione)


def _carica(request, token):
    """Restituisce (adesione, None) oppure (None, risposta di reindirizzamento al login)."""
    adesione = get_object_or_404(Adesione, token=token)
    if _accesso(request, adesione):
        return adesione, None
    if request.user.is_authenticated:
        raise Http404
    messages.info(request, 'Per vedere questa domanda accedi all\'area soci.')
    return None, redirect_to_login(request.get_full_path())


def _contesto(**extra):
    return {'email_associazione': settings.ADESIONI_EMAIL_ASSOCIAZIONE, **extra}


def scelta(request):
    return render(request, 'adesioni/scelta.html', _contesto())


def _iniziali(request):
    u = request.user
    if not u.is_authenticated:
        return {}
    return {'nome': u.first_name, 'cognome': u.last_name, 'email': u.email, 'cellulare': u.phone or '',
            'codice_fiscale': (u.fiscal_code or '') if u.legal_type == 'PRIVATE' else ''}


def _salva(request, form, adesione_esistente=None):
    """Salva la domanda, normalizza le foto, rigenera il PDF."""
    with transaction.atomic():
        adesione = form.save(commit=False)
        for nome in ('doc_fronte', 'doc_retro'):
            caricato = form.cleaned_data.get(nome)
            if caricato and hasattr(caricato, 'read') and nome in form.changed_data:
                immagine = services.prepara_immagine(caricato)
                if adesione_esistente and getattr(adesione_esistente, nome):
                    getattr(adesione_esistente, nome).delete(save=False)
                getattr(adesione, nome).save(f'{nome}.jpg', immagine, save=False)
        if adesione_esistente is None:
            adesione.ip = _ip(request)
            adesione.user_agent = request.META.get('HTTP_USER_AGENT', '')[:300]
            if request.user.is_authenticated and not request.user.is_staff:
                adesione.utente = request.user
        adesione.save()
        services.rigenera_pdf(adesione)
    return adesione


@never_cache
def compila(request, tipo):
    Form = FORMS[tipo]
    if request.method == 'POST':
        chiave = f'adesioni:ip:{_ip(request)}'
        if cache.get(chiave, 0) >= MAX_DOMANDE_ORA:
            messages.error(request, 'Troppe domande inviate da questa connessione: riprova più tardi.')
            return redirect('adesioni:scelta')
        form = Form(request.POST, request.FILES)
        if form.is_valid():
            try:
                adesione = _salva(request, form)
            except ValidationError as exc:
                form.add_error(None, exc)
            else:
                cache.set(chiave, cache.get(chiave, 0) + 1, 3600)
                _ricorda(request, adesione)
                request.session['ga_events'] = ['generate_lead']
                try:
                    services.invia_mail_riprendi(adesione)
                except Exception:
                    logger.exception('Email di riepilogo non inviata (adesione %s)', adesione.pk)
                try:
                    services.pulizia()
                except Exception:
                    logger.exception('Pulizia delle domande non firmate non riuscita')
                return redirect('adesioni:riepilogo', token=adesione.token)
    else:
        form = Form(initial=_iniziali(request))
    return render(request, 'adesioni/modulo.html', _contesto(form=form, tipo=tipo, modifica=False))


@never_cache
def modifica(request, token):
    adesione, risposta = _carica(request, token)
    if risposta:
        return risposta
    if not adesione.da_firmare:
        messages.info(request, 'La domanda è già stata firmata e non può più essere modificata.')
        return redirect('adesioni:riepilogo', token=token)
    Form = FORMS[adesione.tipo]
    if request.method == 'POST':
        form = Form(request.POST, request.FILES, instance=adesione)
        if form.is_valid():
            try:
                precedente = Adesione.objects.get(pk=adesione.pk)
                if precedente.stato == Adesione.IN_FIRMA:
                    services.annulla_firma(adesione)
                adesione = _salva(request, form, adesione_esistente=precedente)
            except ValidationError as exc:
                form.add_error(None, exc)
            else:
                messages.success(request, 'Dati aggiornati: controlla la domanda e firmala.')
                return redirect('adesioni:riepilogo', token=token)
    else:
        form = Form(instance=adesione)
    return render(request, 'adesioni/modulo.html', _contesto(form=form, tipo=adesione.tipo, modifica=True,
                                                               adesione=adesione))


@never_cache
def riepilogo(request, token):
    adesione, risposta = _carica(request, token)
    if risposta:
        return risposta
    return render(request, 'adesioni/riepilogo.html', _contesto(
        adesione=adesione, consensi=firma_el.CONSENSI,
        codice_attivo=adesione.da_firmare and firma_el.codice_in_attesa(adesione) is not None))


def _chiave_consensi(adesione):
    return f'adesioni:consensi:{adesione.token}'


@require_POST
def firma(request, token):
    """Il firmatario conferma le dichiarazioni e chiede il codice (o uno nuovo)."""
    adesione, risposta = _carica(request, token)
    if risposta:
        return risposta
    if not adesione.da_firmare:
        return redirect('adesioni:riepilogo', token=token)
    if request.POST.get('nuovo') and request.session.get(_chiave_consensi(adesione)):
        pass  # nuovo codice dalla pagina del codice: le dichiarazioni sono già state confermate
    elif not all(request.POST.get(f'consenso_{k}') for k in firma_el.CONSENSI):
        messages.error(request, 'Per firmare devi confermare entrambe le dichiarazioni.')
        return redirect('adesioni:riepilogo', token=token)
    request.session[_chiave_consensi(adesione)] = True
    _ricorda(request, adesione)
    try:
        esito = firma_el.manda_codice(adesione)
    except firma_el.ErroreFirma as exc:
        messages.error(request, str(exc))
        if firma_el.codice_in_attesa(adesione):
            return redirect('adesioni:codice', token=token)
        return redirect('adesioni:riepilogo', token=token)
    if esito.get('avviso'):
        messages.warning(request, esito['avviso'])
    return redirect('adesioni:codice', token=token)


@never_cache
def codice(request, token):
    """Inserimento del codice ricevuto: se è giusto la domanda è firmata."""
    adesione, risposta = _carica(request, token)
    if risposta:
        return risposta
    if not adesione.da_firmare:
        return redirect('adesioni:riepilogo', token=token)
    if not request.session.get(_chiave_consensi(adesione)):
        return redirect('adesioni:riepilogo', token=token)
    in_attesa = firma_el.codice_in_attesa(adesione)
    if request.method == 'POST':
        try:
            verificato = firma_el.verifica_codice(adesione, request.POST.get('codice'))
        except firma_el.ErroreFirma as exc:
            messages.error(request, str(exc))
            return redirect('adesioni:codice', token=token)
        try:
            adesione = services.concludi_firma(
                adesione.pk, codice=verificato, ip=_ip(request), browser=request.META.get('HTTP_USER_AGENT', ''),
                immagine=firma_el.prepara_firma_tracciata(request.POST.get('firma_tracciata')))
        except Exception:
            logger.exception('Firma non conclusa (adesione %s)', adesione.pk)
            messages.error(request, 'Il codice è corretto ma non siamo riusciti a preparare il documento firmato. '
                                    'Chiedi un nuovo codice e riprova tra qualche minuto: i tuoi dati sono salvati.')
            return redirect('adesioni:riepilogo', token=token)
        request.session.pop(_chiave_consensi(adesione), None)
        _ricorda(request, adesione)
        request.session['ga_events'] = ['sign_up']
        return redirect('adesioni:riepilogo', token=token)
    return render(request, 'adesioni/codice.html', _contesto(
        adesione=adesione, in_attesa=in_attesa,
        dove=firma_el.dove(in_attesa.canale, in_attesa.destinazione) if in_attesa else '',
        minuti=firma_el.DURATA_CODICE_MINUTI))


def ritorno(request, token):
    """Vecchio indirizzo di ritorno dal servizio di firma esterno: porta al riepilogo."""
    return redirect('adesioni:riepilogo', token=token)


FILES = {
    'domanda': ('pdf_modulo', 'domanda-di-adesione.pdf', 'application/pdf'),
    'firmata': ('pdf_firmato', 'domanda-di-adesione-firmata.pdf', 'application/pdf'),
    'documento-fronte': ('doc_fronte', 'documento-fronte.jpg', 'image/jpeg'),
    'documento-retro': ('doc_retro', 'documento-retro.jpg', 'image/jpeg'),
}


@never_cache
def documento(request, token, quale):
    adesione, risposta = _carica(request, token)
    if risposta:
        return risposta
    if quale not in FILES:
        raise Http404
    campo, nome, tipo = FILES[quale]
    f = getattr(adesione, campo)
    if not f:
        raise Http404
    try:
        aperto = f.open('rb')
    except FileNotFoundError:
        raise Http404
    risposta = FileResponse(aperto, content_type=tipo, as_attachment='scarica' in request.GET,
                            filename=f'{adesione.numero}-{nome}')
    risposta['X-Robots-Tag'] = 'noindex'
    return risposta


@login_required
def mie(request):
    adesioni = Adesione.objects.filter(utente=request.user).select_related('cer')
    return render(request, 'adesioni/mie.html', _contesto(adesioni=adesioni))
