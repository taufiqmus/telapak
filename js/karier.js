// Karier (World Tour): enam turnamen sistem gugur berisi 8 peserta (kamu + 7 lawan). Perempat final, semifinal, final; yang kalah di semifinal
// berebut medali perunggu. Naik podium (medali apa pun) membuka turnamen berikutnya; kalah di perempat final = gugur, lalu boleh ikut lagi dengan undian baru.
// Pertandingan antarlawan disimulasikan dari peringkat 'kuat' mereka plus keberuntungan, jadi bagan tiap kali berbeda.
// Semua fungsi di sini murni (tanpa DOM), supaya bisa dites. Nama turnamen dan babak ada di i18n.js.
import {LAWAN, lawan} from './cpu.js';

export const KAMU = 'kamu';
// babak: 0 perempat final, 1 semifinal, 2 final, 3 perebutan perunggu
export const BABAK_N = 4;
// peserta: id lawan, urut dari yang terlemah; gim = kemenangan yang dibutuhkan di final; tema = warna arena (lihat arena.js)
export const KEJUARAAN = [
  {id: 'kampung', peserta: ['rina', 'pakrt', 'tono', 'bayu', 'dimas', 'wulan', 'juara'], gim: 2, tema: {a: '#14532d', b: '#052e16', aksen: '#facc15'}},
  {id: 'kota', peserta: ['bayu', 'dimas', 'wulan', 'juara', 'sari', 'agus', 'yoga'], gim: 2, tema: {a: '#0f3470', b: '#081d44', aksen: '#ff9a3c'}},
  {id: 'nasional', peserta: ['wulan', 'juara', 'sari', 'agus', 'yoga', 'mega', 'bima'], gim: 2, tema: {a: '#7f1d1d', b: '#450a0a', aksen: '#f8fafc'}},
  {id: 'asia', peserta: ['agus', 'yoga', 'mega', 'bima', 'arjun', 'kenji', 'jiho'], gim: 2, tema: {a: '#4c1d95', b: '#2e1065', aksen: '#fbbf24'}},
  {id: 'dunia', peserta: ['bima', 'kenji', 'ana', 'kofi', 'jiho', 'lucas', 'nadia'], gim: 3, tema: {a: '#0c4a6e', b: '#082f49', aksen: '#fde047'}},
  {id: 'master', peserta: ['ana', 'kofi', 'jiho', 'lucas', 'nadia', 'meilin', 'tan'], gim: 3, tema: {a: '#1c1917', b: '#0a0a0a', aksen: '#eab308'}}
];
const NK = KEJUARAAN.length;

export const karierBaru = () => ({buka: 0, piala: Array(NK).fill(0), perak: Array(NK).fill(0), perunggu: Array(NK).fill(0), t: Array(NK).fill(null), kenal: {}});
// Data lama (tangga lima lawan): yang sudah mengalahkan semuanya dianggap juara Piala Kampung. Data tiga turnamen: diperpanjang ke enam.
export function muatKarier(d) {
  const k = {...karierBaru(), ...(d.kj || {})};
  if (!d.kj && (d.karier >= 5 || d.stats && d.stats.juara)) { k.buka = 1; k.piala = [1, 0, 0, 0, 0, 0]; }
  for (const f of ['piala', 'perak', 'perunggu']) k[f] = KEJUARAAN.map((_, i) => (k[f] || [])[i] | 0);
  k.t = KEJUARAAN.map((_, i) => sah(k.t[i], i) ? k.t[i] : null);
  k.buka = Math.max(0, Math.min(NK - 1, k.buka | 0));
  k.kenal = k.kenal || {};
  return k;
}
const sah = (t, k) => !!t && Array.isArray(t.babak) && t.babak.length >= 1 && t.babak[0].length === 8 && t.babak[0].every(id => id === KAMU || KEJUARAAN[k].peserta.includes(id));

const acak = (a, rng) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Undian: kamu di paruh atas bersama tiga peserta terlemah; empat terkuat di paruh bawah. Jadi lawan makin berat tiap babak dan unggulan baru ditemui di final.
export function undi(k, rng = Math.random) {
  const p = KEJUARAAN[k].peserta;
  return {babak: [[KAMU, ...acak(p.slice(0, 3), rng), ...acak(p.slice(3), rng)]], skor: [], gugur: false, juara: false, perunggu: null, medali: null};
}
const nunggu = t => !!(t.perunggu && !t.perunggu.skor && t.perunggu.p.includes(KAMU)); // kamu menunggu perebutan perunggu
// babak yang sedang berjalan (0..3), dan lawanmu di babak itu
export const babakKini = t => nunggu(t) ? 3 : t.babak.length - 1;
export const selesai = t => !!(t.gugur || t.juara);
export function lawanKini(t) {
  if (selesai(t)) return null;
  if (nunggu(t)) return lawan(t.perunggu.p[1 - t.perunggu.p.indexOf(KAMU)]);
  const b = t.babak[t.babak.length - 1], i = b.indexOf(KAMU);
  return i < 0 ? null : lawan(b[i ^ 1]);
}
const kuat = id => id === KAMU ? 0 : lawan(id).kuat;
// Simulasi lawan vs lawan: peluang logistik dari selisih peringkat; skor ke 'sampai' poin, deuce dimainkan sampai selisih dua.
export function simulasi(a, b, sampai, rng = Math.random) {
  const pa = 1 / (1 + Math.exp(-.75 * (kuat(a) - kuat(b)))), aMenang = rng() < pa, dekat = 1 - Math.abs(2 * pa - 1);
  let kalah = Math.round((sampai - 1) * Math.min(1, (.25 + .6 * dekat) * (.55 + .9 * rng()))), menang = sampai;
  if (kalah >= sampai - 1) { kalah = sampai - 1 + Math.floor(rng() * 3); menang = kalah + 2; }
  return {menang: aMenang ? a : b, skor: aMenang ? [menang, kalah] : [kalah, menang]};
}
// satu babak penuh tanpa kamu
function babakSim(c, sampai, rng) {
  const n = [], s = [];
  for (let i = 0; i < c.length; i += 2) { const h = simulasi(c[i], c[i + 1], sampai, rng); n.push(h.menang); s.push(h.skor); }
  return {n, s};
}
// sisa bagan dimainkan sampai juaranya ketahuan, lalu perebutan perunggu (bila belum)
function tuntaskan(t, sampai, rng) {
  while (t.babak[t.babak.length - 1].length > 1) { const h = babakSim(t.babak[t.babak.length - 1], sampai, rng); t.skor.push(h.s); t.babak.push(h.n); }
  if (!t.perunggu) {
    const p = t.babak[1].filter(id => !t.babak[2].includes(id)), h = simulasi(p[0], p[1], sampai, rng);
    t.perunggu = {p, skor: h.skor, menang: h.menang};
  }
}
// Catat hasil pertandinganmu di babak ini (skor: [kamu, lawan]; final: jumlah gim), simulasikan pertandingan lain, lalu maju, ke perebutan perunggu,
// gugur, atau juara. t.medali: 'g' emas, 's' perak, 'b' perunggu, null tanpa medali.
export function catat(t, menang, skor, sampai, rng = Math.random) {
  const r = babakKini(t);
  if (r === 3) {
    const P = t.perunggu, aku = P.p[0] === KAMU;
    P.skor = aku ? skor : [skor[1], skor[0]]; P.menang = menang ? KAMU : P.p[aku ? 1 : 0];
    t.medali = menang ? 'b' : null; t.gugur = true;
    return t;
  }
  const b = t.babak[r], lanjut = [], sk = [];
  for (let i = 0; i < b.length; i += 2) {
    const [x, y] = [b[i], b[i + 1]];
    if (x === KAMU || y === KAMU) { const aku = x === KAMU; lanjut.push(menang ? KAMU : aku ? y : x); sk.push(aku ? skor : [skor[1], skor[0]]); }
    else { const h = simulasi(x, y, sampai, rng); lanjut.push(h.menang); sk.push(h.skor); }
  }
  t.skor[r] = sk; t.babak.push(lanjut);
  if (menang) {
    if (lanjut.length === 1) { t.juara = true; t.medali = 'g'; tuntaskan(t, sampai, rng); }
    return t;
  }
  if (r === 1) { // kalah di semifinal: final disimulasikan, kamu berebut perunggu dengan pecundang semifinal lainnya
    const h = babakSim(lanjut, sampai, rng); t.skor.push(h.s); t.babak.push(h.n);
    t.perunggu = {p: [KAMU, b.find((id, i) => id !== KAMU && !lanjut.includes(id) && (i >> 1) !== (b.indexOf(KAMU) >> 1))], skor: null, menang: null};
    return t;
  }
  t.gugur = true; t.medali = r === 2 ? 's' : null;
  tuntaskan(t, sampai, rng);
  return t;
}
// Podium turnamen yang sudah selesai: [emas, perak, perunggu] (id peserta), atau null bila belum tuntas
export function podium(t) {
  if (!t || t.babak.length < 4 || !t.perunggu || !t.perunggu.menang) return null;
  const emas = t.babak[3][0];
  return [emas, t.babak[2].find(id => id !== emas), t.perunggu.menang];
}
export {LAWAN};
