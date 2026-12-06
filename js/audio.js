// Suara disintesis, tanpa file. Semua lewat satu bus: kompresor + gema aula (respons impuls buatan), dengan geser kiri-kanan mengikuti posisi bola.
let ac = null, noiseBuf = null, on = true, bus = null, basah = null, gumam = null;
export const setSound = v => { on = v; if (gumam) gumam.g.gain.setTargetAtTime(v && gumam.aktif ? gumam.vol : 0, ac.currentTime, .3); };
export function audioInit() {
  if (!ac) {
    ac = new AudioContext();
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const komp = ac.createDynamicsCompressor(); komp.threshold.value = -14; komp.ratio.value = 4; komp.attack.value = .002; komp.release.value = .15;
    bus = ac.createGain(); bus.gain.value = .9; bus.connect(komp).connect(ac.destination);
    // gema aula: derau stereo yang meluruh 1,8 detik, makin lama makin redup di frekuensi tinggi
    const n = Math.floor(ac.sampleRate * 1.8), ir = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (.5 - .4 * t); x[i] = lp * Math.pow(1 - t, 2.4) * (i < 400 ? i / 400 : 1); } }
    const gema = ac.createConvolver(); gema.buffer = ir;
    basah = ac.createGain(); basah.gain.value = .22; basah.connect(gema).connect(komp);
  }
  ac.resume();
}
const ok = () => ac && on;
// keluaran satu suara: geser stereo, lalu ke bus kering dan ke gema
function keluar(node, pan = 0, gema = 1) {
  const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
  node.connect(p); p.connect(bus);
  if (gema) { const g = ac.createGain(); g.gain.value = gema; p.connect(g).connect(basah); }
}
function tone(f, dur, vol, type = 'sine', at = 0, drop = .6, pan = 0) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * drop, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); keluar(g, pan); o.start(t); o.stop(t + dur);
}
function noise(freq, q, dur, vol, at = 0, attack = .002, pan = 0, type = 'bandpass') {
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f).connect(g); keluar(g, pan); s.start(t, Math.random()); s.stop(t + dur + .05);
}

// Bola plastik berongga di karet: klik tajam, dengung cangkang bola (~2,6 kHz, sangat pendek), dan ketukan bilah kayu. Makin keras makin terang.
export function sHit(power = .5, pan = 0) {
  if (!ok()) return;
  noise(3200 + 1400 * power, .9, .035, .45 + .35 * power, 0, .001, pan);
  tone(2500 + 500 * power, .028, .16 + .1 * power, 'sine', 0, .82, pan);
  tone(640 + 180 * power, .07, .22 + .16 * power, 'triangle', 0, .7, pan);
}
export function sSmash(pan = 0) { if (!ok()) return; noise(2200, .7, .1, 1, 0, .001, pan); tone(2900, .03, .3, 'sine', 0, .8, pan); tone(170, .2, .55, 'sine', 0, .4, pan); noise(600, .5, .25, .35, .01, .01, pan, 'lowpass'); }
// Pantulan di meja: "tok" kayu (resonansi daun meja) + klik bola
export function sBounce(pan = 0, vol = 1) { if (!ok()) return; noise(3800, 1.6, .025, .3 * vol, 0, .001, pan); tone(2300, .02, .1 * vol, 'sine', 0, .85, pan); tone(410, .07, .26 * vol, 'sine', 0, .75, pan); tone(900, .04, .1 * vol, 'triangle', 0, .8, pan); }
export function sPoint(win) { if (!ok()) return; tone(win ? 660 : 300, .16, .2, 'triangle'); tone(win ? 990 : 220, .22, .2, 'triangle', .14); }
// Tepuk tangan: ratusan tepukan pendek acak yang ramai lalu menipis, ditambah sorak (derau bernada yang naik-turun) untuk reli besar
export function sCrowd(big = false) {
  if (!ok()) return;
  const n = big ? 150 : 60, len = big ? 3 : 1.6;
  for (let i = 0; i < n; i++) { const at = Math.pow(Math.random(), 1.6) * len; noise(900 + Math.random() * 2600, 1.2, .02 + Math.random() * .035, (.05 + Math.random() * .09) * (1 - .6 * at / len), at, .001, Math.random() * 1.6 - .8); }
  if (big) { noise(700, .6, 2.2, .22, 0, .25, -.3); noise(1100, .8, 1.8, .16, .1, .3, .3); }
}
// Seruan pendek penonton saat reli panjang berakhir atau bola nyaris
export function sOoh() { if (!ok()) return; noise(520, 1.1, .9, .2, 0, .12, -.2); noise(780, 1.3, .8, .13, .03, .15, .25); }
export function sChime() { if (!ok()) return; [784, 988, 1319].forEach((f, i) => tone(f, .3, .15, 'sine', i * .09, .98)); }
export function sTick() { if (!ok()) return; tone(1500, .03, .08, 'square'); }
// Gumam penonton di latar selama pertandingan: derau rendah yang bergelombang pelan
export function ambience(aktif, ramai = 0) {
  if (!ac) return;
  if (!gumam) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = .5; g.gain.value = 0;
    lfo.frequency.value = .13; lg.gain.value = 90; lfo.connect(lg).connect(f.frequency);
    s.connect(f).connect(g); g.connect(bus); const w = ac.createGain(); w.gain.value = .6; g.connect(w).connect(basah);
    s.start(); lfo.start(); gumam = {g, aktif: false, vol: 0};
  }
  const vol = aktif ? .035 + .03 * Math.min(1, ramai) : 0;
  if (aktif === gumam.aktif && Math.abs(vol - gumam.vol) < .004) return;
  gumam.aktif = aktif; gumam.vol = vol;
  gumam.g.gain.setTargetAtTime(on ? vol : 0, ac.currentTime, .6);
}

// ---------- selebrasi ----------
// Tiupan "brass" sintetis: dua gergaji sedikit tak selaras lewat lowpass yang membuka di awal (serangan bibir), vibrato halus di nada panjang
function brass(f, at, dur, vol = .12, pan = 0) {
  const t = ac.currentTime + at, g = ac.createGain(), lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(f * 1.2, t); lp.frequency.exponentialRampToValueAtTime(f * 6, t + .06); lp.frequency.exponentialRampToValueAtTime(f * 3.2, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .03); g.gain.setTargetAtTime(vol * .7, t + .08, .15); g.gain.setTargetAtTime(.0001, t + dur - .06, .05);
  const vib = ac.createOscillator(), vg = ac.createGain(); vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(dur > .5 ? f * .006 : 0, t + Math.min(.4, dur));
  vib.connect(vg);
  for (const d of [-4, 4]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; vg.connect(o.frequency); o.connect(lp); o.start(t); o.stop(t + dur + .3); }
  vib.start(t); vib.stop(t + dur + .3);
  lp.connect(g); keluar(g, pan, 1.3);
}
// timpani: dentum rendah bernada yang turun sedikit + pukulan derau
function timpani(f, at, vol = .5) { tone(f, 1.1, vol, 'sine', at, .92); noise(180, .8, .18, vol * .5, at, .002, 0, 'lowpass'); }
// Menang: fanfare naik C-E-G-C. Besar (juara): lebih panjang, akor penuh, dan timpani
export function sFanfare(besar = false) {
  if (!ok()) return;
  if (!besar) { [[523, 0, .14], [659, .13, .14], [784, .26, .14], [1047, .4, .7]].forEach(([f, a, d]) => brass(f, a, d, .11)); [523, 659].forEach(f => brass(f, .4, .7, .06)); timpani(98, .4, .35); return; }
  const n = [[392, 0, .16], [523, .16, .16], [659, .32, .16], [784, .48, .42], [659, .92, .16], [784, 1.08, 1.5]];
  n.forEach(([f, a, d]) => brass(f, a, d, .12));
  [262, 330, 392, 523].forEach((f, i) => brass(f, 1.08, 1.5, .055, (i - 1.5) * .3));
  for (let i = 0; i < 8; i++) timpani(98, .9 + i * .03, .08 + i * .02);
  timpani(65, 1.08, .55);
}
// Kalah: tiga nada turun yang pelan dan redup
export function sKalah() { if (!ok()) return; [[392, 0], [349, .28], [311, .56]].forEach(([f, a], i) => tone(f, i === 2 ? .9 : .32, .13, 'triangle', a, .97)); }
// Upacara podium: frase lagu kemenangan yang megah (melodi + akor + bas), timpani, dan dentum kembang api di kejauhan
export function sUpacara() {
  if (!ok()) return;
  const b = .36, mel = [[392, 0, 1], [523, 1, 1.5], [494, 2.5, .5], [523, 3, 1], [659, 4, 1], [587, 5, 1], [523, 6, .5], [587, 6.5, .5], [659, 7, 1], [784, 8, 3]];
  mel.forEach(([f, a, d]) => brass(f, a * b, d * b, .11));
  const akor = [[[262, 330, 392], 0, 4], [[220, 262, 349], 4, 2], [[196, 247, 294], 6, 2], [[262, 330, 392], 8, 3]];
  for (const [ff, a, d] of akor) ff.forEach((f, i) => brass(f, a * b, d * b, .045, (i - 1) * .4));
  [131, 131, 110, 98, 131].forEach((f, i) => tone(f, 1.2, .2, 'triangle', [0, 2, 4, 6, 8][i] * b, .98));
  for (const a of [0, 4, 8]) timpani(98, a * b, .4);
  for (let i = 0; i < 10; i++) timpani(98, 7.4 * b + i * .035, .06 + i * .02);
  for (let i = 0; i < 6; i++) { // kembang api di kejauhan: dentum lalu gemeretak
    const a = 1.2 + i * .9 + Math.random() * .4; noise(90, .7, .7, .3, a, .005, Math.random() * 1.2 - .6, 'lowpass');
    for (let j = 0; j < 14; j++) noise(3000 + Math.random() * 3000, 2, .02, .04, a + .15 + Math.random() * .6, .001, Math.random() * 2 - 1);
  }
}
