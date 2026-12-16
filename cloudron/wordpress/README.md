# Plugin WordPress `cerhub-site` (www.cerhub.it)

Plugin dell'associazione per il sito informativo www.cerhub.it:

- banner di consenso ai cookie senza servizi esterni (stesso cookie `cerhub_consent`
  usato dall'area soci app.cerhub.it);
- Google Analytics e Jetpack Stats caricati solo dopo il consenso;
- antispam del modulo di contatto (Contact Form 7) senza servizi esterni:
  campo-trappola e controllo sul tempo di compilazione;
- piè di pagina con Privacy Policy, Cookie Policy, "Preferenze cookie" e Codice Fiscale.

Installazione/aggiornamento: copiare la cartella `cerhub-site` in
`wp-content/plugins/` del sito (sul server Cloudron:
`/home/yellowtent/appsdata/<id app www.cerhub.it>/data/wp-content/plugins/`),
proprietario `www-data`.

# Plugin WordPress `cerhub-simulatore` (pagina Condomìni)

Shortcode `[cerhub_simulatore_condominio contatto="#cerhub-lead"]`: simulatore del fotovoltaico
condominiale in autoconsumo collettivo (costo a testa, ritorno annuo, rientro, guadagno a 20 anni)
con riepilogo PDF di una pagina generato nel browser. Nessun servizio esterno,
nessun dato raccolto.

- `modello.js`: ipotesi e calcolo (prezzi di listino 6-20 kW, produzione, energia condivisa,
  tariffa GSE). Si prova anche con Node: `require('./modello.js').calcola({unita:20,kw:20})`.
- `simulatore.js`: interfaccia e PDF; `simulatore.css`: stile.
- I prezzi dell'impianto vanno aggiornati in `PREZZI` quando cambia il listino; la scadenza
  dell'incentivo (31/12/2027) è nella costante `SCADENZA` e nel testo della pagina.
- Detrazione fiscale: 50% per le abitazioni principali, 36% per le altre unità (`DETR_PRIMA`, `DETR_ALTRI`).
- Prezzo: forbice dal listino a +10% (`FORBICE`); il sopralluogo gratuito chiarisce l'importo reale. Pagamento una
  tantum o a rate condominiali (`RATE_CONDOMINIALI`, esempi su 12 e 24 mesi): nessun finanziamento.
- Servizio di CER Hub: 10% dell'incentivo GSE (`CERHUB_PCT`), già tolto dai risultati.
- Versione 1.2.0 del 16/12/2026. A ogni modifica aumentare la versione nel file PHP (cache dei browser).
- `stampa/`: sorgenti HTML del volantino A5 e della traccia A4 per le assemblee (PDF con Chrome, stampa con sfondi).
- Installato il 16/12/2026 caricando lo ZIP dal pannello WordPress.com (Jetpack). Il contenuto
  della pagina "Condomìni" (id 221) è in `pagine/condomini.html`.
