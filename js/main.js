// Perekat: layar menu, mode permainan, input, loop utama, duel jaringan.
import {newState, startRound, step, tryHit, applyHit, canHit, batOf, fly, handToBat, ndcToHand, bidik, clamp, backhand, calRange, toss, tossDetect, NET_TOP, TY, G, PROTO, TOSS_V, TOSS_ANC} from './physics.js';
import {Tracker, loadPose, readPose, setPeople, poseStat} from './pose.js';
import {Cpu, LAWAN, lawan, quick, MESIN} from './cpu.js';
import {KEJUARAAN, KAMU, muatKarier, undi, babakKini, lawanKini, catat, selesai, podium} from './karier.js';
import {DIVISI, muatLiga, musimBaru, lawanLiga, catatLiga, klasemen, peringkatKu, URUT_TANTANGAN, POIN_TANTANGAN, BATAS_MEDALI, medaliTantangan, muatTantangan, lawanTantangan, catatTantangan} from './liga.js';
import {createScene, COLOR} from './scene.js';
import {t as tl, terapkan, getLang, setLang, oNama, oGaya, oLemah} from './i18n.js';
import {openRoom, joinRoom, closePeer} from './net.js';
import * as snd from './audio.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const cv = $('cv'), vid = $('vid'), dots = $('dots').getContext('2d');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const view = createScene(cv);
const prog = store.load();

// ---------- keadaan ----------
let S = newState();
let role = null; // null | 'cpu' | 'host' | 'guest' | 'duo'
let conn = null, screenNow = 'menu', myReady = false, oppReady = false, rxT = 0, rxN = 0, txN = 0, rtt = 80;
let cpu = null, kar = null, calMsg = '', hitstop = 0, frozenFor = 0;
let trackers = [new Tracker()];
const mouse = {x: 0, y: .5, z: .5, r: 0, p: 0};
const mine = {h: {x: 0, y: .5, z: .5, r: 0, p: 0}, g: {x: 0, y: .5, z: .5, r: 0, p: 0}}; // nilai tangan yang dihaluskan per sisi
const sp = {h: {s: 0, vy: 0, vx: 0}, g: {s: 0, vy: 0, vx: 0}}; // kecepatan ayun bat (m/s), komponen tegak dan menyamping (dunia), dihaluskan
const prevBat = {h: null, g: null};
const oppShown = {x: 0, y: 1, z: -1.5, r: 0, p: 0}; // bat lawan jaringan, dihaluskan supaya tidak patah-patah
// tamu: bola prediksi lokal + pukulan yang menunggu konfirmasi host
const GB = {bx: 0, by: 1, bz: 0, vx: 0, vy: 0, vz: 0, w: 0, ws: 0};
let pend = null, hitId = 0, lastHitId = -1, prevS = null, lastEnd = null;
let gToss = null, tossId = 0, lastTossId = -1; // tamu: lemparan servis sendiri yang belum dikonfirmasi host
// tayangan ulang
const rec = []; let replay = null;
// tutorial
let tut = null;

const ownSide = () => role === 'guest' ? 'g' : 'h';
const net = () => role === 'host' || role === 'guest';
const ZERO = {x: 0, y: 0};
const headOn = () => $('headpov').checked && poseStat.ready && !mouseCtl(); // sudut pandang ikut kepala
const myHand = () => mouseCtl() ? ($('hand').value === 'L' ? 'L' : 'R') : trackers[0].hand; // tangan pemukul pemain laptop ini
const mouseCtl = () => $('ctrl').value === 'mouse' && role !== 'duo';
const status = x => $('st').textContent = x;
const myName = d => $('name').value.trim() || d;

// ---------- layar ----------
const PANELS = ['menu', 'wait', 'pause', 'result', 'karier', 'liga', 'tantang', 'upacara', 'stats', 'settings'];
let setFrom = 'menu'; // layar asal pengaturan: menu atau jeda
function go(to) {
  screenNow = to; document.body.dataset.screen = to;
  if (to !== 'main') $('raya').hidden = true;
  for (const id of PANELS) $(id).hidden = id !== to;
  $('hud').hidden = !['main', 'pause', 'result'].includes(to) && !(to === 'settings' && setFrom === 'pause');
  if (to === 'menu') { menuHighlight(); ringkas(); ringkasKompetisi(); }
  if (to === 'settings') document.querySelectorAll('select.seg').forEach(s => s._draw());
  if (document.activeElement) document.activeElement.blur(); // supaya Spasi tidak menekan tombol yang sudah hilang
  jagaLayar();
}
// Bagian layar yang tidak tertutup menu (pecahan lebar dan tinggi layar), supaya arena di belakangnya dibingkai di sana: di kanan kolom menu (layar mendatar)
// atau di atas lembar menu (layar tegak). Dialog di tengah layar tidak dihitung.
function areaBebas() {
  const p = PANELS.includes(screenNow) && $(screenNow);
  if (!p || p.classList.contains('dialog') || p.classList.contains('layar')) return null;
  const r = p.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  if (r.width >= W - 2) return r.top > H * .12 ? {x0: 0, y0: 0, x1: 1, y1: r.top / H} : null; // lembar dari bawah; kalau hampir menutup layar, biarkan di tengah
  return r.right < W * .8 ? {x0: r.right / W, y0: 0, x1: 1, y1: 1} : null;
}
// Selagi main, layar tidak boleh meredup atau terkunci: dengan kontrol kamera tangan pemain tidak menyentuh perangkat sama sekali.
let kunciLayar = null;
async function jagaLayar() {
  const perlu = ['main', 'pause', 'result', 'wait'].includes(screenNow) && document.visibilityState === 'visible';
  try {
    if (perlu && !kunciLayar && navigator.wakeLock) { const k = kunciLayar = await navigator.wakeLock.request('screen'); k.addEventListener('release', () => { if (kunciLayar === k) kunciLayar = null; }); }
    else if (!perlu && kunciLayar) { const k = kunciLayar; kunciLayar = null; await k.release(); }
  } catch { kunciLayar = null; /* tidak didukung atau ditolak (mis. baterai lemah): tetap bisa main */ }
}
// Pindah tab atau layar mati di tengah pertandingan lokal: jeda otomatis, supaya saat kembali bola tidak sudah lewat. Kunci layar diminta lagi saat kembali.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && (role === 'cpu' || role === 'duo') && S.ph !== 'over') openPause();
  jagaLayar();
});
function menuHighlight() { // pemain baru diarahkan ke tutorial
  const baru = !prog.stats.tutorial;
  $('tut').classList.toggle('utama', baru); $('cpu').classList.toggle('utama', !baru);
}
const lockButtons = v => { for (const id of ['host', 'join', 'cpu', 'tut', 'lat', 'kar', 'lig', 'gnt', 'duo']) $(id).disabled = v; };

function fail(text) { // kembali ke menu dengan pesan; tombol bisa dipakai lagi
  setText('tip', '');
  if (conn) conn.close();
  closePeer();
  conn = null; role = null; cpu = null; kar = null; tut = null; replay = null; rayakan = null; myReady = oppReady = false; pend = null; gToss = null; lastTossId = -1;
  view.upacara(null); view.tema(null); $('raya').hidden = true;
  S = newState(); trackers = [trackers[0]]; setPeople(1);
  lockButtons(false); go('menu'); status(text);
}

async function loadCam() {
  if (mouseCtl()) return true;
  status(tl('st.loading'));
  try {
    await loadPose(vid, $('acc').value);
    $('acc').disabled = true; // model sudah dimuat; ganti = muat ulang halaman
    return true;
  } catch (e) {
    status(e.name === 'NotAllowedError' ? tl('cam.denied') : e.name === 'NotFoundError' ? tl('cam.notfound') : e.name === 'NotReadableError' ? tl('cam.busy') : tl('cam.fail', {m: e.message}));
    return false;
  }
}
async function begin() { lockButtons(true); snd.audioInit(); if (await loadCam()) { status(''); return true; } lockButtons(false); return false; }

// ---------- mulai mode ----------
function startLocal(mode, prof, opp) {
  role = 'cpu'; cpu = new Cpu(prof); S = newState(); S.mode = mode; S.nh = myName(tl('you')); S.ng = opp; view.setLook('g', prof.id, prof); // tiap lawan punya tokohnya sendiri
}
const poinMain = () => kar && kar.jenis === 'tantang' ? POIN_TANTANGAN : +$('win').value; // tantangan beruntun: pertandingan pendek
async function playLocal() { go('main'); await calibrate(); if (role) startRound(S, poinMain(), +$('spd').value); }

$('cpu').onclick = async () => { if (!await begin()) return; startLocal('match', quick(+$('lvl').value), tl('computer')); await playLocal(); };
$('lat').onclick = async () => { if (!await begin()) return; startLocal('latihan', MESIN, tl('machine')); await playLocal(); };
$('tut').onclick = async () => {
  if (!await begin()) return; startLocal('latihan', MESIN, tl('machine'));
  tut = {i: 0, base: null}; await playLocal(); if (tut) tutEnter();
};
$('kar').onclick = () => { renderKarier(); go('karier'); };
$('lig').onclick = () => { renderLiga(); go('liga'); };
$('gnt').onclick = () => { renderTantang(); go('tantang'); };
const openSettings = from => { setFrom = from; go('settings'); $('setBack').focus(); };
$('setBtn').onclick = () => openSettings('menu'); $('setBtn2').onclick = () => openSettings('pause');
$('setBack').onclick = () => go(setFrom);

// Pilihan pendek tampil sebagai tombol segmen; <select> asli tetap sumber nilai dan pemicu 'change', jadi logika lain tidak berubah.
function segmen(sel) {
  const box = document.createElement('div');
  box.className = 'segmen'; box.setAttribute('role', 'radiogroup');
  if (sel.getAttribute('aria-labelledby')) box.setAttribute('aria-labelledby', sel.getAttribute('aria-labelledby'));
  sel._draw = () => {
    box.textContent = '';
    for (const o of sel.options) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = o.dataset.short || o.textContent; b.title = o.textContent;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(o.value === sel.value)); b.disabled = sel.disabled;
      b.onclick = () => { if (sel.value === o.value) return; sel.value = o.value; sel.dispatchEvent(new Event('change')); sel._draw(); };
      box.append(b);
    }
  };
  sel.hidden = true; sel.after(box); sel.addEventListener('change', () => sel._draw()); sel._draw();
}
// ringkasan setelan di tombol utama, dan keterangan bantuan pukulan
function ringkas() {
  const opt = id => { const s = $(id); return (s.options[s.selectedIndex].dataset.short || s.options[s.selectedIndex].textContent); };
  setText('ringkas', tl('quick.sum', {lvl: opt('lvl'), win: opt('win'), assist: opt('assist')}));
  setText('assistK', tl('assist.k.' + $('assist').value));
}
for (const id of ['lvl', 'win', 'assist']) $(id).addEventListener('change', ringkas);
$('karBack').onclick = $('statBack').onclick = $('ligBack').onclick = $('tanBack').onclick = () => go('menu');
$('stat').onclick = () => { renderStats(); go('stats'); };

// ---------- kompetisi: World Tour (karier.js), Liga dan Tantangan beruntun (liga.js) ----------
// kar = pertandingan kompetisi yang sedang berjalan:
//   {jenis: 'tur', k: turnamen, id: lawan, babak, seri: [gim kamu, gim lawan], perlu: gim untuk menang}
//   {jenis: 'liga', id}, {jenis: 'tantang', id}, atau latih tanding {jenis: 'latih', id} (tanpa taruhan apa pun)
const kj = prog.kj = muatKarier(prog), lg = prog.liga = muatLiga(prog), tg = prog.tantang = muatTantangan(prog);
let kjPilih = 0, lgPilih = lg.m ? lg.m.div : lg.buka;
const el = (tag, cls, teks) => { const e = document.createElement(tag); if (cls) e.className = cls; if (teks !== undefined) e.textContent = teks; return e; };
const nmTur = k => tl('tur.' + KEJUARAAN[k].id + '.n'), nmBabak = (r, pendek) => tl((pendek ? 'babakS.' : 'babak.') + r), nmDiv = d => tl('div.' + DIVISI[d].id + '.n');
const nmPeserta = id => id === KAMU ? myName(tl('you')) : id ? oNama(id) : '–';
const MEDALI = {g: 'gold', s: 'silver', b: 'bronze', l: 'legend'};
const lencana = (m, n) => { const e = el('span', 'md ' + m, n > 1 ? '×' + n : ''); e.title = tl('medal.' + MEDALI[m]); return e; }; // koin medali kecil
function temaKini() { // warna dan tulisan arena menurut kompetisi yang sedang dimainkan
  if (!kar) return null;
  if (kar.jenis === 'tur') return {...KEJUARAAN[kar.k].tema, judul: nmTur(kar.k)};
  if (kar.jenis === 'liga' && lg.m) return {...DIVISI[lg.m.div].tema, judul: nmDiv(lg.m.div)};
  if (kar.jenis === 'tantang') return {a: '#431407', b: '#1c0a03', aksen: '#fb923c', judul: tl('gnt.n')};
  return null;
}
async function mulaiKompetisi(m) {
  const o = lawan(m.id);
  go('menu'); if (!await begin()) return;
  kar = m; startLocal('match', o, oNama(o.id)); view.tema(temaKini());
  await playLocal();
  if (role && kar === m) say(`${oNama(o.id)} (${o.negara}). ${oGaya(o.id)}.`);
}
function ringkasKompetisi() { // keterangan kecil di tombol kompetisi pada menu utama
  const k = kj.buka, tt = kj.t[k], piala = kj.piala.reduce((a, b) => a + b, 0), medali = piala + kj.perak.reduce((a, b) => a + b, 0) + kj.perunggu.reduce((a, b) => a + b, 0);
  setText('karK', tt && !selesai(tt) ? `${tl('tur.' + KEJUARAAN[k].id + '.s')} · ${nmBabak(babakKini(tt), true)}` : medali ? tl('sum.medals', {n: medali, k: tl('tur.' + KEJUARAAN[k].id + '.s')}) : nmTur(k));
  setText('ligK', lg.m && !lg.m.selesai ? tl('sum.league', {d: nmDiv(lg.m.div), n: lg.m.pekan + 1}) : nmDiv(lg.buka));
  setText('gntK', tg.jalan ? tl('sum.gntRun', {n: tg.jalan.n}) : tg.terbaik ? tl('sum.gntBest', {n: tg.terbaik}) : tl('sum.gntNew', {n: URUT_TANTANGAN.length}));
}
function renderKarier() {
  $('kDaftar').hidden = false; $('kBagan').hidden = true;
  const L = $('kList'); L.textContent = '';
  KEJUARAAN.forEach((K, k) => {
    const open = k <= kj.buka, tt = kj.t[k], jalan = tt && !selesai(tt);
    const b = el('button', 'lawan' + (k === kj.buka ? ' utama' : '')); b.disabled = !open;
    const md = el('span', 'tanda');
    for (const [m, n] of [['g', kj.piala[k]], ['s', kj.perak[k]], ['b', kj.perunggu[k]]]) if (n) md.append(lencana(m, n));
    if (!md.childNodes.length) md.textContent = !open ? tl('locked') : jalan ? tl('resume') : tl('enter');
    b.append(el('b', '', nmTur(k)), el('small', '', !open ? tl('tur.lock', {p: nmTur(k - 1)}) : jalan ? tl('tur.running', {r: nmBabak(babakKini(tt)), o: oNama(lawanKini(tt).id)}) : tl('tur.' + K.id + '.k')), md);
    b.onclick = () => bukaBagan(k); L.append(b);
  });
  const kenal = LAWAN.filter(o => kj.kenal[o.id]), T = $('kLatih'); T.textContent = '';
  $('kLatihW').hidden = !kenal.length;
  for (const o of kenal) { const b = el('button', '', oNama(o.id)); b.title = oGaya(o.id); b.onclick = () => mulaiKompetisi({jenis: 'latih', id: o.id}); T.append(b); }
}
function bukaBagan(k) {
  kjPilih = k;
  if (!kj.t[k]) { kj.t[k] = undi(k); store.save(prog); }
  renderBagan();
}
// kotak satu pertandingan di bagan: dua baris nama + skor
function laga(ids, sk, kini) {
  const m = el('div', 'laga' + (kini ? ' kini' : ''));
  for (let q = 0; q < 2; q++) {
    const id = ids && ids[q], d = el('div', id === KAMU ? 'aku' : '');
    if (sk) d.classList.add(sk[q] > sk[1 - q] ? 'mng' : 'klh');
    d.append(el('span', '', id ? nmPeserta(id) : '–'), el('b', '', sk ? sk[q] : '')); m.append(d);
  }
  return m;
}
function kartuLawan(W, o) { // nama, negara, gaya, dan kelemahan (baru terlihat setelah pernah dilawan)
  W.textContent = ''; W.hidden = !o; if (!o) return;
  W.append(el('b', '', `${oNama(o.id)} · ${o.negara}`), el('span', '', oGaya(o.id) + '.'), el('span', 'ket', kj.kenal[o.id] ? tl('weak', {w: oLemah(o.id)}) : tl('weak.unknown')));
  view.setLook('g', o.id, o); // lawan berikutnya sudah berdiri di meja di belakang menu
}
function renderBagan() {
  const k = kjPilih, K = KEJUARAAN[k], tt = kj.t[k], r = babakKini(tt), o = lawanKini(tt), pod = podium(tt);
  $('kDaftar').hidden = true; $('kBagan').hidden = false;
  setText('kJ', nmTur(k));
  const B = $('bagan'); B.textContent = '';
  for (let i = 0; i < 3; i++) B.append(el('span', 'kpl', nmBabak(i, true)));
  for (let i = 0; i < 3; i++) {
    const kol = el('div', 'kol'), p = tt.babak[i], sk = tt.skor[i];
    for (let j = 0; j < 4 >> i; j++) kol.append(laga(p && [p[2 * j], p[2 * j + 1]], sk && sk[j], p && !sk && r < 3 && (p[2 * j] === KAMU || p[2 * j + 1] === KAMU)));
    B.append(kol);
  }
  const P = $('kPerunggu'); P.textContent = ''; P.hidden = !tt.perunggu;
  if (tt.perunggu) P.append(el('span', 'kpl', nmBabak(3)), laga(tt.perunggu.p, tt.perunggu.skor, r === 3));
  const D = $('kPodium'); D.textContent = ''; D.hidden = !pod;
  if (pod) pod.forEach((id, i) => { const w = el('span', id === KAMU ? 'aku' : ''); w.append(lencana('gsb'[i]), document.createTextNode(' ' + nmPeserta(id))); D.append(w); });
  let ket;
  const buka = k + 1 < KEJUARAAN.length ? ' ' + tl('br.unlocked', {n: nmTur(k + 1)}) : '';
  if (tt.juara) ket = tl('br.champ', {k: nmTur(k)}) + (buka || ' ' + tl('br.top'));
  else if (tt.gugur) ket = (tt.medali === 's' ? tl('br.silver') : tt.medali === 'b' ? tl('br.bronze') : tt.perunggu && tt.perunggu.p.includes(KAMU) ? tl('br.fourth') : tl('br.out', {r: nmBabak(0)}))
    + ' ' + tl('br.winner', {w: nmPeserta(pod && pod[0])}) + (tt.medali ? buka : ' ' + tl('br.again'));
  else ket = r === 3 ? tl('br.bronzeNext', {o: oNama(o.id)}) : tl('br.next', {r: nmBabak(r), o: oNama(o.id)}) + (r === 2 && K.gim > 1 ? ' ' + tl('br.bestOf', {n: K.gim}) : '');
  setText('kKet', ket);
  kartuLawan($('kLawan'), o);
  if (o) { $('kMain').firstChild.textContent = tl('play.round', {r: nmBabak(r)}); setText('kMainK', tl('play.sub', {o: oNama(o.id), n: $('win').value})); }
  $('kMain').hidden = !o; $('kUlang').hidden = !!o;
  $('kUlang').className = o ? '' : 'utama';
}
$('kMain').onclick = () => { const tt = kj.t[kjPilih], o = lawanKini(tt), r = babakKini(tt); if (o) mulaiKompetisi({jenis: 'tur', k: kjPilih, id: o.id, babak: r, seri: [0, 0], perlu: r === 2 ? KEJUARAAN[kjPilih].gim : 1}); };
$('kUlang').onclick = () => { kj.t[kjPilih] = undi(kjPilih); store.save(prog); renderBagan(); };
$('kBalik').onclick = renderKarier;

// ---------- liga ----------
function renderLiga() {
  const m = lg.m, aktif = m && !m.selesai, d = m && (aktif || m.div === lgPilih) ? m.div : lgPilih;
  setText('lJ', nmDiv(d)); setText('lKet', tl('div.' + DIVISI[d].id + '.k'));
  const S1 = $('lDiv'); S1.textContent = ''; S1.hidden = !!aktif;
  DIVISI.forEach((_, i) => {
    const b = el('button', '', nmDiv(i)); b.disabled = i > lg.buka; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(i === d));
    if (lg.gelar[i]) b.append(lencana('g', lg.gelar[i]));
    b.onclick = () => { lgPilih = i; renderLiga(); }; S1.append(b);
  });
  const Tb = $('lTabel'); Tb.textContent = ''; Tb.hidden = !(m && m.div === d);
  if (m && m.div === d) {
    const h = el('tr'); for (const k of ['#', 'tbl.player', 'tbl.p', 'tbl.w', 'tbl.l', 'tbl.diff']) h.append(el('th', '', k === '#' ? '#' : tl(k))); Tb.append(h);
    klasemen(m).forEach((r, i) => {
      const tr = el('tr', (r.id === KAMU ? 'aku' : '') + (i < 2 && d < DIVISI.length - 1 ? ' naik' : ''));
      const nm = el('td'); if (m.selesai && i < 3) nm.append(lencana('gsb'[i]), document.createTextNode(' ')); nm.append(document.createTextNode(nmPeserta(r.id)));
      tr.append(el('td', '', i + 1), nm, el('td', '', r.main), el('td', '', r.menang), el('td', '', r.kalah), el('td', '', (r.selisih > 0 ? '+' : '') + r.selisih));
      Tb.append(tr);
    });
  }
  const o = aktif ? lawanLiga(m) : null;
  kartuLawan($('lLawan'), o);
  let ket = '';
  if (aktif) ket = tl('lg.week', {n: m.pekan + 1, of: m.jadwal.length});
  else if (m && m.div === d) { const p = peringkatKu(m); ket = tl('lg.done', {p}) + (p <= 2 && d < DIVISI.length - 1 ? ' ' + tl('lg.promo', {d: nmDiv(d + 1)}) : p === 1 ? ' ' + tl('lg.champ') : ''); }
  else ket = tl('lg.intro', {n: DIVISI.length});
  setText('lInfo', ket);
  if (o) { $('lMain').firstChild.textContent = tl('lg.play', {n: m.pekan + 1}); setText('lMainK', tl('play.sub', {o: oNama(o.id), n: $('win').value})); }
  $('lMain').hidden = !o; $('lBaru').hidden = !!o; $('lBaru').className = o ? '' : 'utama';
  $('lBaru').textContent = tl(m && m.div === d ? 'lg.again' : 'lg.start');
}
$('lMain').onclick = () => { const o = lawanLiga(lg.m); if (o) mulaiKompetisi({jenis: 'liga', id: o.id}); };
$('lBaru').onclick = () => { lg.m = musimBaru(lgPilih); store.save(prog); renderLiga(); };

// ---------- tantangan beruntun ----------
function renderTantang() {
  const n = tg.jalan ? tg.jalan.n : 0, o = lawanTantangan(tg);
  setText('tKet', tl('gnt.k', {p: POIN_TANTANGAN, n: URUT_TANTANGAN.length}));
  const M = $('tMedali'); M.textContent = '';
  for (const [m, v] of [['b', BATAS_MEDALI.b], ['s', BATAS_MEDALI.s], ['g', BATAS_MEDALI.g], ['l', URUT_TANTANGAN.length]]) { const w = el('span', tg.terbaik >= v ? 'dapat' : ''); w.append(lencana(m), document.createTextNode(' ' + v)); M.append(w); }
  setText('tRekor', tl('gnt.best', {n: tg.terbaik}));
  const L = $('tTangga'); L.textContent = '';
  URUT_TANTANGAN.forEach((id, i) => L.append(el('span', i < n && tg.jalan ? 'lewat' : i === n ? 'kini' : '', `${i + 1}. ${oNama(id)}`)));
  kartuLawan($('tLawan'), o);
  $('tMain').firstChild.textContent = tg.jalan ? tl('gnt.next', {n: n + 1}) : tl('gnt.start');
  setText('tMainK', tl('play.sub', {o: oNama(o.id), n: POIN_TANTANGAN}));
  $('tUlang').hidden = !tg.jalan;
}
function mulaiTantangan() { if (!tg.jalan) { tg.jalan = {n: 0}; store.save(prog); } mulaiKompetisi({jenis: 'tantang', id: lawanTantangan(tg).id}); }
$('tMain').onclick = mulaiTantangan;
$('tUlang').onclick = () => { tg.jalan = null; store.save(prog); renderTantang(); };

function keKompetisi() { // dari layar hasil: kembali ke kompetisi yang sedang diikuti
  if (!kar || kar.jenis === 'latih') return fail('');
  const j = kar.jenis, k = kar.k; fail('');
  if (j === 'tur') { kjPilih = k; renderBagan(); go('karier'); }
  else if (j === 'liga') { renderLiga(); go('liga'); }
  else { renderTantang(); go('tantang'); }
}
function renderStats() {
  const s = prog.stats, D = $('stDl'); D.textContent = '';
  const jml = a => a.reduce((x, y) => x + y, 0);
  for (const [k, v] of [['st.matches', s.main], ['st.wins', s.menang], ['st.gold', jml(kj.piala)], ['st.silver', jml(kj.perak)], ['st.bronze', jml(kj.perunggu)], ['st.league', jml(lg.gelar)],
    ['st.gauntlet', tg.terbaik], ['st.hits', s.pukulan], ['st.smash', s.smash], ['st.topspin', s.topspin], ['st.rally', s.reli], ['st.practice', s.latihan], ['st.time', tl('st.min', {n: Math.round(s.detik / 60)})]]) {
    const w = el('div'); w.append(el('dt', '', tl(k)), el('dd', '', v)); D.append(w);
  }
  const U = $('achL'); U.textContent = '';
  for (const a of store.ACH) {
    const li = el('li', prog.ach[a.id] ? 'buka' : '');
    li.append(el('b', '', (prog.ach[a.id] ? '★ ' : '☆ ') + tl('ach.' + a.id + '.n')), document.createTextNode(' '), el('span', '', tl('ach.' + a.id + '.k')));
    U.append(li);
  }
}

$('duo').onclick = async () => {
  if ($('ctrl').value === 'mouse') { status(tl('duo.needcam')); return; }
  if (!await begin()) return;
  await setPeople(2);
  role = 'duo'; trackers = [trackers[0], new Tracker()]; S = newState(); view.setLook('g', 'tamu'); S.nh = myName(tl('left')); S.ng = tl('right');
  go('main'); await calibrate(); if (role === 'duo') startRound(S, +$('win').value, +$('spd').value);
};

// ---------- duel jaringan ----------
const send = (m, n = 1) => { if (conn && conn.open) for (let i = 0; i < n; i++) conn.send(m); }; // kanal tidak andal: pesan penting dikirim beberapa kali

function bindConn(c) {
  conn = c; rxT = performance.now(); rxN = 0;
  c.on('data', d => {
    if (c !== conn) return;
    rxT = performance.now();
    if (d.t === 'p' && role === 'host') {
      if (d.n <= rxN) return; rxN = d.n; // paket bisa datang tidak berurutan
      S.gx = clamp(d.x, -2, 2); S.gy = clamp(d.y, .2, 2); S.gz = clamp(d.z, -1.9, -1); S.gr = clamp(d.r, -1.3, 1.3); S.gp = clamp(d.p, -1.2, 1.2); S.gh = d.h === 'L' ? 'L' : 'R';
      S.gex = clamp(+d.ex || 0, -.45, .45); S.gey = clamp(+d.ey || 0, -.35, .25);
      if (S.ph === 'serve' && S.srv === 'g' && !S.toss) { S.hold = d.hold != null; if (Array.isArray(d.hold)) { S.bx = clamp(+d.hold[0] || 0, -.6, .6); S.by = clamp(+d.hold[1] || 1, .8, 1.35); } }
    } else if (d.t === 's' && role === 'guest') {
      if (d.n > rxN) { rxN = d.n; Object.assign(S, d.s); guestSync(); }
    } else if (d.t === 'hit' && role === 'host') hostHit(d);
    else if (d.t === 'toss' && role === 'host' && d.id > lastTossId) { // lemparan servis tamu
      lastTossId = d.id;
      if (S.ph === 'serve' && S.srv === 'g' && !S.toss) { S.bx = clamp(+d.x || 0, -.6, .6); S.by = clamp(+d.y || 1, .8, 1.35); toss(S, clamp(+d.v || 0, 0, 5), true); }
    }
    else if (d.t === 'ping' && role === 'host') send({t: 'pong', c: d.c});
    else if (d.t === 'pong' && role === 'guest') rtt += (performance.now() - d.c - rtt) * .3;
    else if (d.t === 'ready' && role === 'host' && !oppReady) {
      if (d.v !== PROTO) { send({t: 'bye'}, 3); return fail(tl('net.version')); }
      S.ng = String(d.name).slice(0, 14); oppReady = true; bothReady();
    }
    else if (d.t === 'bye' && role === 'guest') fail(tl('net.version'));
    else if (role === 'host' && d.t === 'again') again();
    else if (role === 'host' && d.t === 'pause') S.paused = !!d.v;
  });
  c.on('close', () => { if (c === conn) { conn = null; fail(role === 'guest' && !rxN ? tl('net.full') : tl('net.lost')); } });
}
function bothReady() { if (role === 'host' && myReady && oppReady) startRound(S, +$('win').value, +$('spd').value); }

$('host').onclick = async () => {
  if (!await begin()) return;
  role = 'host'; S = newState(); view.setLook('g', 'tamu'); S.nh = myName(tl('p1')); S.ng = tl('p2'); status(tl('net.creating'));
  openRoom($('broker').value, {
    onCode: code => { status(tl('net.room', {c: code})); $('kode').textContent = code; go('wait'); },
    onConn: async c => { bindConn(c); go('main'); await calibrate(); myReady = true; bothReady(); },
    onError: fail
  });
};
$('join').onclick = async () => {
  const code = $('code').value.trim();
  if (!/^\d{4}$/.test(code)) { status(tl('net.code')); return $('code').focus(); }
  if (!await begin()) return;
  role = 'guest'; S = newState(); view.setLook('g', 'tamu'); status(tl('net.joining', {c: code}));
  joinRoom($('broker').value, code, {
    onConn: async c => {
      bindConn(c); status(tl('net.connected')); go('main'); await calibrate();
      while (conn === c && S.ph === 'wait') { send({t: 'ready', name: myName(tl('p2')), v: PROTO}); await sleep(500); } // diulang sampai host mulai
    },
    onError: fail
  });
};

// Tamu: posisi bola diprediksi lokal, lalu dikoreksi pelan-pelan ke keadaan host yang dimajukan setengah RTT.
function guestSync() {
  if (gToss && S.ph === 'serve') return; // lemparan tamu dijalankan lokal; jangan ditarik balik ke keadaan host
  if (pend && S.hits < pend.hits && performance.now() - pend.at < 600) return; // pukulan kita belum sampai ke host: pakai prediksi
  if (pend && S.hits < pend.hits) fx.hits = S.hits; // ditolak host: efeknya jangan menelan pukulan berikutnya
  pend = null;
  const T = {bx: S.bx, by: S.by, bz: S.bz, vx: S.vx, vy: S.vy, vz: S.vz, w: S.w, ws: S.ws, cord: S.cord};
  if (S.ph === 'play') fly(T, Math.min(rtt / 2, 150) / 1000 / S.ts);
  const far = Math.hypot(GB.bx - T.bx, GB.by - T.by, GB.bz - T.bz) > .4;
  for (const k in T) GB[k] = S.ph !== 'play' || far || k[0] !== 'b' ? T[k] : GB[k] + (T[k] - GB[k]) * .3; // hanya posisi yang dihaluskan
}
const gBn = {hits: -1, n: 0}; // pantulan bola di meja tamu menurut prediksi tamu sendiri
function guestTick(dt, own, eye) {
  if (gBn.hits !== S.hits) { gBn.hits = S.hits; gBn.n = 0; }
  const vy0 = GB.vy;
  if ((S.ph === 'play' || pend) && !S.paused) fly(GB, dt / S.ts); // servis yang sudah kita pukul ikut terbang sebelum host mengonfirmasi
  else if (gToss && !S.paused) { const h = dt / S.ts; GB.vy -= G * h; GB.by += GB.vy * h; } // lemparan sendiri
  if (vy0 < 0 && GB.vy > 0 && GB.bz < -.05 && GB.by < TY + .15) gBn.n++;
  if (pend || S.paused) return;
  // tamu menilai pukulannya sendiri terhadap bola yang ia lihat, lalu memberi tahu host (pemukul diuntungkan)
  const T = {...S, ...GB, gx: own.x, gy: own.y, gz: own.z, gr: own.r, gp: own.p, gex: eye.x, gey: eye.y, bn: Math.max(S.bn, gBn.n), toss: S.toss || !!gToss, near: {h: null, g: null}};
  let q = null;
  if (!tryHit(T, 'g', {swing: () => ({...sp.g}), onHit: (s, r) => { q = {dx: r.dx, dy: r.dy, along: r.along}; }})) return;
  const m = {t: 'hit', id: ++hitId, bx: GB.bx, by: GB.by, bz: GB.bz, bat: own, sw: {...sp.g}, q};
  send(m, 3);
  for (const k in GB) GB[k] = T[k];
  pend = {hits: S.hits + 1, at: performance.now()};
  onMyHit(T, T.smashes > S.smashes); fxHit(T, 'g'); fx.hits = S.hits + 1;
}
// Host: terima pukulan tamu bila masuk akal. Poin yang baru saja berakhir karena tamu "gagal" boleh dibatalkan.
function hostHit(d) {
  if (d.id <= lastHitId) return; lastHitId = d.id;
  if (S.ph === 'point' && lastEnd && performance.now() - lastEnd.at < 300) { Object.assign(S, lastEnd.s); lastEnd = null; }
  const serve = S.ph === 'serve' && S.srv === 'g'; // lemparan servis tamu dinilai tamu; host hanya memeriksa jarak bola
  if (!(serve || canHit(S, 'g')) || Math.hypot(S.bx - d.bx, S.by - d.by, S.bz - d.bz) > .8) return;
  S.bx = d.bx; S.by = d.by; S.bz = d.bz;
  const b = {x: clamp(d.bat.x, -2, 2), y: clamp(d.bat.y, .2, 2), z: clamp(d.bat.z, -1.9, -1), r: clamp(d.bat.r, -1.3, 1.3), p: clamp(d.bat.p, -1.2, 1.2)};
  Object.assign(S, {gx: b.x, gy: b.y, gz: b.z, gr: b.r, gp: b.p});
  const q = d.q ? {dx: clamp(+d.q.dx || 0, -.3, .3), dy: clamp(+d.q.dy || 0, -.3, .3), along: clamp(+d.q.along || 0, -.2, .45)} : null; // tamu yang menilai kontaknya: host tidak menghitung ulang
  applyHit(S, 'g', b, {s: clamp(+d.sw.s || 0, 0, 6), vy: clamp(+d.sw.vy || 0, -6, 6), vx: clamp(+d.sw.vx || 0, -6, 6)}, q);
}

// ---------- kalibrasi, jeda ----------
// Hitung mundur dulu: saat tombol diklik, tangan masih di mouse sehingga bukan posisi netral.
async function calibrate() {
  if (!poseStat.ready || calMsg || mouseCtl()) return;
  const ts = trackers, two = ts.length > 1;
  ts.forEach(t => t.calStart());
  for (let i = 3; i > 0; i--) { calMsg = tl(two ? 'cal.raise2' : 'cal.raise', {n: i}); await sleep(1000); }
  ts.forEach(t => t.calCollect());
  while (ts.some(t => t.calBuf.length < 15) && role) {
    const miss = ts.filter(t => !t.palm);
    calMsg = !miss.length ? tl('cal.hold') : two ? tl(ts[0].palm ? 'cal.missR' : 'cal.missL') : tl('cal.miss');
    ts.forEach(t => { t.pick = !t.palm; });
    await sleep(100);
  }
  ts.forEach(t => t.calDone()); calMsg = '';
  if (!two) ts[0].range = calStore()[ts[0].hand] || null; // rentang pribadi per tangan dari kalibrasi lengkap
}

// Kalibrasi lengkap: pemain memegang bat di beberapa posisi ekstrem, hasilnya jadi rentang gerak pribadi (tersimpan di laptop ini).
const CALKEY = 'telapak-cal';
const calStore = () => { try { return JSON.parse(localStorage.getItem(CALKEY)) || {}; } catch { return {}; } };
const LANGKAH = ['kanan', 'kiri', 'atas', 'bawah', 'depan', 'belakang']; // teksnya: cal.step.<langkah> di i18n.js
async function holdRaw(t, label) { // median 12 frame baru selagi telapak terlihat
  const buf = []; let last = null;
  while (buf.length < 12 && role) {
    calMsg = t.palm ? label + ' ' + tl('cal.hold') : tl('cal.miss2');
    if (t.palm && t.raw && t.raw !== last) { buf.push(t.raw); last = t.raw; }
    await sleep(40);
  }
  const med = k => buf.map(b => b[k]).sort((a, b) => a - b)[buf.length >> 1];
  return {x: med('x'), y: med('y'), z: med('z')};
}
async function fullCalibrate() {
  if (role === 'duo') return say(tl('cal.duo'));
  if (!role || calMsg || mouseCtl() || !poseStat.ready || screenNow === 'wait' || screenNow === 'menu') return;
  if (screenNow === 'pause') go('main');
  setPause(true);
  const t = trackers[0], n = LANGKAH.length + 1;
  await calibrate(); // posisi siap: netral roll, pitch, kepala
  const netral = await holdRaw(t, tl('cal.step', {i: 1, n, s: tl('cal.step.siap')}) + '.'), got = {};
  for (const [i, k] of LANGKAH.entries()) {
    const teks = tl('cal.step.' + k);
    for (let s = 2; s > 0 && role; s--) { calMsg = tl('cal.step', {i: i + 2, n, s: teks}) + '… ' + s; await sleep(1000); }
    got[k] = await holdRaw(t, tl('cal.step', {i: i + 2, n, s: teks}) + '.');
  }
  for (let s = 2; s > 0 && role; s--) { calMsg = tl('cal.back') + ' ' + s; await sleep(1000); }
  calMsg = '';
  if (!role) return;
  const R = calRange(netral, got), bad = ['x', 'y', 'z'].filter(k => !R[k]).map(k => tl('cal.axis.' + k));
  t.range = R; localStorage.setItem(CALKEY, JSON.stringify({...calStore(), [t.hand]: R}));
  say(bad.length ? tl('cal.narrow', {a: bad.join(', ')}) : tl(t.hand === 'L' ? 'cal.savedL' : 'cal.savedR'));
  setPause(false);
}
function say(teks) { toastQ = toastQ.then(async () => { const e = $('toast'); e.textContent = teks; e.hidden = false; await sleep(3500); e.hidden = true; }); }
function setPause(v) { if (role === 'guest') send({t: 'pause', v}, 3); else S.paused = v; }
async function recalibrate() {
  if (!role || calMsg || mouseCtl() || screenNow === 'wait' || screenNow === 'menu') return;
  if (screenNow === 'pause') go('main');
  setPause(true); await calibrate(); setPause(false);
}
function kembali() { // Esc: satu langkah mundur dari layar mana pun
  if (screenNow === 'settings') go(setFrom);
  else if (screenNow === 'karier') { if ($('kBagan').hidden) go('menu'); else renderKarier(); }
  else if (screenNow === 'stats' || screenNow === 'liga' || screenNow === 'tantang') go('menu');
  else if (screenNow === 'upacara') tutupUpacara();
  else if (screenNow === 'main' && rayakan) selesaiRayakan();
  else if (screenNow === 'pause') resume();
  else if (screenNow === 'main') openPause();
}
function openPause() { if (screenNow === 'main' && S.ph !== 'wait' && !calMsg) { setPause(true); go('pause'); } }
function resume() { if (screenNow === 'pause') { setPause(false); go('main'); } }
function again() {
  if (S.ph !== 'over') return;
  if (kar && kar.jenis === 'tantang' && kar.selesai) { const lanjut = !!tg.jalan; fail(''); if (lanjut) mulaiTantangan(); else { renderTantang(); go('tantang'); } return; }
  if (kar && kar.selesai) return keKompetisi();
  rayakan = null; $('raya').hidden = true;
  if (role === 'guest') send({t: 'again'}, 3); else { S.miss = null; startRound(S, poinMain(), S.ts); go('main'); }
}
const fullscreen = () => { // iPhone tidak punya layar penuh untuk halaman web: tombolnya disembunyikan (lihat bawah), tombol F diam
  const el = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => { /* ditolak browser */ });
};
if (!document.documentElement.requestFullscreen) $('full').hidden = true;
$('pauseBtn').onclick = openPause; $('resume').onclick = resume; $('again').onclick = again; $('next').onclick = keKompetisi; $('upLanjut').onclick = () => tutupUpacara();
$('cal').onclick = $('cal2').onclick = recalibrate; $('calFull').onclick = fullCalibrate; $('hand').onchange = recalibrate; $('full').onclick = fullscreen;
$('quit').onclick = $('quit2').onclick = $('cancel').onclick = () => fail('');
$('sound').onchange = () => snd.setSound($('sound').checked);
$('spd').onchange = () => { if (role && role !== 'guest') S.ts = +$('spd').value; };
$('lvl').onchange = () => { if (cpu && cpu.p.id === 'cepat') cpu.p = quick(+$('lvl').value); };
$('ctrl').onchange = () => { $('pip').style.display = mouseCtl() || !poseStat.ready ? 'none' : 'block'; localStorage.setItem('telapak-ctrl', $('ctrl').value); };
// bawaan: kamera di laptop, sentuh di HP dan tablet (berdiri 2 meter dari layar HP tidak praktis)
$('ctrl').value = localStorage.getItem('telapak-ctrl') || (matchMedia('(pointer: coarse)').matches ? 'mouse' : 'kamera');
// Setelan lain diingat di perangkat ini. Yang disimpan nilai elemen formulirnya; nilai yang sudah tidak ada pilihannya diabaikan.
const SETKEY = 'telapak-set', SETEL = ['name', 'assist', 'lvl', 'win', 'spd', 'hand', 'acc', 'smooth', 'headpov', 'pitch', 'replay', 'sound', 'broker'];
const nilaiSet = e => e.type === 'checkbox' ? e.checked : e.value;
try {
  const d = JSON.parse(localStorage.getItem(SETKEY)) || {};
  for (const id of SETEL) {
    const e = $(id), v = d[id]; if (v === undefined) continue;
    if (e.type === 'checkbox') e.checked = !!v; else if (e.tagName !== 'SELECT' || [...e.options].some(o => o.value === String(v))) e.value = v;
  }
} catch { /* data rusak: pakai bawaan */ }
const simpanSet = () => { try { localStorage.setItem(SETKEY, JSON.stringify(Object.fromEntries(SETEL.map(id => [id, nilaiSet($(id))])))); } catch { /* tetap berlaku sampai halaman ditutup */ } };
for (const id of SETEL) $(id).addEventListener('change', simpanSet);
snd.setSound($('sound').checked);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.repeat) { if (document.activeElement) document.activeElement.blur(); return kembali(); }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,button,summary')) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); if (replay) replay = null; else if (rayakan && screenNow === 'main') selesaiRayakan(); else if (screenNow === 'result') again(); else if (screenNow === 'upacara') tutupUpacara(); else resume(); }
  else if (k === 'p') screenNow === 'pause' ? resume() : openPause();
  else if (k === 'k') recalibrate();
  else if (k === 'l') fullCalibrate();
  else if (k === 'f') fullscreen();
});

// ---------- mouse / sentuh ----------
addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect(), a = role === 'duo' ? r.width / 2 / r.height : r.width / r.height, h = ndcToHand((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, a, KAM);
  mouse.x = clamp(h.x, -1.3, 1.3); mouse.y = clamp(h.y, -.1, 1.3);
});
addEventListener('wheel', e => { if (screenNow === 'main') mouse.z = clamp(mouse.z - Math.sign(e.deltaY) * .1); }, {passive: true});
// Mouse atau sentuh: klik/ketuk saat giliran servis = lempar bola sekarang (tanpa klik, bola dilempar sendiri setelah jeda)
let lemparKlik = false;
const SENTUH = matchMedia('(pointer: coarse)').matches;
cv.addEventListener('pointerdown', () => { if (replay) replay = null; else if (rayakan && screenNow === 'main') selesaiRayakan(); else if (mouseCtl() && screenNow === 'main') lemparKlik = true; });

// ---------- umpan balik ----------
const fx = {hits: 0, bounces: 0, smashes: 0, pts: 0, my: -1, op: -1, cords: 0, edges: 0, lets: 0, shotAt: 0};
const note = {t: '', until: 0}; // kabar singkat saat reli: net, tepi meja, lob, drop shot
function onMyHit(T, smash) { // statistik pukulan pemain laptop ini
  const d = {pukulan: 1}; if (T.w > .4) d.topspin = 1; if (smash) d.smash = 1;
  progress(d);
}
const panOf = x => (ownSide() === 'g' ? -1 : 1) * clamp(x / 1.1, -1, 1) * (role === 'duo' ? 0 : .7); // suara ikut posisi bola di layar
function fxHit(D, side) {
  const smash = D.smashes > fx.smashes;
  view.burst({x: D.bx, y: D.by, z: D.bz}, smash ? 0xffffff : COLOR[side], smash ? 30 : 14, smash ? 2.6 : 1.5);
  const pan = panOf(D.bx);
  if (smash) { snd.sSmash(pan); if (!reduced.matches) view.kick(.08); view.cheer(1.2); }
  else snd.sHit(clamp(Math.hypot(D.vx, D.vz) / 8), pan);
  fx.smashes = D.smashes;
}
let toastQ = Promise.resolve();
function progress(delta) {
  const baru = store.add(prog, delta); store.save(prog);
  for (const a of baru) toastQ = toastQ.then(async () => { const e = $('toast'); e.textContent = '★ ' + tl('ach.' + a.id + '.n') + ': ' + tl('ach.' + a.id + '.k'); e.hidden = false; snd.sChime(); await sleep(3000); e.hidden = true; });
}

// ---------- tutorial ----------
const TUT = [ // teksnya: tut.0 .. tut.4 di i18n.js
  {ok: c => c.moved > 1.5}, {ok: c => c.hits >= 1}, {ok: c => c.in >= 3}, {ok: c => c.top >= 1}, {ok: c => c.hard >= 1}
];
function tutEnter() { tut.c = {moved: 0, hits: 0, in: 0, top: 0, hard: 0, sl: S.sl}; setText('tip', tl('tut.head', {i: tut.i + 1, n: TUT.length, s: tl('tut.' + tut.i)})); }
function tutTick(dt, own) {
  const c = tut.c, b = prevBat.h; if (b) c.moved += Math.abs(own.x - b.x);
  c.in = S.sl - c.sl;
  if (!TUT[tut.i].ok(c)) return;
  snd.sChime();
  if (++tut.i < TUT.length) return tutEnter();
  tut = null; setText('tip', tl('tut.done'));
  setTimeout(() => { if (!tut) setText('tip', ''); }, 6000);
  progress({tutorial: true});
}
function tutHit() { if (!tut) return; tut.c.hits++; if (S.w > .4) tut.c.top++; if (sp.h.s >= 2) tut.c.hard++; }

// ---------- HUD ----------
const setText = (id, t) => { const e = $(id); if (e.textContent !== String(t)) e.textContent = t; };
function flip(id, v, key) {
  if (fx[key] === v) return;
  fx[key] = v; setText(id, v);
  const e = $(id); e.classList.remove('flip'); void e.offsetWidth; e.classList.add('flip');
}
const WHY = ['lowtoss', 'serve', 'toss', 'net', 'out', 'wide', 'own']; // alasan poin: why.<alasan> di i18n.js
// penyebab utama galat pukulan (physics.launch), supaya kesalahan bisa dipelajari: cause.<penyebab>
const CAUSE = ['atas', 'bawah', 'samping', 'keras', 'sudut', 'topspin', 'backspin'];
function missText(m) {
  if (!m || m.d > 5) return tl('miss.far');
  return tl(Math.abs(m.dx) > Math.abs(m.dy) ? (m.dx > 0 ? 'miss.left' : 'miss.right') : (m.dy > 0 ? 'miss.low' : 'miss.high'));
}
// keterangan kompetisi di bawah papan skor
function labelLaga() {
  if (!kar) return '';
  if (kar.jenis === 'tur') return `${nmTur(kar.k)} · ${nmBabak(kar.babak)}${kar.perlu > 1 ? ' · ' + tl('hud.games', {a: kar.seri[0], b: kar.seri[1]}) : ''} · `;
  if (kar.jenis === 'liga' && lg.m) return `${nmDiv(lg.m.div)} · ${tl('hud.week', {n: lg.m.pekan + 1})} · `;
  if (kar.jenis === 'tantang') return `${tl('gnt.n')} · ${tl('hud.gnt', {n: (tg.jalan ? tg.jalan.n : 0) + 1})} · `;
  return tl('hud.spar') + ' · ';
}
function hud() {
  const me = ownSide(), guest = role === 'guest', lat = S.mode === 'latihan', duo = role === 'duo';
  if (role && (!guest || conn)) {
    if (S.ph === 'over' && screenNow === 'main' && !rayakan) mulaiRayakan();
    else if (S.ph !== 'over' && (screenNow === 'result' || rayakan)) { rayakan = null; $('raya').hidden = true; if (screenNow === 'result') go('main'); }
  }
  const my = guest ? S.sr : S.sl, op = guest ? S.sl : S.sr;
  flip('cL', my, 'my'); flip('cR', op, 'op');
  setText('nmL', (guest ? S.ng : S.nh) || tl('you')); setText('nmR', (guest ? S.nh : S.ng) || tl('opp'));
  const serving = S.ph === 'serve' || S.ph === 'play';
  $('nmL').classList.toggle('srv', serving && S.srv === me && !lat); $('nmR').classList.toggle('srv', serving && S.srv !== me && !lat);
  const deuce = Math.min(S.sl, S.sr) >= S.win - 1;
  setText('goal', lat ? tl('hud.practice') : labelLaga() + (deuce ? tl('hud.deuce') : tl('hud.to', {n: S.win})));
  setText('rally', S.rally >= 2 && S.ph !== 'over' ? tl('hud.rally', {n: S.rally}) : '');
  $('pip').classList.toggle('kanan', trackers[0].hand === 'L' && !duo);

  let msg = '';
  if (replay) msg = tl('hud.replay');
  else if (screenNow === 'main' && !rayakan) {
    if (calMsg) msg = calMsg;
    else if (S.paused) msg = tl('hud.paused');
    else if (conn && performance.now() - rxT > 2000) msg = tl('hud.waitOpp');
    else if (S.ph === 'wait') msg = tl('hud.waitReady');
    else if (S.ph === 'serve') msg = lat ? '' : duo ? tl(S.srv === 'h' ? 'srv.left' : 'srv.right') : S.srv === me ? tl(S.toss || gToss ? (S.arcade ? 'srv.hit' : 'srv.hitDown') : S.hold ? (S.t > 0 ? 'srv.hold' : S.t > -2.5 ? 'srv.toss' : 'srv.faster') : mouseCtl() ? (SENTUH ? 'srv.tap' : 'srv.click') : 'srv.auto') : tl('srv.opp');
    else if (S.ph === 'point' && S.why === 'let') msg = tl('pt.let');
    else if (S.ph === 'point') {
      const why = S.why === 'miss' ? (S.miss && S.miss.side === me && !duo ? missText(S.miss) : '') : tl('why.' + S.why) + (S.last === me && !duo && CAUSE.includes(S.cause) && ['net', 'out', 'wide', 'own'].includes(S.why) ? ', ' + tl('cause.' + S.cause) : '');
      if (lat) msg = S.pw === 'h' ? tl('pt.in') : tl('pt.fail', {w: why});
      else if (duo) msg = tl(S.pw === 'h' ? 'pt.left' : 'pt.right') + (S.why !== 'miss' ? ': ' + why : '');
      else msg = S.pw === me ? tl('pt.you') : tl('pt.opp') + (why ? ': ' + why : '');
    }
  }
  if (!msg && S.ph === 'play' && performance.now() < note.until) msg = note.t;
  setText('msg', msg);

  // suara, efek, dan statistik dipicu oleh penghitung di keadaan, jadi tamu ikut mendapatkannya
  if (S.hits !== fx.hits && !(pend && S.hits < fx.hits)) { // tamu: pukulan prediksi sudah diberi efek, tunggu konfirmasi host
    if (S.hits > fx.hits) fxHit(S, S.last); fx.hits = S.hits; }
  if (S.bounces !== fx.bounces) { fx.bounces = S.bounces; snd.sBounce(panOf(S.bx), ownSide() === (S.bz > 0 ? 'h' : 'g') ? 1 : .6); } // pantulan di meja seberang terdengar lebih jauh
  const kabar = x => { note.t = x; note.until = performance.now() + 900; };
  if (S.cords !== fx.cords) { if (S.cords > fx.cords) { snd.sTick(); kabar(tl('nt.net')); } fx.cords = S.cords; }
  if (S.edges !== fx.edges) { if (S.edges > fx.edges) kabar(tl('nt.edge')); fx.edges = S.edges; }
  if (S.lets !== fx.lets) { if (S.lets > fx.lets) snd.sTick(); fx.lets = S.lets; }
  if (S.hits !== fx.shotAt) { fx.shotAt = S.hits; if (S.shot === 'lob') kabar(tl('nt.lob')); else if (S.shot === 'drop') kabar(tl('nt.drop')); }
  const pts = S.sl + S.sr;
  if (pts > fx.pts) {
    const win = S.pw === me;
    snd.sPoint(win || duo); if (S.rally >= 6) { snd.sCrowd(S.rally >= 12); view.cheer(1.5); } else if (S.rally >= 3 && S.why !== 'miss') snd.sOoh(); // reli berakhir di net atau keluar: penonton berseru
    if (!duo) {
      if (S.miss && S.miss.side === me && S.miss.d <= 5) store.logShot({hit: 0, d: +S.miss.d.toFixed(3), dx: +S.miss.dx.toFixed(3), dy: +S.miss.dy.toFixed(3), bh: +backhand(me, batOf(S, me).x, myHand()), p: +batOf(S, me).p.toFixed(2)});
      progress(lat ? (win ? {latihan: 1, reli: S.rally} : {reli: S.rally}) : {reli: S.rally});
    }
  }
  fx.pts = pts;
}

// ---------- akhir pertandingan: selebrasi, hasil, dan upacara podium ----------
// Saat pertandingan usai: kamera siaran mengitari pemenang, konfeti dan fanfare bila kamu menang, judul besar di layar. Sekitar 3,5 detik
// (atau tekan Spasi/klik) kemudian: upacara podium bila kompetisinya baru selesai dengan medali untukmu, atau langsung layar hasil.
let rayakan = null; // {t0, menang, sisi: sisi pemenang, upacara: data podium | null}
const RAYA_LAMA = 3600;
function mulaiRayakan() {
  const guest = role === 'guest', duo = role === 'duo', my = guest ? S.sr : S.sl, op = guest ? S.sl : S.sr, win = my > op, sisi = S.sl > S.sr ? 'h' : 'g';
  const h = hitungHasil(win, my, op);
  rayakan = {t0: performance.now(), menang: win || duo, sisi, upacara: h.upacara};
  const nama = sisi === 'h' ? S.nh : S.ng;
  setText('rayaT', duo ? tl('raya.wins', {n: nama}) : h.judul || tl(win ? 'raya.win' : 'raya.lose'));
  setText('rayaS', `${my} : ${op}` + (h.sub ? ' · ' + h.sub : ''));
  const R = $('raya'); R.className = win || duo ? 'menang' : 'kalah'; R.hidden = false; void R.offsetWidth; R.classList.add('main');
  if (win || duo) { snd.sFanfare(h.upacara || h.besar); snd.sCrowd(true); view.cheer(4); if (!reduced.matches) view.konfeti(h.besar ? 420 : 240); }
  else { snd.sKalah(); view.cheer(1.2); }
}
function selesaiRayakan() {
  if (!rayakan) return;
  const u = rayakan.upacara; rayakan.t0 = -1e9; $('raya').hidden = true;
  if (u) bukaUpacara(u); else go('result');
}
function bukaUpacara(u) {
  view.upacara(u.podium.map(id => !id ? null : id === KAMU ? {id: 'pemain', pemain: true} : {id, rupa: lawan(id)}));
  setText('upAtas', u.atas); setText('upJ', u.judul); setText('upSub', u.sub);
  const L = $('upNama'); L.textContent = '';
  u.podium.forEach((id, i) => { if (!id) return; const w = el('span', id === KAMU ? 'aku' : ''); w.append(lencana('gsb'[i]), document.createTextNode(' ' + nmPeserta(id))); L.append(w); });
  snd.sUpacara(); go('upacara'); $('upLanjut').focus();
}
function tutupUpacara() { if (screenNow !== 'upacara') return; view.upacara(null); go('result'); }

// Catat hasil ke statistik dan kompetisi, isi layar hasil. Hasil: {judul, sub, upacara, besar}
function hitungHasil(win, my, op) {
  const guest = role === 'guest', duo = role === 'duo';
  setText('resT', duo ? tl('raya.wins', {n: S.sl > S.sr ? S.nh : S.ng}) : tl(win ? 'res.win' : 'res.lose', {n: (win ? (guest ? S.ng : S.nh) : (guest ? S.nh : S.ng)) || tl(win ? 'you' : 'opp')}));
  setText('resS', `${my} : ${op}`); setText('resR', tl('res.shots', {n: S.best}));
  setText('resD', tl('res.dur', {m: Math.floor(S.dur / 60), s: Math.floor(S.dur % 60)}));
  let next = '', judul = '', sub = '', upacara = null, besar = false;
  const d = {main: 1, detik: S.dur};
  if (duo) d.berdua = 1;
  else { if (win) d.menang = 1; if (win && op === 0) d.bersih = 1; if (net()) d.duel = 1; }
  $('again').hidden = false; $('next').hidden = true; $('again').firstChild.textContent = tl('again'); $('next').className = '';
  if (kar) {
    const o = lawan(kar.id), lemah = tl('res.weak', {o: oNama(o.id), w: oLemah(o.id)});
    kj.kenal[o.id] = 1;
    const selesaiKomp = () => { kar.selesai = true; $('again').hidden = true; $('next').hidden = false; $('next').className = 'utama'; };
    if (kar.jenis === 'latih') { if (!win) next = lemah; }
    else if (kar.jenis === 'tur') {
      kar.seri[win ? 0 : 1]++;
      const k = kar.k, tt = kj.t[k], r = babakKini(tt), lolos = kar.seri[0] > kar.seri[1];
      if (Math.max(...kar.seri) < kar.perlu) { // final: masih ada gim berikutnya
        next = tl('res.series', {a: kar.seri[0], b: kar.seri[1], n: kar.perlu}); $('again').firstChild.textContent = tl('res.nextGame');
        sub = tl('hud.games', {a: kar.seri[0], b: kar.seri[1]});
      } else {
        catat(tt, lolos, kar.perlu > 1 ? kar.seri.slice() : [my, op], S.win); selesaiKomp();
        if (selesai(tt)) {
          const m = tt.medali;
          if (m) {
            kj[{g: 'piala', s: 'perak', b: 'perunggu'}[m]][k]++; kj.buka = Math.max(kj.buka, Math.min(k + 1, KEJUARAAN.length - 1));
            d[{g: 'emas', s: 'perak', b: 'perunggu'}[m]] = 1;
            if (m === 'g') { d.piala = 1; d[['juara', 'juaraKota', 'juaraNas', 'juaraAsia', 'juaraDunia', 'juaraMaster'][k]] = true; judul = tl('raya.champ'); besar = true; }
            upacara = {podium: podium(tt), atas: `${tl('tour.n')} · ${nmTur(k)}`, judul: tl('up.' + m), sub: m === 'g' ? tl('up.champSub', {k: nmTur(k)}) : tl('up.medalSub', {k: nmTur(k)})};
          }
          next = (m === 'g' ? tl('br.champ', {k: nmTur(k)}) : m === 's' ? tl('br.silver') : m === 'b' ? tl('br.bronze') : r === 3 ? tl('br.fourth') : tl('br.outAt', {r: nmBabak(r)}))
            + (m && k + 1 < KEJUARAAN.length && kj.buka === k + 1 ? ' ' + tl('br.unlocked', {n: nmTur(k + 1)}) : '') + (m ? '' : ' ' + lemah);
        } else if (lolos) next = tl('res.through', {r: nmBabak(babakKini(tt)), o: oNama(lawanKini(tt).id)});
        else next = tl('res.toBronze', {o: oNama(lawanKini(tt).id)}) + ' ' + lemah;
      }
    } else if (kar.jenis === 'liga' && lg.m) {
      const m = lg.m, div = m.div; catatLiga(m, win, [my, op], S.win); selesaiKomp();
      if (m.selesai) {
        const p = peringkatKu(m);
        if (p === 1) { lg.gelar[div]++; d.liga = 1; if (div === DIVISI.length - 1) d.ligaTop = true; judul = tl('raya.leagueChamp'); besar = true; }
        if (p <= 2 && div < DIVISI.length - 1) lg.buka = Math.max(lg.buka, div + 1);
        if (p <= 3) upacara = {podium: klasemen(m).slice(0, 3).map(r => r.id), atas: `${tl('league.n')} · ${nmDiv(div)}`, judul: tl('up.' + 'gsb'[p - 1]), sub: tl('up.leagueSub', {d: nmDiv(div), p})};
        next = tl('lg.done', {p}) + (p <= 2 && div < DIVISI.length - 1 ? ' ' + tl('lg.promo', {d: nmDiv(div + 1)}) : '');
      } else next = tl('lg.after', {p: peringkatKu(m), n: m.pekan + 1});
    } else if (kar.jenis === 'tantang') {
      const h = catatTantangan(tg, win), md = medaliTantangan(h.n); selesaiKomp(); d.tantang = h.n;
      if (h.selesai) {
        next = tl('gnt.over', {n: h.n}) + (md ? ' ' + tl('gnt.medal', {m: tl('medal.' + MEDALI[md])}) : '') + (h.rekor ? ' ' + tl('gnt.record') : '');
        sub = tl('gnt.streak', {n: h.n});
        if (md === 'l') { upacara = {podium: [KAMU, null, null], atas: tl('gnt.n'), judul: tl('up.legend'), sub: tl('up.legendSub', {n: h.n})}; besar = true; judul = tl('raya.legend'); }
        $('next').className = 'utama';
      } else {
        next = tl('gnt.won', {n: h.n, o: oNama(lawanTantangan(tg).id)}) + (h.rekor ? ' ' + tl('gnt.record') : '');
        sub = tl('gnt.streak', {n: h.n});
        $('again').hidden = false; $('again').firstChild.textContent = tl('gnt.nextOpp'); $('next').className = '';
      }
    }
  }
  setText('resNext', next);
  progress(d);
  return {judul, sub, upacara, besar};
}

// ---------- servis: lempar bola dengan tangan bebas ----------
// Hanya untuk satu pemain kamera yang sedang servis. Mouse, berdua satu kamera, atau tangan bebas tidak terlihat 2,5 s: lemparan otomatis.
const tossBuf = [], held = {start: 0, seen: 0};
function handServe(side, aspect, eye, now) {
  if (S.arcade || mouseCtl() || role === 'duo' || !poseStat.ready || S.ph !== 'serve' || S.srv !== side || S.toss) { tossBuf.length = 0; held.start = 0; return null; }
  if (!held.start) held.start = held.seen = now;
  const f = trackers[0].free, fresh = f && now - f.t < 150;
  if (fresh) held.seen = now;
  if (now - held.seen > 2500) return null;
  if (!fresh) return {pos: null, v: 0};
  const w = toWorld(side, {x: f.x, y: f.y, z: .5, r: 0, p: 0}, aspect, eye); // z .5 = kedalaman garis servis
  tossBuf.push({t: now / 1000, y: w.y}); while (tossBuf.length && now / 1000 - tossBuf[0].t > .6) tossBuf.shift();
  return {pos: {x: clamp(w.x, -.6, .6), y: clamp(w.y, .8, 1.35)}, v: S.t <= 0 ? tossDetect(tossBuf) : 0};
}

// ---------- loop ----------
// e: geseran kepala pemain. Bat ikut bergeser bersama mata, jadi yang terlihat menutupi bola tetap dinilai kena.
// Bingkai kamera pemain: otomatis menurut bentuk dan ukuran layar (bidik di physics.js), digeser slider "Jarak kamera" yang disimpan terpisah
// untuk layar tegak (p) dan mendatar (l). Dipakai bersama oleh pemetaan tangan/kursor ke bat dan oleh gambar, jadi bat tetap di bawah tangan.
const KAMKEY = 'telapak-kam', zum = {p: 0, l: 0};
try { const z = JSON.parse(localStorage.getItem(KAMKEY)); for (const k in zum) if (z && Number.isFinite(z[k])) zum[k] = clamp(z[k], -1, 1); } catch { /* data rusak: pakai bawaan */ }
let KAM = bidik(16 / 9), kamSisi = '';
function kamera(aspect, W, H) {
  const sisi = aspect < 1 ? 'p' : 'l';
  if (sisi !== kamSisi) { kamSisi = sisi; $('kam').value = zum[sisi]; setText('kamK', tl(sisi === 'p' ? 'set.kam.p' : 'set.kam.l')); }
  KAM = bidik(aspect, zum[sisi], (560 - Math.min(W, H)) / 160); // layar pendek (HP mendatar): meja diperbesar
}
$('kam').oninput = () => { if (!kamSisi) return; zum[kamSisi] = +$('kam').value; try { localStorage.setItem(KAMKEY, JSON.stringify(zum)); } catch { /* tetap berlaku sampai halaman ditutup */ } };
const toWorld = (side, m, aspect, e) => { const s = side === 'h' ? 1 : -1, b = handToBat(m.x, m.y, m.z, aspect, KAM); return {x: s * (b.x + e.x), y: b.y + e.y, z: s * b.z, r: s * m.r, p: s * m.p}; };
function measureSwing(dt) { // kecepatan ayun untuk kekuatan pukulan dan spin
  for (const p of ['h', 'g']) {
    const b = batOf(S, p), q = prevBat[p];
    if (q && dt > 0) { sp[p].s += (Math.hypot(b.x - q.x, b.y - q.y, b.z - q.z) / dt - sp[p].s) * .3; sp[p].vy += ((b.y - q.y) / dt - sp[p].vy) * .3; sp[p].vx += ((b.x - q.x) / dt - sp[p].vx) * .3; }
    prevBat[p] = b;
  }
}
function setBat(side, b) { if (side === 'h') Object.assign(S, {hx: b.x, hy: b.y, hz: b.z, hr: b.r, hp: b.p}); else Object.assign(S, {gx: b.x, gy: b.y, gz: b.z, gr: b.r, gp: b.p}); }
const snapBall = () => ({bx: S.bx, by: S.by, bz: S.bz, vx: S.vx, vy: S.vy, vz: S.vz, w: S.w, wl: S.wl, ws: S.ws, srv: S.srv, sl: S.sl, sr: S.sr, nh: S.nh, ng: S.ng, ph: S.ph, bn: S.bn, tx: S.tx, tz: S.tz, last: S.last, hits: S.hits, smashes: S.smashes});

let prev = performance.now(), nDraw = 0, tFps = performance.now(), lastPose = 0;
function tick(now) {
  requestAnimationFrame(tick); // dijadwalkan dulu: error di satu frame tidak boleh membekukan game
  const dt = Math.min((now - prev) / 1000, .033); prev = now;
  const duo = role === 'duo', W = cv.clientWidth, H = cv.clientHeight, aspect = duo ? W / 2 / H : W / H;
  if (W && H) kamera(aspect, W, H);
  readPose(vid, trackers, {hand: $('hand').value, hand2: [$('hand').value, $('hand').value], smooth: +$('smooth').value, pitch: $('pitch').checked, head: headOn()});

  // nilai tangan tiap sisi lokal, dikejar tiap frame layar
  const kf = 1 - Math.exp(-(!duo && mouseCtl() ? 60 : 200) * dt); // kamera sudah dihaluskan One Euro: kejaran cepat, hanya meratakan 42 Hz pose ke frame layar
  const src = duo ? {h: trackers[0].fil, g: trackers[1].fil} : {[ownSide()]: mouseCtl() ? mouse : trackers[0].fil};
  const head = !headOn() ? {} : duo ? {h: trackers[0].head, g: trackers[1].head} : {[ownSide()]: trackers[0].head};
  const own = {}, eye = {};
  for (const side in src) { eye[side] = head[side] || ZERO; for (const k in mine[side]) mine[side][k] += (src[side][k] - mine[side][k]) * kf; own[side] = toWorld(side, mine[side], aspect, eye[side]); }

  const stale = conn && now - rxT > 2000; // lawan pindah tab atau jaringan macet: tahan permainan
  if (conn && now - rxT > 30000) fail(tl('net.timeout'));
  if (rayakan && screenNow === 'main' && now - rayakan.t0 > RAYA_LAMA) selesaiRayakan();
  const local = role === 'cpu' || role === 'duo' || (role === 'host' && conn);
  if (local && !S.paused && !stale && !calMsg && !replay) {
    const as = +$('assist').value; S.arcade = !tut && as < 0; S.err = tut ? 0 : Math.max(0, as); // -1 = arkade
    S.errG = S.mode === 'latihan' ? 0 : S.err; // mesin latihan selalu rapi; komputer kena galat kontak yang sama dengan pemain
    for (const side in own) { setBat(side, own[side]); S[side + 'ex'] = eye[side].x; S[side + 'ey'] = eye[side].y; }
    if (duo) { S.hh = trackers[0].hand; S.gh = trackers[1].hand; } else S.hh = myHand(); // komputer: tangan kanan dari newState
    if (!duo) { // servis pemain laptop ini: bola di tangan bebas sampai dilempar
      const me = ownSide(), hs = handServe(me, aspect, eye[me] || ZERO, now);
      if (hs) { S.hold = true; if (hs.pos) { S.bx = hs.pos.x; S.by = hs.pos.y; } if (hs.v) { toss(S, hs.v, true); tossBuf.length = 0; } }
      else if (S.ph === 'serve' && S.srv === me && !S.toss) S.hold = false;
      if (lemparKlik && S.ph === 'serve' && S.srv === me && !S.toss && !S.hold && S.t < 1.2) S.t = Math.min(S.t, TOSS_ANC); // langsung ke ancang-ancang lemparan
    }
    if (cpu) cpu.think(S, dt);
    if (tut) tutTick(dt, own.h); // sebelum measureSwing: tutTick membaca posisi bat frame sebelumnya
    measureSwing(dt);
    const before = S.ph, hits = S.hits;
    if (role === 'host') prevS = structuredClone(S);
    hitstop = Math.max(0, hitstop - dt);
    step(S, hitstop > 0 ? dt * .15 : dt, {
      swing: side => cpu && side === 'g' ? cpu.swing(S) : {...sp[side]},
      remote: side => role === 'host' && side === 'g',
      onHit: (side, r, smash) => {
        if (side === ownSide() || duo) { if (!duo) { onMyHit(S, smash); store.logShot({hit: 1, d: +r.d.toFixed(3), along: +r.along.toFixed(3), cause: S.cause, w: +S.w.toFixed(2), bh: +backhand(side, batOf(S, side).x, myHand()), p: +batOf(S, side).p.toFixed(2)}); } if (side === 'h') tutHit(); }
      }
    });
    if (REKAM && !duo) { // ?rekam: rekaman per frame untuk menganalisa gerakan bat; baca dengan telapakRekam di konsol
      const me = ownSide(), t = trackers[0], b = batOf(S, me), r = v => v == null ? null : +v.toFixed(4);
      REKAM.push({t: r(now), dt: r(dt), pf: poseStat.frames, palm: t.palm ? 1 : 0, raw: t.raw && [r(t.raw.x), r(t.raw.y), r(t.raw.z)],
        fil: [r(t.fil.x), r(t.fil.y), r(t.fil.z), r(t.fil.r), r(t.fil.p)], bat: [r(b.x), r(b.y), r(b.z), r(b.r), r(b.p)], sw: [r(sp[me].s), r(sp[me].vx), r(sp[me].vy)],
        ball: [r(S.bx), r(S.by), r(S.bz)], eye: [r(S[me + 'ex']), r(S[me + 'ey'])], ph: S.ph, bn: S.bn, last: S.last, hit: S.hits !== hits ? S.last : 0, pt: before === 'play' && S.ph === 'point' ? S.why + ':' + S.pw : 0});
      if (REKAM.length > 30000) REKAM.shift();
    }
    if (S.hits !== hits) hitstop =reduced.matches || net() ? 0 : S.smashes > fx.smashes ? .12 : .045; // duel: tanpa hitstop, prediksi bola tamu tidak mengenalnya
    if (before === 'play') rec.push({D: snapBall(), bats: {h: batOf(S, 'h'), g: batOf(S, 'g')}, dt});
    while (rec.length > 200) rec.shift();
    if (before === 'play' && S.ph === 'point') {
      if (role === 'host' && S.miss && S.miss.side === 'g') lastEnd = {at: now, s: prevS};
      const smashEnd = rec.some(f => f.D.smashes > (rec[0].D.smashes)), long = S.rally >= 6;
      if ((long || smashEnd) && role !== 'host' && !tut && $('replay').checked) replay = {frames: rec.slice(-150), t: 0, i: 0};
      rec.length = 0;
    } else if (S.ph !== 'play') rec.length = 0;
  } else if (role === 'guest' && conn && conn.open) {
    measureSwingGuest(own.g, dt);
    if (gToss) { // lemparan tamu selesai bila host sudah melempar ulang, bola sudah dipukul, atau bola jatuh
      if (S.toss) gToss.seen = true;
      if (gToss.seen && !S.toss || S.ph !== 'serve' || GB.by < TY - .4) gToss = null;
    }
    if (lemparKlik && S.ph === 'serve' && S.srv === 'g' && !S.toss && !gToss && S.t < 1.2) send({t: 'toss', id: ++tossId, x: S.bx, y: S.by, v: TOSS_V}, 3); // tamu mouse: minta host melempar sekarang
    const hs = handServe('g', aspect, eye.g, now);
    if (hs && hs.pos && !gToss) { GB.bx = hs.pos.x; GB.by = hs.pos.y; GB.vy = 0; }
    if (hs && hs.v && !gToss) {
      const tmp = {...S}; toss(tmp, hs.v, true); GB.vy = tmp.vy; tossBuf.length = 0;
      gToss = {id: ++tossId}; send({t: 'toss', id: gToss.id, x: GB.bx, y: GB.by, v: hs.v}, 3);
    }
    guestTick(dt, own.g, eye.g);
    send({t: 'p', n: ++txN, ...own.g, h: myHand(), ex: eye.g.x, ey: eye.g.y, hold: hs || gToss ? (hs && hs.pos && !gToss ? [GB.bx, GB.by] : 1) : null}); // 1 = masih menahan, posisi tak berubah
    if (now - lastPose > 1000) { lastPose = now; send({t: 'ping', c: now}); }
  }
  lemparKlik = false;
  if (role === 'host' && conn && conn.open) send({t: 's', n: ++txN, s: S});

  // gambar
  let D, bats;
  if (replay) {
    replay.t += dt * .6; // gerak lambat
    while (replay.i < replay.frames.length - 1 && replay.t > replay.frames[replay.i].dt) { replay.t -= replay.frames[replay.i].dt; replay.i++; }
    const f = replay.frames[replay.i]; D = {...f.D, ph: 'play'}; bats = f.bats;
    if (replay.i >= replay.frames.length - 1) { replay = null; view.clearTrail(); }
  } else {
    D = role === 'guest' ? {...S, ...GB} : S;
    bats = {h: batOf(S, 'h'), g: batOf(S, 'g')};
    if (net()) { const o = other(ownSide()), t = bats[o]; for (const k in oppShown) oppShown[k] += (t[k] - oppShown[k]) * kf * .5; bats[o] = {...oppShown}; }
    for (const side in own) bats[side] = own[side]; // bat sendiri selalu dari input lokal, tanpa menunggu jaringan
    if (DBG && DBG.bats) Object.assign(bats, DBG.bats);
  }
  // selebrasi: kamera siaran mengitari pemenang, juga di belakang layar hasil; upacara: kamera podium
  const raya = rayakan && S.ph === 'over' && ['main', 'result', 'upacara'].includes(screenNow) ? {sisi: rayakan.sisi, t: (now - rayakan.t0) / 1000} : null;
  const views = replay || raya || DBG && (DBG.tv || DBG.cam) ? [{side: 'tv', x: 0, y: 0, w: 1, h: 1}] : duo ? [{side: 'h', x: 0, y: 0, w: .5, h: 1}, {side: 'g', x: .5, y: 0, w: .5, h: 1}] : [{side: ownSide(), x: 0, y: 0, w: 1, h: 1}];
  view.draw({D, bats, views, hands: duo ? {h: S.hh, g: S.gh} : {h: S.hh, g: S.gh, [ownSide()]: myHand()},
    eyes: replay ? {h: ZERO, g: ZERO} : {h: {x: S.hex, y: S.hey}, g: {x: S.gex, y: S.gey}, ...eye}, inGame: !!role && screenNow !== 'wait', dt, reduced: reduced.matches, anim: {g: role === 'cpu'}, sifat: {g: cpu && cpu.p.sifat},
    aman: !role || raya ? areaBebas() : null, kamera: DBG && DBG.cam, kam: KAM, rayakan: raya && !replay ? raya : null, upacara: screenNow === 'upacara'});
  hud();
  snd.ambience(!!role && screenNow === 'main' && !S.paused, S.ph === 'play' ? S.rally / 8 : 0);
  drawPip();

  nDraw++;
  if (now - tFps >= 1000) {
    const k = 1000 / (now - tFps);
    $('fps').textContent = poseStat.ready && !mouseCtl() ? tl('fps.pose', {p: Math.round(poseStat.frames * k), c: poseStat.delegate === 'CPU' ? ' (CPU)' : '', s: Math.round(nDraw * k)}) : role ? tl('fps.screen', {s: Math.round(nDraw * k)}) : '';
    poseStat.frames = nDraw = 0; tFps = now;
  }
}
const other = p => p === 'h' ? 'g' : 'h';
let prevOwnG = null;
function measureSwingGuest(b, dt) {
  if (prevOwnG && dt > 0) { sp.g.s += (Math.hypot(b.x - prevOwnG.x, b.y - prevOwnG.y, b.z - prevOwnG.z) / dt - sp.g.s) * .3; sp.g.vy += ((b.y - prevOwnG.y) / dt - sp.g.vy) * .3; sp.g.vx += ((b.x - prevOwnG.x) / dt - sp.g.vx) * .3; }
  prevOwnG = b;
}
function drawPip() {
  const show = poseStat.ready && !mouseCtl() && !!role;
  $('pip').style.display = show ? 'block' : 'none';
  if (!show) return;
  dots.clearRect(0, 0, 160, 120);
  trackers.forEach((t, i) => {
    if (!t.palm) return;
    dots.fillStyle = i ? '#f87171' : '#34d399';
    for (const p of t.palm.pts) { dots.beginPath(); dots.arc((1 - p.x) * 160, p.y * 120, 3, 0, 7); dots.fill(); }
    dots.fillStyle = '#facc15'; dots.beginPath(); dots.arc((1 - t.palm.c.x) * 160, t.palm.c.y * 120, 6, 0, 7); dots.fill();
  });
  if (role === 'duo') { dots.strokeStyle = '#fff8'; dots.beginPath(); dots.moveTo(80, 0); dots.lineTo(80, 120); dots.stroke(); }
}

// Ekspor catatan near-miss untuk menyetel hitbox: ketik musvamosLog() di konsol.
const REKAM = new URLSearchParams(location.search).has('rekam') ? (window.musvamosRekam = []) : null;
window.musvamosLog = () => { const L = store.readLog(); console.table(L.slice(-20)); return JSON.stringify(L); };
// untuk uji otomatis; tv = paksa kamera siaran, cam = {p, l, fov} kamera bebas, bats = {h, g} paksa posisi bat; uji = fungsi dalam untuk menguji layar akhir pertandingan
const DBG = new URLSearchParams(location.search).has('debug') ? (window.__musvamos = {get S() { return S; }, get replay() { return replay; }, get view() { return view; }, get rayakan() { return rayakan; }, prog, tv: false, cam: null, bats: null,
  uji: {bukaUpacara, selesaiRayakan, mulaiKompetisi, renderBagan: k => { kjPilih = k; bukaBagan(k); go('karier'); }, go, get kar() { return kar; }, set kar(v) { kar = v; }}}) : null;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* tanpa offline pun game tetap jalan */ });
// tingkat grafis: berlaku langsung, tersimpan di laptop ini
const GFX = ['rendah', 'sedang', 'tinggi', 'ultra']; // keterangan: set.gfx.<tingkat> di i18n.js
$('gfx').value = GFX.includes(localStorage.getItem('telapak-gfx')) ? localStorage.getItem('telapak-gfx') : 'sedang';
const applyGfx = () => { view.setQuality($('gfx').value); setText('gfxK', tl('set.gfx.' + $('gfx').value)); localStorage.setItem('telapak-gfx', $('gfx').value); };
$('gfx').addEventListener('change', applyGfx); applyGfx();
// Bahasa: semua teks halaman (data-i di index.html) dipasang dari i18n.js; ganti bahasa = pasang ulang dan gambar ulang yang dihitung di sini
terapkan();
$('lang').value = getLang();
$('lang').addEventListener('change', () => {
  setLang($('lang').value); terapkan();
  document.querySelectorAll('select.seg').forEach(s => s._draw());
  [...$('setTab').children].forEach((b, i) => { b.textContent = document.querySelectorAll('#set > fieldset legend')[i].textContent; });
  ringkas(); ringkasKompetisi(); applyGfx(); kamSisi = ''; menuHighlight();
});
document.querySelectorAll('select.seg').forEach(segmen);
// Pengaturan dibagi per kelompok: tiap fieldset jadi satu tab, hanya satu yang tampil
{
  const bar = $('setTab'), kel = [...document.querySelectorAll('#set > fieldset')];
  const pilih = i => kel.forEach((f, j) => { f.hidden = j !== i; bar.children[j].setAttribute('aria-selected', String(j === i)); bar.children[j].tabIndex = j === i ? 0 : -1; });
  kel.forEach((f, i) => {
    const b = document.createElement('button'), lg = f.querySelector('legend');
    b.type = 'button'; b.textContent = lg.textContent; b.id = 'tab' + i; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', f.id = 'kel' + i);
    f.setAttribute('role', 'tabpanel'); f.setAttribute('aria-labelledby', b.id);
    b.onclick = () => pilih(i);
    b.onkeydown = e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const j = (i + d + kel.length) % kel.length; pilih(j); bar.children[j].focus(); } };
    bar.append(b);
  });
  pilih(0);
}
menuHighlight(); ringkas(); ringkasKompetisi();
requestAnimationFrame(tick);
