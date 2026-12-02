"""Firma elettronica della domanda di adesione, fatta dentro l'app (senza servizi esterni).

ATTENZIONE, per chi legge fra un anno: NON è una firma qualificata. È una firma
elettronica semplice, rinforzata. In giudizio il suo valore è "liberamente
valutabile" (art. 20 CAD): se l'aderente la disconosce tocca all'associazione
dimostrare che ha firmato lui. Tutto quello che c'è qui serve a quello:
  - verificare il cellulare con un codice usa-e-getta (SMS; email solo se l'SMS
    non parte, e lo si scrive);
  - registrare quando e da dove è arrivata la firma e cosa ha dichiarato;
  - congelare la domanda con la sua impronta SHA-256 e sigillare il PDF firmato
    con il certificato dell'associazione, così ogni modifica successiva si vede.
Il riconoscimento è rafforzato dalla copia del documento d'identità (Allegato C).
"""
import base64
import binascii
import hashlib
import io
import logging
import os
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import EmailMessage
from django.db import transaction
from django.utils import timezone
from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import Image as RLImage
from reportlab.platypus import SimpleDocTemplate, Spacer, Table, TableStyle
from xml.sax.saxutils import escape

from . import sms
from .models import Adesione, CodiceFirma

logger = logging.getLogger(__name__)

DURATA_CODICE_MINUTI = 15
MAX_TENTATIVI = 5
MAX_CODICI_ORA = 5            # codici richiesti per domanda in un'ora (costo degli SMS)
ATTESA_NUOVO_CODICE = 60      # secondi prima di poterne chiedere un altro

# Quello che il firmatario dichiara quando firma: tutte obbligatorie.
CONSENSI = {
    'domanda': 'Ho letto la domanda di adesione completa, con gli allegati A, B e C, e la sottoscrivo.',
    'elettronica': 'Accetto di sottoscrivere la domanda con firma elettronica, confermata da un codice usa-e-getta '
                   'inviato al mio cellulare (o al mio indirizzo e-mail, se l\'SMS non parte), e di ricevere la '
                   'domanda firmata in formato elettronico (e-mail e area soci).',
}


class ErroreFirma(Exception):
    """Errore che si può mostrare al firmatario così com'è."""


# --- Codice usa-e-getta -----------------------------------------------------

def _impronta(valore):
    return hashlib.sha256(str(valore).encode()).hexdigest()


def numero_mascherato(numero):
    cifre = ''.join(c for c in str(numero or '') if c.isdigit())
    return f'••• ••• {cifre[-4:]}' if len(cifre) >= 4 else ''


def email_mascherata(email):
    nome, _, dominio = str(email or '').partition('@')
    if not dominio:
        return ''
    return f"{nome[:2]}{'•' * max(len(nome) - 2, 1)}@{dominio}"


def dove(canale, destinazione):
    return numero_mascherato(destinazione) if canale == CodiceFirma.SMS else email_mascherata(destinazione)


def _manda_email(adesione, codice):
    msg = EmailMessage(
        subject=f'Codice per firmare la domanda di adesione {adesione.numero}',
        body=(f'Ciao {adesione.nome},\n\n'
              f'il codice per firmare la domanda di adesione {adesione.numero} a CER Hub è:\n\n'
              f'    {codice}\n\n'
              f'Vale {DURATA_CODICE_MINUTI} minuti. Se non stai firmando tu, ignora questo messaggio.\n\n'
              'CER Hub – Comunità Energetica Rinnovabile\nCodice Fiscale 90076120097\nhttps://www.cerhub.it'),
        to=[adesione.email], reply_to=[settings.ADESIONI_EMAIL_ASSOCIAZIONE])
    msg.send(fail_silently=False)


def manda_codice(adesione):
    """Manda il codice al firmatario: per SMS al cellulare della domanda; se l'SMS non
    parte, per email (e lo dice). Restituisce dict(canale, dove, minuti, avviso?)."""
    if not adesione.da_firmare:
        raise ErroreFirma('La domanda è già stata firmata.')
    adesso = timezone.now()
    recenti = adesione.codici_firma.filter(creato_il__gte=adesso - timedelta(hours=1))
    ultimo = recenti.first()
    if ultimo and (adesso - ultimo.creato_il).total_seconds() < ATTESA_NUOVO_CODICE:
        raise ErroreFirma('Ti abbiamo appena mandato un codice: aspetta un minuto prima di chiederne un altro.')
    if recenti.count() >= MAX_CODICI_ORA:
        raise ErroreFirma('Hai chiesto troppi codici: riprova fra un\'ora.')

    codice = f'{secrets.randbelow(1_000_000):06d}'
    testo = (f'CER Hub: il codice per firmare la domanda di adesione {adesione.numero} è {codice}. '
             f'Vale {DURATA_CODICE_MINUTI} minuti. Se non stai firmando tu, ignora questo messaggio.')
    canale, destinazione, sms_id, avviso = None, None, '', None

    esito = sms.invia(adesione.cellulare, testo)
    if esito.get('inviato'):
        canale, destinazione, sms_id = CodiceFirma.SMS, adesione.cellulare, esito.get('id') or ''
    else:
        logger.warning('Codice di firma via SMS non inviato (adesione %s): %s', adesione.pk, esito.get('motivo'))
        try:
            _manda_email(adesione, codice)
        except Exception:
            logger.exception('Codice di firma via email non inviato (adesione %s)', adesione.pk)
        else:
            canale, destinazione = CodiceFirma.EMAIL, adesione.email
            avviso = 'Non siamo riusciti a mandarti l\'SMS: ti abbiamo mandato il codice per e-mail.'
    if not canale:
        raise ErroreFirma('In questo momento non riusciamo a mandarti il codice. Riprova tra qualche minuto.')

    with transaction.atomic():
        adesione.codici_firma.filter(usato=False).update(usato=True)   # ne vale uno solo
        CodiceFirma.objects.create(
            adesione=adesione, codice_hash=_impronta(codice), canale=canale, destinazione=destinazione,
            sms_id=sms_id, scade_il=adesso + timedelta(minutes=DURATA_CODICE_MINUTI))
        if adesione.stato == Adesione.COMPILATA:
            adesione.stato = Adesione.IN_FIRMA
            adesione.save(update_fields=['stato', 'aggiornata_il'])
    return {'canale': canale, 'dove': dove(canale, destinazione), 'minuti': DURATA_CODICE_MINUTI, 'avviso': avviso}


def codice_in_attesa(adesione):
    return adesione.codici_firma.filter(usato=False, scade_il__gt=timezone.now()).first()


def verifica_codice(adesione, codice):
    """Restituisce il CodiceFirma verificato (e lo brucia) oppure solleva ErroreFirma."""
    with transaction.atomic():
        riga = adesione.codici_firma.select_for_update().filter(usato=False).first()
        if not riga:
            raise ErroreFirma('Nessun codice in attesa: chiedine uno nuovo.')
        if riga.scade_il < timezone.now():
            raise ErroreFirma('Il codice è scaduto: chiedine uno nuovo.')
        if riga.tentativi >= MAX_TENTATIVI:
            riga.usato = True
            riga.save(update_fields=['usato'])
            raise ErroreFirma('Troppi tentativi: chiedi un codice nuovo.')
        dato = ''.join(c for c in str(codice or '') if c.isdigit())
        if not secrets.compare_digest(riga.codice_hash, _impronta(dato)):
            riga.tentativi += 1
            rimasti = MAX_TENTATIVI - riga.tentativi
            if rimasti <= 0:
                riga.usato = True
            riga.save(update_fields=['tentativi', 'usato'])
            raise ErroreFirma(f'Codice sbagliato: ti restano {rimasti} tentativi.' if rimasti > 0
                              else 'Codice sbagliato. Chiedine uno nuovo.')
        riga.usato = True
        riga.save(update_fields=['usato'])
    return riga


# --- Firma tracciata (facoltativa) -----------------------------------------

def prepara_firma_tracciata(dato):
    """Data-URL PNG dal browser -> bytes PNG puliti, oppure None."""
    if not dato or not str(dato).startswith('data:image/png;base64,'):
        return None
    try:
        grezzo = base64.b64decode(str(dato).split(',', 1)[1], validate=True)
    except (binascii.Error, ValueError):
        return None
    if len(grezzo) > 300_000:
        return None
    try:
        img = Image.open(io.BytesIO(grezzo))
        img.load()
        img = img.convert('RGBA')
    except Exception:
        return None
    if img.getbbox() is None or img.split()[-1].getbbox() is None:
        return None   # vuota
    img = img.crop(img.split()[-1].getbbox())
    out = io.BytesIO()
    img.save(out, format='PNG', optimize=True)
    return out.getvalue()


# --- Certificato del sigillo ------------------------------------------------

def _file_sigillo():
    return getattr(settings, 'FIRMA_SIGILLO_FILE', '') or os.path.join(settings.MEDIA_ROOT, '..', 'firma',
                                                                       'sigillo.p12')


def _crea_sigillo(percorso):
    """Certificato autofirmato "CER Hub" (10 anni) per sigillare i PDF firmati."""
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives.serialization import pkcs12
    from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

    chiave = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    nome = x509.Name([
        x509.NameAttribute(NameOID.COUNTRY_NAME, 'IT'),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, 'CER Hub'),
        x509.NameAttribute(NameOID.ORGANIZATION_IDENTIFIER, 'CF:IT-90076120097'),
        x509.NameAttribute(NameOID.COMMON_NAME, 'CER Hub'),
    ])
    adesso = timezone.now()
    cert = (x509.CertificateBuilder()
            .subject_name(nome).issuer_name(nome).public_key(chiave.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(adesso - timedelta(days=1)).not_valid_after(adesso + timedelta(days=3653))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(digital_signature=True, content_commitment=True, key_encipherment=False,
                                         data_encipherment=False, key_agreement=False, key_cert_sign=False,
                                         crl_sign=False, encipher_only=False, decipher_only=False), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.EMAIL_PROTECTION]), critical=False)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(chiave.public_key()), critical=False)
            .sign(chiave, hashes.SHA256()))
    os.makedirs(os.path.dirname(percorso), exist_ok=True)
    dati = pkcs12.serialize_key_and_certificates(b'cerhub-sigillo', chiave, cert, None,
                                                 serialization.NoEncryption())
    fd = os.open(percorso, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as f:
        f.write(dati)
    logger.info('Creato il certificato del sigillo: %s', percorso)


def _sigilla(pdf_bytes, adesione):
    from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
    from pyhanko.sign import fields, signers

    percorso = os.path.abspath(_file_sigillo())
    if not os.path.exists(percorso):
        _crea_sigillo(percorso)
    firmatario = signers.SimpleSigner.load_pkcs12(percorso)
    if firmatario is None:
        raise RuntimeError(f'Certificato del sigillo non leggibile: {percorso}')
    meta = signers.PdfSignatureMetadata(
        field_name='SigilloCERHub', md_algorithm='sha256', name='CER Hub', location='Albenga (SV)',
        reason=f'Sigillo della domanda di adesione {adesione.numero} firmata elettronicamente',
        contact_info=settings.ADESIONI_EMAIL_ASSOCIAZIONE,
        subfilter=fields.SigSeedSubFilter.PADES, certify=True,
        docmdp_permissions=fields.MDPPerm.NO_CHANGES)
    w = IncrementalPdfFileWriter(io.BytesIO(pdf_bytes))
    out = signers.sign_pdf(w, meta, signer=firmatario)
    return out.getvalue()


# --- PDF firmato ------------------------------------------------------------

def _riconosciuto_con(firma):
    if firma['canale'] == CodiceFirma.SMS:
        return (f"codice usa-e-getta di 6 cifre inviato via SMS al cellulare {firma['dove']} "
                f"indicato nella domanda (mittente \"{firma.get('mittente') or 'CER Hub'}\")")
    return (f"codice usa-e-getta di 6 cifre inviato per e-mail a {firma['dove']} "
            '(l\'SMS al cellulare non è partito)')


def _timbro(pagina, adesione, firma, immagine, pagina_attestato):
    """Disegna nel riquadro della firma il timbro "Firmato elettronicamente"."""
    larghezza = float(pagina.mediabox.width)
    altezza = float(pagina.mediabox.height)
    x = adesione.firma_x / 100 * larghezza
    w = adesione.firma_l / 100 * larghezza
    h = adesione.firma_h / 100 * altezza
    y = altezza - adesione.firma_y / 100 * altezza - h       # origine in basso a sinistra
    buf = io.BytesIO()
    c = rl_canvas.Canvas(buf, pagesize=(larghezza, altezza))
    verde = colors.HexColor('#00796b')
    if immagine:
        img = Image.open(io.BytesIO(immagine))
        hi = h * 0.52
        wi = min(w - 8, img.width * hi / img.height)
        hi = img.height * wi / img.width
        c.drawImage(rl_canvas.ImageReader(io.BytesIO(immagine)), x + 4, y + h - hi - 3, wi, hi, mask='auto')
        y_testo = y + h - hi - 10
    else:
        c.setFont('Helvetica-Oblique', 13)
        c.setFillColor(colors.HexColor('#1f2a2e'))
        c.drawString(x + 5, y + h - 16, adesione.nome_completo[:40])
        y_testo = y + h - 27
    c.setFillColor(verde)
    c.setFont('Helvetica-Bold', 6.6)
    c.drawString(x + 5, y_testo, 'FIRMATO ELETTRONICAMENTE')
    c.setFont('Helvetica', 6.4)
    c.setFillColor(colors.HexColor('#333333'))
    quando = timezone.localtime(firma['quando_dt'])
    c.drawString(x + 5, y_testo - 8, f'il {quando:%d/%m/%Y} alle {quando:%H:%M:%S} con codice '
                                     f"{'SMS' if firma['canale'] == CodiceFirma.SMS else 'e-mail'}")
    c.drawString(x + 5, y_testo - 16, f'Attestato di firma a pagina {pagina_attestato}')
    c.save()
    from pypdf import PdfReader
    return PdfReader(io.BytesIO(buf.getvalue())).pages[0]


def _attestato(adesione, firma, immagine, n_pagine_domanda):
    from .pdf import (ASSOCIAZIONE, BASE, ETICHETTA, GRIGIO, MINUTO, PICCOLO, SEZIONE, SOTTOTITOLO, TITOLO, Spunta,
                      _p)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm,
                            bottomMargin=18 * mm)
    L = doc.width
    quando = timezone.localtime(firma['quando_dt'])
    voci = [
        ('Domanda', f'{adesione.numero} – {adesione.intestatario}'),
        ('Firmata da', f'{adesione.nome_completo} (codice fiscale {adesione.codice_fiscale})'),
        ('Data e ora', f'{quando:%d/%m/%Y} alle {quando:%H:%M:%S} (ora italiana)'),
        ('Riconoscimento', _riconosciuto_con(firma)),
        ('Identità', 'copia del documento d\'identità del firmatario allegata alla domanda (Allegato C)'),
        ('Indirizzo di rete', firma.get('ip') or '—'),
        ('Browser', firma.get('browser') or '—'),
        ('Documento firmato', f'domanda-di-adesione-{adesione.numero}.pdf, pagine 1–{n_pagine_domanda} '
                              'di questo file'),
        ('Impronta SHA-256', firma['impronta']),
    ]
    righe = [[_p(escape(e), ETICHETTA), _p(escape(str(v)), BASE)] for e, v in voci]
    t = Table(righe, colWidths=[36 * mm, L - 36 * mm])
    t.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0),
                           ('BOTTOMPADDING', (0, 0), (-1, -1), 5), ('LINEBELOW', (0, 0), (-1, -2), 0.3,
                                                                    colors.HexColor('#c9d6d2'))]))
    s = [_p('Attestato di firma elettronica', TITOLO), Spacer(1, 4),
         _p('Comunità Energetica Rinnovabile “CER Hub”', SOTTOTITOLO), Spacer(1, 12), t, Spacer(1, 10),
         _p('Dichiarazioni del firmatario', SEZIONE)]
    dichiarazioni = Table([[Spunta(), _p(escape(testo), PICCOLO)] for testo in firma['consensi']],
                          colWidths=[6 * mm, L - 6 * mm])
    dichiarazioni.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0),
                                       ('BOTTOMPADDING', (0, 0), (-1, -1), 4)]))
    s.append(dichiarazioni)
    if immagine:
        s += [Spacer(1, 8), _p('Firma tracciata dal firmatario', SEZIONE)]
        img = Image.open(io.BytesIO(immagine))
        larghezza = min(70 * mm, img.width)
        r = RLImage(io.BytesIO(immagine), width=larghezza, height=img.height * larghezza / img.width)
        r.hAlign = 'LEFT'
        s.append(r)
    s += [Spacer(1, 14), _p(
        'Firma elettronica ai sensi del Regolamento (UE) 910/2014 (eIDAS) e del D.Lgs. 82/2005 (Codice '
        'dell’amministrazione digitale). La domanda e questo attestato sono conservati da CER Hub nell’area soci. '
        'L’impronta SHA-256 riportata sopra è quella della domanda prima della firma e permette di verificare che '
        'non sia stata modificata: l’indicazione “Firmato elettronicamente” nel riquadro della firma e questo '
        'attestato sono aggiunti dopo il calcolo dell’impronta. Il file è infine sigillato elettronicamente da '
        'CER Hub: qualunque modifica successiva rende il sigillo non valido.', MINUTO)]
    riga = (f"{ASSOCIAZIONE['nome']} · Codice Fiscale {ASSOCIAZIONE['cf']} · {ASSOCIAZIONE['sede']} · "
            f"{ASSOCIAZIONE['email']}")

    def piede(canvas, d):
        canvas.saveState()
        canvas.setFont('Helvetica', 7.5)
        canvas.setFillColor(GRIGIO)
        canvas.drawString(18 * mm, 10 * mm, riga)
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm,
                               f'Attestato di firma · pag. {n_pagine_domanda + d.page}')
        canvas.restoreState()
    doc.build(s, onFirstPage=piede, onLaterPages=piede)
    return buf.getvalue()


def costruisci_pdf_firmato(adesione, firma, immagine=None):
    """Domanda + timbro nel riquadro della firma + attestato, sigillato. Restituisce (bytes, impronta)."""
    from pypdf import PdfReader, PdfWriter

    adesione.pdf_modulo.open('rb')
    try:
        originale = adesione.pdf_modulo.read()
    finally:
        adesione.pdf_modulo.close()
    impronta = hashlib.sha256(originale).hexdigest()
    firma['impronta'] = impronta

    domanda = PdfReader(io.BytesIO(originale))
    n = len(domanda.pages)
    w = PdfWriter()
    w.append(domanda)
    indice = max(min(int(adesione.firma_pagina or 1), n), 1) - 1
    if adesione.firma_l and adesione.firma_h:
        w.pages[indice].merge_page(_timbro(w.pages[indice], adesione, firma, immagine, n + 1))
    w.append(PdfReader(io.BytesIO(_attestato(adesione, firma, immagine, n))))
    w.add_metadata({'/Title': f'Domanda di adesione CER Hub {adesione.numero} – firmata',
                    '/Author': 'CER Hub', '/Subject': f'Firmata elettronicamente da {adesione.nome_completo}'})
    out = io.BytesIO()
    w.write(out)
    return _sigilla(out.getvalue(), adesione), impronta
