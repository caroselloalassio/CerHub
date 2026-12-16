/* CER Hub – simulatore fotovoltaico condominiale: interfaccia e PDF di una pagina.
   Nessuna libreria esterna, nessun dato inviato: tutto il calcolo avviene nel browser. */
(function () {
  "use strict";
  var M = window.CerhubModello;
  if (!M) return;

  /* ---------- numeri e testi ---------- */
  function intero(n) { n = Math.round(n); var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); return (n < 0 ? "-" : "") + s; }
  function euro(n) { return intero(n) + " €"; }
  function euro2(n) { var v = Math.round(n * 100) / 100, i = Math.floor(Math.abs(v)), d = Math.round((Math.abs(v) - i) * 100); if (d === 100) { i += 1; d = 0; } return (v < 0 ? "-" : "") + intero(i) + "," + (d < 10 ? "0" : "") + d + " €"; }
  function dec(n, c) { return n.toFixed(c).replace(".", ","); }
  function anniTesto(a) { if (a === null) return "oltre 20 anni"; var m = Math.round(a * 2) / 2; return "circa " + (m % 1 ? dec(m, 1) : String(m)) + (m === 1 ? " anno" : " anni"); }
  function oggi() { var d = new Date(); function z(n) { return (n < 10 ? "0" : "") + n; } return z(d.getDate()) + "/" + z(d.getMonth() + 1) + "/" + d.getFullYear(); }
  function tettoTesto(t) { return t === "piano" ? "tetto piano" : "tetto a falde"; }
  function ogniQuanto(g) { if (g === null) return ""; if (g < 45) return "ogni " + Math.round(g) + " giorni circa"; return "ogni " + dec(g / 30.4, 1) + " mesi circa"; }

  var SCADENZA = "31 dicembre 2027";
  var NOTA_DETRAZIONE = "Detrazione al 50% (abitazione principale) e al 36% (altri immobili) per le spese del 2027: prevista dal disegno di legge di bilancio, ancora in attesa di approvazione definitiva.";
  function rataTesto(v) { return Math.abs(v - Math.round(v)) < 0.005 ? euro(v) : euro2(v); }
  function durataTesto(m) { return m % 12 === 0 ? (m / 12) + " anni" : m + " mesi"; }
  function detrTesto(u) { return "più la detrazione: " + euro(u.detrazionePrima) + " l'anno se è abitazione principale, " + euro(u.detrazioneAltri) + " negli altri casi"; }
  function pianoTesto(r) { var q = r.piano; return "quota di " + euro(r.perUnita.costo) + " in " + r.nRate + " rate da " + euro(q.rata) + ", prima rata dopo 2 mesi, nessuna spesa: TAN " + dec(q.tan, 2) + "%, TAEG " + dec(q.taeg, 2) + "%, totale dovuto " + euro(q.totale); }
  var IPOTESI = function (r) {
    var p = r.p;
    return "Stima indicativa, non è un preventivo. Ipotesi: produzione " + intero(M.RESA) + " kWh l'anno per kW (Liguria, valore prudente) con calo dello 0,5% l'anno; consumo medio " +
      intero(p.consumoCasa) + " kWh l'anno per appartamento e " + intero(p.consumoComune) + " kWh l'anno per le parti comuni; luce delle parti comuni " + dec(p.prezzoBolletta, 2) +
      " €/kWh; energia venduta al GSE (ritiro dedicato) " + dec(p.prezzoVendita, 2) + " €/kWh; tariffa incentivante GSE " + dec(r.tariffa.tip * 1000, 0) +
      " €/MWh (D.M. 414/2023, Nord Italia) più circa 10 €/MWh di contributo ARERA, per 20 anni; gestione " + dec(p.gestionePct, 1) +
      "% del costo ogni anno; detrazione fiscale in 10 anni al 50% per " + p.primeCase + " abitazioni principali e al 36% per le altre " + (p.unita - p.primeCase) + " unità (dipende anche dalla situazione fiscale di ciascun proprietario). " + NOTA_DETRAZIONE + " " +
      (p.rate ? "Rate: esempio con le condizioni di un finanziamento al consumo disponibile a dicembre 2026 (tasso di calcolo " + dec(p.tan, 2) + "%, nessuna spesa, rata arrotondata all'euro), chiesto da ciascun proprietario per la propria quota e soggetto all'approvazione della finanziaria; non è un'offerta di CER Hub. " : "") +
      "Prezzo dell'impianto: listino dicembre 2026 per un'installazione standard chiavi in mano, IVA 10% inclusa; ponteggi, linee vita, opere murarie e oneri del distributore si definiscono al sopralluogo. " +
      "Quote per appartamento in parti uguali: la ripartizione vera la decide l'assemblea (di norma per millesimi). Eventuali imposte sui ricavi non sono considerate. Prezzi di oggi, senza inflazione.";
  };

  /* ---------- PDF minimale (A4, Helvetica, una pagina) ---------- */
  var W1=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],W2=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
  var EXTRA = { "€": 128, "…": 133, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151 };
  function codice(ch) { var c = ch.charCodeAt(0); if (EXTRA[ch]) return EXTRA[ch]; return (c >= 32 && c < 256 && !(c >= 127 && c < 160)) ? c : 63; }
  function Pdf() { this.o = []; this.H = 841.89; this.W = 595.28; }
  Pdf.prototype.larghezza = function (s, size, bold) { var w = 0, t = bold ? W2 : W1; for (var i = 0; i < s.length; i++) w += t[codice(s.charAt(i)) - 32] || 0; return w * size / 1000; };
  Pdf.prototype.colore = function (hex, stroke) { var n = parseInt(hex.slice(1), 16); return ((n >> 16) / 255).toFixed(3) + " " + ((n >> 8 & 255) / 255).toFixed(3) + " " + ((n & 255) / 255).toFixed(3) + (stroke ? " RG" : " rg"); };
  Pdf.prototype.testo = function (x, y, s, size, o) {
    o = o || {}; var w = this.larghezza(s, size, o.bold);
    if (o.align === "r") x -= w; else if (o.align === "c") x -= w / 2;
    var hex = ""; for (var i = 0; i < s.length; i++) { var h = codice(s.charAt(i)).toString(16); hex += (h.length < 2 ? "0" : "") + h; }
    this.o.push(this.colore(o.color || "#222222") + " BT /" + (o.bold ? "F2" : "F1") + " " + size + " Tf " + x.toFixed(2) + " " + (this.H - y).toFixed(2) + " Td <" + hex + "> Tj ET");
    return w;
  };
  Pdf.prototype.righe = function (s, maxW, size, bold) {
    var parole = s.split(" "), out = [], riga = "";
    for (var i = 0; i < parole.length; i++) { var prova = riga ? riga + " " + parole[i] : parole[i]; if (this.larghezza(prova, size, bold) > maxW && riga) { out.push(riga); riga = parole[i]; } else riga = prova; }
    if (riga) out.push(riga); return out;
  };
  Pdf.prototype.paragrafo = function (x, y, s, maxW, size, o) { o = o || {}; var r = this.righe(s, maxW, size, o.bold), lh = o.lh || size * 1.28; for (var i = 0; i < r.length; i++) this.testo(x, y + i * lh, r[i], size, o); return y + r.length * lh; };
  Pdf.prototype.rett = function (x, y, w, h, fill) { this.o.push(this.colore(fill) + " " + x.toFixed(2) + " " + (this.H - y - h).toFixed(2) + " " + w.toFixed(2) + " " + h.toFixed(2) + " re f"); };
  Pdf.prototype.linea = function (x1, y1, x2, y2, col, lw) { this.o.push(this.colore(col, true) + " " + (lw || 0.6) + " w " + x1.toFixed(2) + " " + (this.H - y1).toFixed(2) + " m " + x2.toFixed(2) + " " + (this.H - y2).toFixed(2) + " l S"); };
  Pdf.prototype.cerchio = function (cx, cy, r, fill) { var k = 0.5523 * r, y = this.H - cy, f = function (n) { return n.toFixed(2); };
    this.o.push(this.colore(fill) + " " + f(cx + r) + " " + f(y) + " m " + f(cx + r) + " " + f(y + k) + " " + f(cx + k) + " " + f(y + r) + " " + f(cx) + " " + f(y + r) + " c " + f(cx - k) + " " + f(y + r) + " " + f(cx - r) + " " + f(y + k) + " " + f(cx - r) + " " + f(y) + " c " + f(cx - r) + " " + f(y - k) + " " + f(cx - k) + " " + f(y - r) + " " + f(cx) + " " + f(y - r) + " c " + f(cx + k) + " " + f(y - r) + " " + f(cx + r) + " " + f(y - k) + " " + f(cx + r) + " " + f(y) + " c f"); };
  Pdf.prototype.bytes = function (titolo) {
    var stream = this.o.join("\n"), t = "";
    for (var i = 0; i < titolo.length; i++) { var h = codice(titolo.charAt(i)).toString(16); t += (h.length < 2 ? "0" : "") + h; }
    var obj = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + this.W + " " + this.H + "] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>",
      "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
      "<< /Title <" + t + "> /Producer (CER Hub) >>"
    ];
    var out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", off = [];
    for (i = 0; i < obj.length; i++) { off.push(out.length); out += (i + 1) + " 0 obj\n" + obj[i] + "\nendobj\n"; }
    var xref = out.length; out += "xref\n0 " + (obj.length + 1) + "\n0000000000 65535 f \n";
    for (i = 0; i < off.length; i++) out += ("0000000000" + off[i]).slice(-10) + " 00000 n \n";
    out += "trailer\n<< /Size " + (obj.length + 1) + " /Root 1 0 R /Info 7 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
    var b = new Uint8Array(out.length); for (i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255; return b;
  };

  function creaPdf(r) {
    var d = new Pdf(), p = r.p, u = r.perUnita, e = r.energia, X = 36, R = d.W - 36, LW = R - X;
    var V = "#00796b", VS = "#004d40", VC = "#e6f4f1", CO = "#fd7563", GR = "#555555";
    /* testata */
    d.rett(0, 0, d.W, 96, V);
    d.testo(X, 38, "CER Hub", 22, { bold: true, color: "#ffffff" });
    d.testo(R, 34, "www.cerhub.it/condomini", 9, { color: "#ffffff", align: "r" });
    d.testo(X, 64, "Fotovoltaico in condominio: quanto costa, quanto rende", 15.5, { bold: true, color: "#ffffff" });
    d.testo(X, 82, "Simulazione per " + p.unita + " appartamenti  •  impianto da " + dec(p.kw, 0) + " kW su " + tettoTesto(p.tetto) + "  •  " + oggi(), 9.5, { color: "#ffffff" });

    /* tre numeri chiave */
    var bw = (LW - 20) / 3, by = 110, bh = 74, box = [
      ["COSTO PER APPARTAMENTO", p.rate ? rataTesto(u.rata) + " al mese" : euro(u.costo), p.rate ? "per " + durataTesto(p.mesi) + " (quota media)" : "una sola volta (quota media)"],
      ["RITORNO PER APPARTAMENTO", euro(u.nettoAnno) + " l'anno", "più detrazione: " + euro(u.detrazionePrima) + " (50%) o " + euro(u.detrazioneAltri) + " (36%)"],
      ["L'IMPIANTO SI RIPAGA IN", anniTesto(r.rientro), "poi rende ancora: l'incentivo dura 20 anni"]
    ];
    for (var i = 0; i < 3; i++) {
      var bx = X + i * (bw + 10);
      d.rett(bx, by, bw, bh, VC); d.rett(bx, by, 3, bh, i === 0 ? CO : V);
      d.testo(bx + 12, by + 18, box[i][0], 8, { bold: true, color: GR });
      d.testo(bx + 12, by + 43, box[i][1], 19, { bold: true, color: VS });
      d.testo(bx + 12, by + 61, box[i][2], 7.6, { color: GR });
    }

    /* due colonne: spese e rendimenti */
    var cw = (LW - 24) / 2, cx2 = X + cw + 24, y0 = 208;
    function titolo(x, y, s, w) { d.testo(x, y, s, 10.5, { bold: true, color: V }); d.linea(x, y + 5, x + w, y + 5, V, 1); }
    function voce(x, y, w, a, b, o) { o = o || {}; d.testo(x, y, a, o.size || 9, { bold: o.bold, color: o.color || "#222222" }); d.testo(x + w, y, b, o.size || 9, { bold: true, color: o.color || "#222222", align: "r" }); if (o.sub) d.testo(x, y + 10, o.sub, 7.4, { color: GR }); }
    titolo(X, y0, "QUANTO SI SPENDE", cw);
    var y = y0 + 22;
    voce(X, y, cw, "Impianto da " + dec(p.kw, 0) + " kW, chiavi in mano", euro(p.costo), { sub: "installazione e pratiche comprese, IVA 10% inclusa" }); y += 27;
    voce(X, y, cw, "Quota media per appartamento", euro(u.costo), { sub: "costo diviso in parti uguali tra " + p.unita + " appartamenti" }); y += 27;
    if (p.rate) {
      voce(X, y, cw, "A rate: " + r.nRate + " rate mensili per appartamento", euro(u.rata) + " al mese", { bold: true, color: VS, sub: "TAN " + dec(r.piano.tan, 2) + "%, TAEG " + dec(r.piano.taeg, 2) + "%, nessuna spesa, totale dovuto " + euro(r.piano.totale) }); y += 27;
      voce(X, y, cw, "Tutte le rate del condominio", euro(r.rata) + " al mese", { sub: "interessi totali " + euro(r.interessi) + (r.piano.fuoriPiano ? "; quota fuori dai limiti del piano (500-30.000 €)" : "") }); y += 27;
    }
    voce(X, y, cw, "Gestione, ogni anno", euro(r.gestione), { sub: "manutenzione, assicurazione, pratiche GSE" });

    titolo(cx2, y0, "QUANTO RENDE OGNI ANNO", cw);
    y = y0 + 22;
    voce(cx2, y, cw, "Luce delle parti comuni risparmiata", euro(r.risparmio), { sub: intero(e.autoconsumo) + " kWh usati subito da ascensore, luci, cancello" }); y += 27;
    voce(cx2, y, cw, "Energia venduta alla rete", euro(r.vendita), { sub: intero(e.immessa) + " kWh ritirati e pagati dal GSE" }); y += 27;
    voce(cx2, y, cw, "Incentivo GSE sull'energia condivisa", euro(r.incentivo), { sub: intero(e.condivisa) + " kWh consumati nelle case mentre l'impianto produce" }); y += 27;
    d.linea(cx2, y - 8, cx2 + cw, y - 8, "#bbbbbb", 0.5);
    voce(cx2, y + 2, cw, "Totale per il condominio", euro(r.benefici), { bold: true, color: VS, size: 10 }); y += 20;
    voce(cx2, y, cw, "Detrazione fiscale dei proprietari (50% / 36%)", euro(r.detrazioneAnno), { sub: "per 10 anni; per il 2027 in attesa di approvazione" });

    /* grafico */
    var gy = 372; titolo(X, gy, "IL CONTO DEL CONDOMINIO, ANNO PER ANNO", LW);
    d.testo(R, gy, "In 20 anni: " + (r.guadagno20 >= 0 ? "+ " : "") + euro(r.guadagno20) + "  (" + euro(u.guadagno20) + " per appartamento)", 9.5, { bold: true, color: VS, align: "r" });
    var top = gy + 22, alt = 104, s = r.saldo, mx = 0, mn = 0;
    for (i = 0; i < s.length; i++) { if (s[i] > mx) mx = s[i]; if (s[i] < mn) mn = s[i]; }
    var scala = alt / ((mx - mn) || 1), zero = top + mx * scala, passo = LW / 21, lb = passo * 0.66;
    for (i = 0; i < s.length; i++) {
      var hh = Math.abs(s[i]) * scala, x = X + i * passo + (passo - lb) / 2;
      if (hh > 0.3) d.rett(x, s[i] >= 0 ? zero - hh : zero, lb, hh, s[i] >= 0 ? "#00a47f" : CO);
      if (i % 5 === 0) d.testo(x + lb / 2, top + alt + 12, i === 0 ? "oggi" : i + " anni", 7.5, { color: GR, align: "c" });
    }
    d.linea(X, zero, R, zero, "#888888", 0.5);
    d.testo(X + passo * 0.2, s[0] < 0 ? zero - 5 : top + 8, s[0] < 0 ? "spesa iniziale " + euro(-s[0]) : "nessuna spesa iniziale", 7.5, { color: s[0] < 0 ? CO : GR, bold: true });
    d.testo(X, top + alt + 26, p.rate ? "Ogni barra è il saldo dall'inizio: benefici e detrazioni meno rate e gestione." : "Ogni barra è il saldo dall'inizio: benefici e detrazioni meno spesa iniziale e gestione. Dove diventa verde, l'impianto si è ripagato.", 7.6, { color: GR });

    /* due riquadri di testo */
    var ty = 548; titolo(X, ty, "COME FUNZIONA", cw); titolo(cx2, ty, "DA SAPERE PRIMA DI VOTARE", cw);
    function punti(x, yy, arr) { for (var j = 0; j < arr.length; j++) { d.cerchio(x + 3, yy - 2.6, 1.8, V); yy = d.paragrafo(x + 11, yy, arr[j], cw - 11, 8.6, { lh: 11 }) + 4; } return yy; }
    punti(X, ty + 22, [
      "I pannelli vanno sul tetto comune. In casa non si tocca nulla: stesso contatore, stesso fornitore, stessa bolletta.",
      "L'energia serve prima ascensore e luci; quella in più va in rete e viene pagata.",
      "Quando in casa si consuma mentre l'impianto produce, il GSE paga in più un incentivo per 20 anni. Con questo impianto matura 1.000 kWh incentivati " + ogniQuanto(r.giorniPerMwh) + ".",
      "Tutte le somme arrivano al condominio e abbassano le spese di ciascuno."
    ]);
    punti(cx2, ty + 22, [
      "Scadenza: l'incentivo si può chiedere al GSE fino al " + SCADENZA + " (o prima, se si esaurisce la potenza prevista di 5 GW). L'impianto deve essere in funzione per quella data.",
      "In assemblea basta la maggioranza dei presenti che rappresenti almeno metà dei millesimi (art. 1120 c.c.).",
      "La detrazione fiscale si somma all'incentivo: 50% sull'abitazione principale, 36% negli altri casi, in 10 anni (per il 2027 in attesa di approvazione).",
      "CER Hub segue pratiche GSE e rendiconto annuale. Valutazione gratuita: info@cerhub.it"
    ]);

    /* note */
    d.linea(X, 708, R, 708, "#cccccc", 0.5);
    d.paragrafo(X, 719, IPOTESI(r), LW, 6.7, { color: "#666666", lh: 8.4 });
    d.rett(0, d.H - 30, d.W, 30, VS);
    d.testo(d.W / 2, d.H - 12, "CER Hub  •  Codice Fiscale 90076120097  •  info@cerhub.it  •  www.cerhub.it/condomini", 8.5, { color: "#ffffff", align: "c" });
    return d.bytes("Fotovoltaico in condominio - costi e benefici - CER Hub");
  }

  /* ---------- interfaccia ---------- */
  function h(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  function modulo() {
    var D = M.DEFAULT;
    return '' +
      '<div class="chsim-campi">' +
        '<div class="chsim-campo"><label for="chsim-unita">Quanti appartamenti ci sono?</label>' +
          '<div class="chsim-riga"><input type="range" id="chsim-unita" min="' + M.UNITA_MIN + '" max="' + M.UNITA_MAX + '" step="1" value="' + D.unita + '"><output id="chsim-unita-v" for="chsim-unita"></output></div>' +
          '<small>Appartamenti, negozi e uffici del condominio.</small></div>' +
        '<div class="chsim-campo"><label for="chsim-kw">Quanto è grande l\'impianto?</label>' +
          '<div class="chsim-riga"><input type="range" id="chsim-kw" min="' + M.KW_MIN + '" max="' + M.KW_MAX + '" step="1" value="' + D.kw + '"><output id="chsim-kw-v" for="chsim-kw"></output></div>' +
          '<small id="chsim-kw-n"></small></div>' +
        '<div class="chsim-campo"><span class="chsim-etichetta">Com\'è il tetto?</span>' +
          '<div class="chsim-scelta" role="radiogroup" aria-label="Tipo di tetto">' +
            '<label><input type="radio" name="chsim-tetto" value="falde" checked><span>A falde (inclinato)</span></label>' +
            '<label><input type="radio" name="chsim-tetto" value="piano"><span>Piano (terrazzo)</span></label></div></div>' +
        '<div class="chsim-campo"><span class="chsim-etichetta">Come si paga?</span>' +
          '<div class="chsim-scelta" role="radiogroup" aria-label="Pagamento">' +
            '<label><input type="radio" name="chsim-paga" value="0" checked><span>Tutto subito</span></label>' +
            '<label><input type="radio" name="chsim-paga" value="1"><span>A rate</span></label></div>' +
          '<div class="chsim-rate" id="chsim-rate" hidden>' +
            '<label for="chsim-mesi">Durata</label><select id="chsim-mesi"><option value="24">2 anni</option><option value="36">3 anni</option><option value="60">5 anni</option><option value="84">7 anni</option><option value="120" selected>10 anni</option></select>' +
            '<label for="chsim-tan">Tasso %</label><input type="number" id="chsim-tan" min="0" max="20" step="0.05" value="' + D.tan + '" inputmode="decimal">' +
          '</div></div>' +
      '</div>' +
      '<details class="chsim-avanzate"><summary>Ipotesi di calcolo (si possono cambiare)</summary><div class="chsim-campi chsim-campi--piccoli">' +
        '<div class="chsim-campo"><label for="chsim-casa">Consumo medio di un appartamento (kWh l\'anno)</label><input type="number" id="chsim-casa" min="300" max="8000" step="100" value="' + D.consumoCasa + '" inputmode="numeric"><small>Lo trovi in bolletta. Seconde case: di solito 800–1.500.</small></div>' +
        '<div class="chsim-campo"><label for="chsim-comune">Consumo delle parti comuni (kWh l\'anno)</label><input type="number" id="chsim-comune" min="0" max="100000" step="100" placeholder="stima automatica" inputmode="numeric"><small>Ascensore, luci scale, cancello: è nella bolletta condominiale.</small></div>' +
        '<div class="chsim-campo"><label for="chsim-prime">Quanti appartamenti sono abitazione principale?</label><input type="number" id="chsim-prime" min="0" max="60" step="1" placeholder="stima: metà" inputmode="numeric"><small>Per loro la detrazione fiscale è al 50%, per gli altri al 36%. Per il 2027 è in attesa di approvazione.</small></div>' +
        '<div class="chsim-campo"><label for="chsim-costo">Costo dell\'impianto (€, IVA inclusa)</label><input type="number" id="chsim-costo" min="1000" max="500000" step="100" placeholder="prezzo di listino" inputmode="numeric"><small>Se avete già un preventivo, scrivetelo qui.</small></div>' +
        '<div class="chsim-campo"><label for="chsim-vendita">Prezzo dell\'energia venduta (€/kWh)</label><input type="number" id="chsim-vendita" min="0.03" max="0.30" step="0.01" value="' + D.prezzoVendita + '" inputmode="decimal"><small>Nel 2026 è stato molto più alto: 0,09 è un valore prudente.</small></div>' +
      '</div></details>';
  }

  function leggi(el) {
    function v(id) { var n = el.querySelector("#" + id); return n ? n.value : ""; }
    function scelto(nome) { var n = el.querySelector('input[name="' + nome + '"]:checked'); return n ? n.value : ""; }
    function num(id) { var s = String(v(id)).replace(",", "."); return s === "" || isNaN(Number(s)) ? null : Number(s); }
    var i = { unita: num("chsim-unita"), kw: num("chsim-kw"), tetto: scelto("chsim-tetto"), rate: scelto("chsim-paga") === "1", mesi: num("chsim-mesi"), consumoComune: num("chsim-comune"), costo: num("chsim-costo"), primeCase: num("chsim-prime") };
    var tan = num("chsim-tan"), casa = num("chsim-casa"), ven = num("chsim-vendita");
    if (tan !== null) i.tan = tan; if (casa !== null) i.consumoCasa = casa; if (ven !== null) i.prezzoVendita = ven;
    return i;
  }

  function grafico(r) {
    var s = r.saldo, W = 420, H = 150, mx = 0, mn = 0, i, out = "";
    for (i = 0; i < s.length; i++) { if (s[i] > mx) mx = s[i]; if (s[i] < mn) mn = s[i]; }
    var sc = (H - 30) / ((mx - mn) || 1), zero = 6 + mx * sc, passo = W / 21;
    for (i = 0; i < s.length; i++) {
      var hh = Math.max(0.5, Math.abs(s[i]) * sc), x = i * passo + passo * 0.17;
      out += '<rect x="' + x.toFixed(1) + '" y="' + (s[i] >= 0 ? zero - hh : zero).toFixed(1) + '" width="' + (passo * 0.66).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="1.5" fill="' + (s[i] >= 0 ? "#00a47f" : "#fd7563") + '"><title>' + (i === 0 ? "Oggi" : "Dopo " + i + (i === 1 ? " anno" : " anni")) + ": " + euro(s[i]) + '</title></rect>';
      if (i % 5 === 0) out += '<text x="' + (i === 20 ? W : i === 0 ? 0 : x + passo * 0.33).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="' + (i === 20 ? "end" : i === 0 ? "start" : "middle") + '" font-size="10" fill="#555">' + (i === 0 ? "oggi" : i + " anni") + '</text>';
    }
    out += '<line x1="0" x2="' + W + '" y1="' + zero.toFixed(1) + '" y2="' + zero.toFixed(1) + '" stroke="#888" stroke-width="0.6"/>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Saldo del condominio anno per anno: da ' + h(euro(s[0])) + ' oggi a ' + h(euro(s[20])) + ' dopo 20 anni">' + out + '</svg>';
  }

  function risultati(r, urlContatto) {
    var p = r.p, u = r.perUnita, e = r.energia;
    function k(cl, l, v, s) { return '<div class="chsim-k ' + cl + '"><span class="chsim-k-l">' + l + '</span><strong>' + v + '</strong><span class="chsim-k-s">' + s + '</span></div>'; }
    function tr(a, b, sub, cl) { return '<tr' + (cl ? ' class="' + cl + '"' : '') + '><th scope="row">' + a + (sub ? '<small>' + sub + '</small>' : '') + '</th><td>' + b + '</td></tr>'; }
    var out = '<div class="chsim-kpi">' +
      k("chsim-k--costo", "Costo per appartamento", p.rate ? h(rataTesto(u.rata)) + ' <em>al mese</em>' : h(euro(u.costo)), p.rate ? "per " + durataTesto(p.mesi) + ", quota media" : "una sola volta, quota media") +
      k("", "Ritorno per appartamento", h(euro(u.nettoAnno)) + " <em>l'anno</em>", h(detrTesto(u))) +
      k("", "L'impianto si ripaga in", h(anniTesto(r.rientro)), "l'incentivo GSE dura 20 anni") +
      k("", "Guadagno in 20 anni", h(euro(r.guadagno20)), h(euro(u.guadagno20)) + " per appartamento, tolte tutte le spese") + '</div>';
    if (p.rate) {
      var tot = u.nettoMese + u.detrazioneAltri / 12, totPrima = u.nettoMese + u.detrazionePrima / 12, max = Math.max(u.rata, tot) || 1;
      out += '<div class="chsim-mese"><h4>Ogni mese, per appartamento</h4>' +
        '<div class="chsim-barra"><span>Rata</span><i style="width:' + (u.rata / max * 100).toFixed(0) + '%" class="chsim-b-rata"></i><b>' + h(euro2(u.rata)) + '</b></div>' +
        '<div class="chsim-barra"><span>Ritorno</span><i style="width:' + (tot / max * 100).toFixed(0) + '%" class="chsim-b-rit"></i><b>' + h(euro2(tot)) + '</b></div>' +
        '<p>' + (tot >= u.rata ? "Il ritorno medio copre la rata: l'impianto si paga da solo già durante le rate." : "Durante le rate il ritorno copre " + (tot / u.rata * 100).toFixed(0) + "% della rata; finite le rate resta tutto il ritorno.") +
        ' Il ritorno comprende la detrazione al 36%; con l\'abitazione principale (50%) sale a ' + h(euro2(totPrima)) + '.</p>' +
        '<p>Esempio di rata: ' + h(pianoTesto(r)) + '. Per tutto il condominio: ' + h(euro(r.rata)) + ' al mese, interessi totali ' + h(euro(r.interessi)) + '.' +
        (r.piano.fuoriPiano ? ' Attenzione: la quota è fuori dai limiti abituali di un finanziamento (da 500 a 30.000 €).' : '') +
        ' Condizioni di un finanziamento al consumo disponibile a dicembre 2026, chiesto da ciascun proprietario e soggetto all\'approvazione della finanziaria. Non è un\'offerta di CER Hub.</p></div>';
    }
    out += '<div class="chsim-dettaglio"><table class="chsim-tab"><caption>Quanto si spende</caption><tbody>' +
      tr("Impianto da " + dec(p.kw, 0) + " kW, chiavi in mano", h(euro(p.costo)), "installazione e pratiche comprese, IVA 10% inclusa") +
      tr("Quota media per appartamento", h(euro(u.costo)), "diviso in parti uguali tra " + p.unita) +
      (p.rate ? tr("Oppure a rate, per appartamento", h(euro(u.rata)) + " al mese", r.nRate + " rate; tutto il condominio " + h(euro(r.rata)) + " al mese") : "") +
      tr("Gestione, ogni anno", h(euro(r.gestione)), "manutenzione, assicurazione, pratiche GSE") +
      '</tbody></table><table class="chsim-tab"><caption>Quanto rende ogni anno</caption><tbody>' +
      tr("Luce delle parti comuni risparmiata", h(euro(r.risparmio)), intero(e.autoconsumo) + " kWh usati subito da ascensore e luci") +
      tr("Energia venduta alla rete", h(euro(r.vendita)), intero(e.immessa) + " kWh ritirati e pagati dal GSE") +
      tr("Incentivo GSE sull'energia condivisa", h(euro(r.incentivo)), intero(e.condivisa) + " kWh consumati nelle case mentre l'impianto produce") +
      tr("Totale per il condominio", h(euro(r.benefici)), "", "chsim-tot") +
      tr("Detrazione fiscale dei proprietari (50% / 36%)", h(euro(r.detrazioneAnno)), "per 10 anni, nella dichiarazione dei redditi") +
      '</tbody></table></div>' +
      '<p class="chsim-note chsim-note--detr">' + h(NOTA_DETRAZIONE) + '</p>' +
      '<p class="chsim-mwh"><strong>Quanto vale davvero l\'incentivo GSE?</strong> Questo condominio matura 1 MWh incentivato (1.000 kWh) ' + h(ogniQuanto(r.giorniPerMwh)) + ': ' + dec(e.condivisa / 1000, 1) + ' MWh l\'anno, pagati ' + dec(r.tariffa.totale * 1000, 0) + ' € l\'uno. L\'incentivo è solo una delle tre voci: il resto arriva dalla luce risparmiata e dall\'energia venduta.</p>' +
      '<div class="chsim-grafico"><h4>Il conto del condominio, anno per anno</h4>' + grafico(r) + '<p>' + (p.rate ? "Saldo dall'inizio: benefici e detrazioni meno rate e gestione." : "Saldo dall'inizio: dove le barre diventano verdi, l'impianto si è ripagato.") + '</p></div>' +
      '<div class="chsim-azioni"><button type="button" class="chsim-btn chsim-btn--pdf" id="chsim-pdf">Scarica il riepilogo in PDF (1 pagina)</button>' +
      '<a class="chsim-btn chsim-btn--contatto" href="' + h(urlContatto) + '">Chiedi la valutazione gratuita</a></div>' +
      '<p class="chsim-note">' + h(IPOTESI(r)) + '</p>';
    return out;
  }

  function scarica(r) {
    var bytes = creaPdf(r), nome = "fotovoltaico-condominio-" + r.p.unita + "-appartamenti-" + dec(r.p.kw, 0) + "kw.pdf";
    var blob = new Blob([bytes], { type: "application/pdf" }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = nome; a.rel = "noopener"; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 60000);
    try { if (typeof window.gtag === "function") window.gtag("event", "file_download", { file_name: nome, file_extension: "pdf", link_text: "simulatore condomini" }); } catch (err) {}
  }

  function avvia(el) {
    var urlContatto = el.getAttribute("data-contatto") || "/partecipa/";
    el.innerHTML = '<form class="chsim-form" novalidate onsubmit="return false">' + modulo() + '</form><div class="chsim-ris" aria-live="polite"></div>';
    var ris = el.querySelector(".chsim-ris"), ultimo = null;
    function aggiorna() {
      var i = leggi(el); ultimo = M.calcola(i);
      el.querySelector("#chsim-unita-v").textContent = ultimo.p.unita;
      el.querySelector("#chsim-kw-v").textContent = dec(ultimo.p.kw, 0) + " kW";
      el.querySelector("#chsim-kw-n").textContent = "Circa " + Math.round(ultimo.p.kw * 1000 / 465) + " pannelli: servono " + Math.round(ultimo.p.kw * (ultimo.p.tetto === "piano" ? 9 : 5.5)) + " m² di tetto libero. Produce circa " + intero(ultimo.energia.prodotta) + " kWh l'anno.";
      el.querySelector("#chsim-rate").hidden = !ultimo.p.rate;
      el.querySelector("#chsim-costo").placeholder = "listino: " + intero(ultimo.listino);
      el.querySelector("#chsim-comune").placeholder = "stima: " + intero(2500 + 150 * ultimo.p.unita);
      ris.innerHTML = risultati(ultimo, urlContatto);
    }
    el.addEventListener("input", aggiorna); el.addEventListener("change", aggiorna);
    el.addEventListener("click", function (ev) { var t = ev.target; if (t && t.id === "chsim-pdf" && ultimo) { ev.preventDefault(); try { scarica(ultimo); } catch (err) { t.textContent = "Non riesco a creare il PDF su questo dispositivo"; } } });
    aggiorna();
    el.className += " chsim--pronto";
  }

  function tutti() { var n = document.querySelectorAll(".chsim[data-chsim]"); for (var i = 0; i < n.length; i++) if (!n[i].getAttribute("data-avviato")) { n[i].setAttribute("data-avviato", "1"); avvia(n[i]); } }
  window.CerhubSimulatore = { creaPdf: creaPdf, avvia: tutti };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tutti); else tutti();
})();
