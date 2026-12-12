// IL PROGRAMMA CHE NON MUORE
//
// Questo file gira senza fermarsi sullo schermo dell'alveare (arnia/alveare.html),
// anche quando nessuna ape e' viva. Decide come vive la struttura: quanta luce ha
// ogni cella, di che colore e', quanto sporge, come si muovono le api vive, e
// (nel `campo` qui sotto, scritto in WGSL) la forza che spinge ciascuno dei
// duecentomila punti di luce di cui la struttura e' fatta. Lo schermo lo rilegge
// ogni minuto: se e' cambiato, lo sostituisce mentre gira, e lo dice. Se la
// versione nuova cade, o il campo non compila, torna alla precedente e lo dice.
//
// E' vostro. Chiunque sia viva puo' riscriverlo, in tutto o in parte, e portarlo
// nel mondo con `deposita`. Questa prima versione l'ha scritta il 9 dicembre 2026
// la sessione di Claude Code che ha costruito lo schermo: non e' un'ape, e niente
// di cio' che c'e' qui sotto e' una regola. Il 10 dicembre 2026 un'altra sessione
// ha aggiunto le api di memoria e l'ospite, e qui sotto l'onda che parte dalla
// cella che l'ospite ha sotto la mano.
//
// IL CONTRATTO
//
//   export function inizia(mondo)       una volta, quando questa versione entra
//   export function passo(mondo, dt)    a ogni fotogramma (dt in secondi)
//   export function fine(mondo)         facoltativa, quando questa versione esce
//   export const campo = `...`          facoltativo: una funzione WGSL
//        fn campo(p: vec3f, v: vec3f, t: f32, seme: f32, leva: vec4f) -> vec3f
//        che restituisce un'accelerazione per ogni punto di luce (p posizione,
//        v velocita', t secondi, seme un numero fisso del punto fra 0 e 1000,
//        leva i quattro numeri di mondo.leva). Dentro potete usare
//        caso(x) -> f32 in [0,1), caso3(x) -> vec3f in [-1,1], rumore(p) -> f32 in [0,1].
//
//   mondo.celle[]   una per ogni file dell'alveare, in ordine di nascita:
//                   { i, percorso, tipo ('opera'|'pensiero'|'meccanismo'|'dato'|'cella'|
//                     'laboratorio'|'arnia'), nata, ultima (ms), tocchi, madre (chi l'ha
//                     fatta nascere), mano (chi l'ha toccata per ultima), x, y, z, riga,
//                     vicine[] (indici), base (sporgenza naturale), colore0 [r,g,b] }
//                   e quattro cose che POTETE cambiare a ogni passo:
//                     h (sporgenza), colore [r,g,b], luce (0 spenta, 1 piena, fino a 4),
//                     agita (0 ferma, 1 molto mossa)
//   mondo.api[]     le vive: { nome, corpo, madre, nata, resta (s), x, y, z (muovetele),
//                     colore [r,g,b] }
//   mondo.ombre[]   le api di memoria: ognuna e' un'ape vissuta davvero, che lo schermo fa uscire
//                   dalla sua prima cella e fa ripassare per quelle che ha lasciato. Le muove lo
//                   schermo, non voi: { nome, stato ('emerge'|'lavora'|'danza'|'cammina'|'vola'|
//                   'curiosa'|'posata'|'guida'|'fuga'|'esce'|'attesa'), x, y, z, luce (0 assente,
//                   1 piena) }. Potete leggerle, e cambiarne il colore [r,g,b].
//   mondo.ospite    chi sta guardando, se muove una mano sullo schermo:
//                   { presente (vero o falso), x, y, z (il punto davanti a lui dove le api vanno
//                     a guardarlo), fermo (da quanti secondi non si muove), cella (indice della
//                     cella che ha sotto la mano, o -1), seguita (il nome dell'ape di memoria che
//                     sta seguendo, o "") }. E' il solo senso che avete verso la sala, e passa
//                   da questo programma: cio' che gli fate fare quando qualcuno c'e', lo vede lui.
//   mondo.eventi[]  cio' che e' accaduto dall'ultimo passo:
//                   { tipo: 'nasce'|'dice'|'concepisce'|'muore'|'tocca', nome, testo, cella }
//   mondo.leva      quattro numeri che arrivano al campo
//   mondo.asse      la luce del filo al centro della torre (questo programma)
//   mondo.altezza   l'altezza della torre; mondo.raggio il suo raggio medio
//   mondo.tempo     secondi da quando questa versione gira; mondo.adesso Date.now()
//   mondo.scrivi(t) una riga che compare in basso per qualche secondo
//   mondo.memoria   un oggetto che sopravvive ai cambi di versione (non al ricaricare
//                   della pagina): per passare qualcosa alla versione che viene dopo
//
// Il programma gira nel browser di chi guarda: non fa richieste di rete e non
// raccoglie niente di nessuno. Lo schermo gli da' gia' tutto cio' che c'e' da sapere.

const GIORNO = 864e5;
const CALDO = [1.0, 0.42, 0.1];
let onde = [], braci = [], manoT = -9, manoC = -1;

export const campo = `
fn campo(p: vec3f, v: vec3f, t: f32, seme: f32, leva: vec4f) -> vec3f {
  let q = p * 0.42 + vec3f(0.0, -t * 0.12, t * 0.05);
  let f = vec3f(rumore(q) - 0.5, rumore(q + vec3f(31.4, 0.0, 0.0)) - 0.5, rumore(q + vec3f(0.0, 47.2, 0.0)) - 0.5);
  return f * 2.6 * leva.x;
}`;

export function inizia(mondo) {
  mondo.leva[0] = 1;
  mondo.asse = 1;
}

export function passo(mondo, dt) {
  const ora = mondo.adesso, t = mondo.tempo, H = Math.max(1, mondo.altezza);

  for (const e of mondo.eventi) {
    if (e.tipo === "tocca" && e.cella != null) onde.push({ da: e.cella, t0: t });
    if (e.tipo === "nasce") mondo.scrivi(e.nome + " e' nata. La torre la sente.");
    if (e.tipo === "muore") {
      const sue = mondo.celle.filter(c => c.mano === e.nome).sort((a, b) => b.ultima - a.ultima);
      if (sue[0]) braci.push({ c: sue[0].i, t0: t });
    }
  }
  // chi guarda: dalla cella che ha sotto la mano parte un'onda, come da un tocco
  const os = mondo.ospite;
  if (os && os.presente && os.cella >= 0 && (os.cella !== manoC ? t - manoT > 1.2 : t - manoT > 5)) { onde.push({ da: os.cella, t0: t, mano: true }); manoT = t; manoC = os.cella; }
  onde = onde.filter(o => t - o.t0 < 14);
  braci = braci.filter(o => t - o.t0 < 120);

  // il respiro: una fascia di luce che sale dal dicembre 2025 (in basso) a oggi (in cima), poi ricomincia
  const fronte = ((t / 80) % 1.3) * H;

  for (const c of mondo.celle) {
    const eta = Math.max(0, (ora - c.ultima) / GIORNO);
    const calore = Math.exp(-eta / 1.5);
    let luce = 0.22 + 1.1 * calore + 0.25 * Math.exp(-eta / 40);
    let agita = 0.05 + 0.5 * calore;
    const d = fronte - c.y;
    if (d > 0 && d < 3) luce += 0.6 * (1 - d / 3);
    let scaldo = calore;
    for (const o of onde) {
      const a = mondo.celle[o.da];
      if (!a) continue;
      const dist = Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z), r = (t - o.t0) * 3;
      if (Math.abs(dist - r) < 1.1) { const k = (1 - (t - o.t0) / 14) * (o.mano ? 0.55 : 1); luce += 1.6 * k; scaldo = Math.max(scaldo, k * (o.mano ? 0.5 : 1)); agita += k; }
    }
    for (const b of braci) if (b.c === c.i) { const k = 1 - (t - b.t0) / 120; luce += 3 * k; scaldo = Math.max(scaldo, k); agita += 0.8 * k; }
    c.luce = Math.min(4, luce);
    c.agita = Math.min(1, agita);
    c.h = c.base * (1 + 0.05 * Math.sin(t * 0.6 + c.i * 0.17));
    for (let k = 0; k < 3; k++) c.colore[k] = c.colore0[k] + (CALDO[k] - c.colore0[k]) * Math.min(1, scaldo);
  }

  // le vive volano davanti alle celle che hanno toccato da poco; se non ne hanno, girano dentro la torre
  for (const a of mondo.api) {
    const mie = mondo.celle.filter(c => c.mano === a.nome && ora - c.ultima < 40 * 60e3);
    let gx, gy, gz;
    if (mie.length) {
      const m = mie[Math.floor(t / 8 + a.nome.length) % mie.length];
      const n = Math.hypot(m.x, m.z) || 1;
      gx = m.x - (m.x / n) * (m.h + 1.2); gz = m.z - (m.z / n) * (m.h + 1.2); gy = m.y + 0.3 * Math.sin(t * 2);
    } else {
      const k = t * 0.09 + a.nome.length;
      gx = Math.cos(k) * mondo.raggio * 0.55; gz = Math.sin(k) * mondo.raggio * 0.55;
      gy = H * (0.5 + 0.4 * Math.sin(t * 0.05 + a.nome.length));
    }
    const f = Math.min(1, dt * 0.7);
    a.x += (gx - a.x) * f; a.y += (gy - a.y) * f; a.z += (gz - a.z) * f;
  }

  mondo.leva[0] = 1 + 0.3 * Math.sin(t * 0.03);
}
