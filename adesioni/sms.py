"""SMS dell'associazione (codice di firma delle adesioni) con Openapi SMS v2.

Configurazione da variabili d'ambiente (sul server in /app/data/env.sh):
    OPENAPI_SMS_TOKEN     token Bearer con lo scope POST:sms.openapi.com/IT-messages
                          (e GET:sms.openapi.com/messages per leggere l'esito)
    OPENAPI_SMS_MITTENTE  mittente APPROVATO su Openapi, 3-11 caratteri (predefinito "CER Hub")
    OPENAPI_SMS_SANDBOX   "true" per usare test.sms.openapi.com

Senza token gli SMS non partono e la firma ripiega sul codice per email.
"""
import logging
import re

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

RIFIUTATI = {'REJECTED', 'UNDELIVERABLE', 'EXPIRED'}


def _config():
    token = (getattr(settings, 'OPENAPI_SMS_TOKEN', '') or '').strip()
    if not token:
        return None
    sandbox = getattr(settings, 'OPENAPI_SMS_SANDBOX', False)
    return {
        'token': token,
        'mittente': (getattr(settings, 'OPENAPI_SMS_MITTENTE', '') or 'CER Hub').strip()[:11],
        'base': 'https://test.sms.openapi.com' if sandbox else 'https://sms.openapi.com',
    }


def configurato():
    return _config() is not None


def numero_e164(numero):
    """'347 490 5242', '0039347...', '+39 347...' -> '+393474905242'; None se inutilizzabile."""
    n = re.sub(r'[^\d+]', '', str(numero or '').strip())
    if n.startswith('00'):
        n = '+' + n[2:]
    if not n.startswith('+'):
        n = '+39' + re.sub(r'^39(?=3\d{8,9}$)', '', n)
    return n if re.fullmatch(r'\+\d{9,15}', n) else None


def invia(numero, testo, prova=False):
    """Manda un SMS. Restituisce dict(inviato, motivo?, id?, stato?, costo?).
    prova=True: Openapi simula l'invio (dryRun), non spedisce e non addebita."""
    cfg = _config()
    if not cfg:
        return {'inviato': False, 'motivo': 'SMS non configurati.'}
    destinatario = numero_e164(numero)
    if not destinatario:
        return {'inviato': False, 'motivo': 'Numero di cellulare non utilizzabile.'}

    corpo = {'sender': cfg['mittente'], 'recipient': destinatario, 'message': str(testo)}
    if prova:
        corpo['options'] = {'dryRun': True}
    percorso = '/IT-messages' if destinatario.startswith('+39') else '/WW-messages'
    try:
        r = requests.post(cfg['base'] + percorso, json=corpo, timeout=15, headers={
            'Authorization': f"Bearer {cfg['token']}", 'Accept': 'application/json'})
    except requests.RequestException as exc:
        logger.error('Openapi SMS non raggiungibile: %s', exc)
        return {'inviato': False, 'motivo': 'Servizio SMS non raggiungibile.'}
    try:
        dati = r.json()
    except ValueError:
        dati = {}
    m = (dati or {}).get('data') or {}
    if r.status_code >= 400:
        perche = (dati or {}).get('message') or f'HTTP {r.status_code}'
        logger.warning('Openapi SMS ha rifiutato l\'invio: %s', perche)
        return {'inviato': False, 'motivo': f'Openapi SMS: {str(perche)[:200]}'}
    if m.get('blocklisted'):
        return {'inviato': False, 'id': m.get('id'), 'motivo': 'Numero bloccato dal servizio SMS.'}
    if str(m.get('state') or '').upper() in RIFIUTATI:
        return {'inviato': False, 'id': m.get('id'), 'motivo': f"Openapi SMS: {m.get('state')}"}
    return {'inviato': True, 'id': m.get('id'), 'stato': m.get('state'),
            'costo': m.get('totalPrice', m.get('price')), 'prova': prova}


def stato(sms_id):
    """Stato di un SMS già mandato (NEW, PENDING, DELIVERED, ...)."""
    cfg = _config()
    if not cfg or not sms_id:
        return None
    try:
        r = requests.get(f"{cfg['base']}/messages/{sms_id}", timeout=10, headers={
            'Authorization': f"Bearer {cfg['token']}", 'Accept': 'application/json'})
        r.raise_for_status()
        d = r.json().get('data') or {}
        return {'stato': d.get('state'), 'consegnato_il': d.get('deliveredAt')}
    except (requests.RequestException, ValueError) as exc:
        return {'errore': str(exc)}
