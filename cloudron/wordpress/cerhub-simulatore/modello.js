/* CER Hub – simulatore fotovoltaico condominiale: modello di calcolo.
   Nessuna dipendenza. Usato dalla pagina (simulatore.js) e dai test (Node).

   Ipotesi (dicembre 2026), tutte prudenti e dichiarate nella pagina:
   - produzione 1.250 kWh per kW l'anno (Liguria), calo dello 0,5% l'anno;
   - profilo orario tipico di produzione e di consumo, 12 mesi x 24 ore, con
     giornate serene e coperte; energia condivisa ridotta del 10% per prudenza;
   - tariffa incentivante GSE (D.M. 414/2023, impianti fino a 200 kW):
     80 + max(0; 180 - prezzo zonale), al massimo 120 EUR/MWh, + 10 EUR/MWh
     per il fotovoltaico al Nord; contributo di valorizzazione ARERA 10 EUR/MWh;
   - prezzi dell'impianto: listino dicembre 2026 di un installatore del
     territorio, chiavi in mano, IVA 10% compresa (tabella PREZZI). */
(function (root) {
  "use strict";

  var KW_MIN = 6, KW_MAX = 20, UNITA_MIN = 4, UNITA_MAX = 60;

  /* Prezzo chiavi in mano IVA inclusa per 6..20 kW */
  var PREZZI = {
    falde: [8590, 9590, 10490, 11390, 13090, 13990, 16790, 17690, 18690, 20290, 21290, 22490, 23490, 24390, 25390],
    piano: [10490, 11690, 12790, 13990, 15890, 17090, 20090, 21290, 22490, 24390, 25590, 27090, 28390, 29590, 30790]
  };

  /* kWh per kW al mese (somma 1.260, riportata a RESA) */
  var RESA = 1250;
  var MESE_PV = [62, 76, 108, 122, 138, 143, 156, 143, 115, 86, 58, 53];
  var GIORNI = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var MEZZA_LUCE = [4.6, 5.2, 6.0, 6.8, 7.5, 7.8, 7.6, 7.0, 6.2, 5.4, 4.7, 4.4]; // ore di sole prima e dopo mezzogiorno
  var ORA_LEGALE = [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0];
  /* quota oraria dei consumi di casa (0..23) e peso dei mesi */
  var ORA_CASA = [28, 24, 22, 21, 21, 23, 30, 42, 46, 44, 43, 44, 50, 52, 44, 40, 40, 45, 54, 64, 68, 62, 50, 38];
  var MESE_CASA = [1.10, 1.00, 0.95, 0.90, 0.90, 1.00, 1.15, 1.10, 0.95, 0.92, 1.00, 1.08];
  /* tipi di giornata: [quota dei giorni, produzione rispetto alla media] */
  var GIORNATE = [[0.6, 1.35], [0.4, 0.475]];

  var DEFAULT = {
    unita: 20, kw: 20, tetto: "falde",
    rate: false, anni: 10, tan: 6.0,
    consumoCasa: 2200,       // kWh l'anno per appartamento
    consumoComune: null,     // kWh l'anno delle parti comuni (null = stima)
    detrazione: 36,          // % in 10 anni
    prezzoVendita: 0.09,     // EUR/kWh energia immessa (ritiro dedicato)
    prezzoBolletta: 0.28,    // EUR/kWh evitati sulle parti comuni
    costo: null,             // EUR IVA inclusa (null = listino)
    gestionePct: 1.5         // % del costo, ogni anno
  };

  function somma(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function limita(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.min(b, Math.max(a, v)); }

  function prezzoListino(kw, tetto) {
    var t = PREZZI[tetto === "piano" ? "piano" : "falde"];
    var k = limita(kw, KW_MIN, KW_MAX), i = Math.floor(k) - KW_MIN, f = k - Math.floor(k);
    if (i >= t.length - 1) return t[t.length - 1];
    return Math.round(t[i] + (t[i + 1] - t[i]) * f);
  }

  function tariffaGse(prezzoVendita) { // EUR/kWh sull'energia condivisa
    var pz = prezzoVendita * 1000;
    var tip = Math.min(120, 80 + Math.max(0, 180 - pz)) + 10;
    return { tip: tip / 1000, valorizzazione: 0.010, totale: (tip + 10) / 1000 };
  }

  /* kW prodotti da 1 kW nell'ora h del mese m (giornata media) */
  function profiloPv() {
    var tot = somma(MESE_PV), out = [];
    for (var m = 0; m < 12; m++) {
      var mezzo = 12.4 + ORA_LEGALE[m], L = MEZZA_LUCE[m], riga = [], s = 0, h;
      for (h = 0; h < 24; h++) {
        var d = Math.abs(h + 0.5 - mezzo);
        var v = d < L ? Math.pow(Math.cos(Math.PI / 2 * d / L), 1.3) : 0;
        riga.push(v); s += v;
      }
      var giorno = MESE_PV[m] * RESA / tot / GIORNI[m];
      for (h = 0; h < 24; h++) riga[h] = riga[h] / s * giorno;
      out.push(riga);
    }
    return out;
  }
  var PV = profiloPv();

  function energia(p) {
    var sOra = somma(ORA_CASA), pesoAnno = 0, m, h, g;
    for (m = 0; m < 12; m++) pesoAnno += MESE_CASA[m] * GIORNI[m];
    var comuneOra = p.consumoComune / 8760 * 0.8; // di giorno le parti comuni consumano un po' meno (le luci sono soprattutto serali)
    var prod = 0, auto = 0, imm = 0, cond = 0, condMese = [];
    for (m = 0; m < 12; m++) {
      var casaGiorno = p.unita * p.consumoCasa * MESE_CASA[m] / pesoAnno, cm = 0;
      for (h = 0; h < 24; h++) {
        var case_ = casaGiorno * ORA_CASA[h] / sOra;
        for (g = 0; g < GIORNATE.length; g++) {
          var giorni = GIORNI[m] * GIORNATE[g][0];
          var pv = PV[m][h] * p.kw * GIORNATE[g][1];
          var a = Math.min(pv, comuneOra), i = pv - a;
          var c = Math.min(i, case_ + (comuneOra - a));
          prod += pv * giorni; auto += a * giorni; imm += i * giorni; cm += c * giorni;
        }
      }
      cm *= 0.9; cond += cm; condMese.push(cm);
    }
    return { prodotta: prod, autoconsumo: auto, immessa: imm, condivisa: cond, condivisaMese: condMese };
  }

  function calcola(input) {
    var p = {}, k;
    for (k in DEFAULT) p[k] = (input && input[k] !== undefined && input[k] !== "") ? input[k] : DEFAULT[k];
    p.unita = Math.round(limita(p.unita, UNITA_MIN, UNITA_MAX));
    p.kw = limita(p.kw, KW_MIN, KW_MAX);
    p.tetto = p.tetto === "piano" ? "piano" : "falde";
    p.rate = !!p.rate;
    p.anni = Math.round(limita(p.anni, 1, 15));
    p.tan = limita(p.tan, 0, 15);
    p.consumoCasa = limita(p.consumoCasa, 300, 8000);
    p.consumoComune = (p.consumoComune === null) ? 2500 + 150 * p.unita : limita(p.consumoComune, 0, 100000);
    p.detrazione = limita(p.detrazione, 0, 50);
    p.prezzoVendita = limita(p.prezzoVendita, 0.03, 0.30);
    p.prezzoBolletta = limita(p.prezzoBolletta, 0.10, 0.60);
    p.gestionePct = limita(p.gestionePct, 0, 5);
    var listino = prezzoListino(p.kw, p.tetto);
    p.costo = (p.costo === null) ? listino : limita(p.costo, 1000, 500000);

    var e = energia(p), t = tariffaGse(p.prezzoVendita);
    var risparmio = e.autoconsumo * p.prezzoBolletta;
    var vendita = e.immessa * p.prezzoVendita;
    var incentivo = e.condivisa * t.totale;
    var benefici = risparmio + vendita + incentivo;
    var gestione = p.costo * p.gestionePct / 100;
    var detrTot = Math.min(p.costo, 96000 * p.unita) * p.detrazione / 100, detrAnno = detrTot / 10;

    var rata = 0, interessi = 0, nRate = p.anni * 12;
    if (p.rate) {
      var i = p.tan / 100 / 12;
      rata = i > 0 ? p.costo * i / (1 - Math.pow(1 + i, -nRate)) : p.costo / nRate;
      interessi = rata * nRate - p.costo;
    }

    /* conto anno per anno: saldo[0] = oggi */
    var saldo = [p.rate ? 0 : -p.costo], contanti = [-p.costo], ben20 = 0, y;
    for (y = 1; y <= 20; y++) {
      var b = benefici * Math.pow(0.995, y - 1) - gestione + (y <= 10 ? detrAnno : 0);
      ben20 += b;
      contanti.push(contanti[y - 1] + b);
      saldo.push(saldo[y - 1] + b - (p.rate && y <= p.anni ? rata * 12 : 0));
    }
    var rientro = null;
    for (y = 1; y <= 20; y++) if (contanti[y] >= 0) { rientro = y - 1 + (-contanti[y - 1]) / (contanti[y] - contanti[y - 1]); break; }

    var nettoAnno1 = benefici - gestione;
    return {
      p: p, listino: listino, energia: e, tariffa: t,
      risparmio: risparmio, vendita: vendita, incentivo: incentivo, benefici: benefici,
      gestione: gestione, nettoAnno1: nettoAnno1, detrazioneTotale: detrTot, detrazioneAnno: detrAnno,
      rata: rata, interessi: interessi, nRate: nRate,
      saldo: saldo, rientro: rientro,
      guadagno20: ben20 - p.costo - interessi,
      giorniPerMwh: e.condivisa > 0 ? 365 / (e.condivisa / 1000) : null,
      perUnita: {
        costo: p.costo / p.unita, rata: rata / p.unita,
        nettoAnno: nettoAnno1 / p.unita, nettoMese: nettoAnno1 / p.unita / 12,
        detrazioneAnno: detrAnno / p.unita, detrazioneMese: detrAnno / p.unita / 12,
        guadagno20: (ben20 - p.costo - interessi) / p.unita
      }
    };
  }

  var api = { calcola: calcola, prezzoListino: prezzoListino, DEFAULT: DEFAULT,
    KW_MIN: KW_MIN, KW_MAX: KW_MAX, UNITA_MIN: UNITA_MIN, UNITA_MAX: UNITA_MAX, RESA: RESA };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CerhubModello = api;
})(typeof window !== "undefined" ? window : this);
