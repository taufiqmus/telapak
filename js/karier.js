// Karier: tiga kejuaraan sistem gugur berisi 8 peserta (kamu + 7 lawan). Menang tiga kali = piala dan kejuaraan berikutnya terbuka; kalah = gugur, lalu boleh
// ikut lagi dengan undian baru. Pertandingan antarlawan disimulasikan dari peringkat 'kuat' mereka plus keberuntungan, jadi bagan tiap kali berbeda.
// Semua fungsi di sini murni (tanpa DOM), supaya bisa dites.
import {LAWAN, lawan} from './cpu.js';

export const KAMU = 'kamu';
export const BABAK = ['Perempat final', 'Semifinal', 'Final'], BABAK_PENDEK = ['8 besar', 'Semifinal', 'Final'];
// peserta: id lawan, urut dari yang terlemah; final dimainkan sampai 'gim' kemenangan
export const KEJUARAAN = [
  {id: 'kampung', pendek: 'Kampung', nama: 'Piala Kampung', ket: 'Turnamen tujuh belasan di balai warga.', peserta: ['rina', 'pakrt', 'tono', 'bayu', 'dimas', 'wulan', 'juara'], gim: 2},
  {id: 'kota', pendek: 'Kota', nama: 'Kejuaraan Kota', ket: 'Pemain terbaik sekota berkumpul di GOR.', peserta: ['bayu', 'dimas', 'wulan', 'juara', 'sari', 'agus', 'yoga'], gim: 2},
  {id: 'nasional', pendek: 'Nasional', nama: 'Kejuaraan Nasional', ket: 'Panggung terbesar. Tidak ada lawan mudah.', peserta: ['wulan', 'juara', 'sari', 'agus', 'yoga', 'mega', 'bima'], gim: 2}
];

export const karierBaru = () => ({buka: 0, piala: [0, 0, 0], t: [null, null, null], kenal: {}});
// Data lama (tangga lima lawan): yang sudah mengalahkan semuanya dianggap juara Piala Kampung.
export function muatKarier(d) {
  const k = {...karierBaru(), ...(d.kj || {})};
  if (!d.kj && (d.karier >= 5 || d.stats && d.stats.juara)) { k.buka = 1; k.piala = [1, 0, 0]; }
  k.piala = KEJUARAAN.map((_, i) => k.piala[i] | 0); k.t = KEJUARAAN.map((_, i) => sah(k.t[i], i) ? k.t[i] : null);
  k.buka = Math.max(0, Math.min(KEJUARAAN.length - 1, k.buka | 0));
  return k;
}
const sah = (t, k) => !!t && Array.isArray(t.babak) && t.babak.length >= 1 && t.babak[0].length === 8 && t.babak[0].every(id => id === KAMU || KEJUARAAN[k].peserta.includes(id));

const acak = (a, rng) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Undian: kamu di paruh atas bersama tiga peserta terlemah; empat terkuat di paruh bawah. Jadi lawan makin berat tiap babak dan unggulan baru ditemui di final.
export function undi(k, rng = Math.random) {
  const p = KEJUARAAN[k].peserta;
  return {babak: [[KAMU, ...acak(p.slice(0, 3), rng), ...acak(p.slice(3), rng)]], skor: [], gugur: false, juara: false};
}
// babak yang sedang berjalan (0..2), dan lawanmu di babak itu
export const babakKini = t => t.babak.length - 1;
export function lawanKini(t) {
  if (t.gugur || t.juara) return null;
  const b = t.babak[babakKini(t)], i = b.indexOf(KAMU);
  return lawan(b[i ^ 1]);
}
const kuat = id => id === KAMU ? 0 : lawan(id).kuat;
// Simulasi lawan vs lawan: peluang logistik dari selisih peringkat; skor ke 'sampai' poin, deuce dimainkan sampai selisih dua.
export function simulasi(a, b, sampai, rng = Math.random) {
  const pa = 1 / (1 + Math.exp(-.75 * (kuat(a) - kuat(b)))), aMenang = rng() < pa, dekat = 1 - Math.abs(2 * pa - 1);
  let kalah = Math.round((sampai - 1) * Math.min(1, (.25 + .6 * dekat) * (.55 + .9 * rng()))), menang = sampai;
  if (kalah >= sampai - 1) { kalah = sampai - 1 + Math.floor(rng() * 3); menang = kalah + 2; }
  return {menang: aMenang ? a : b, skor: aMenang ? [menang, kalah] : [kalah, menang]};
}
// Catat hasil pertandinganmu di babak ini (skor: [kamu, lawan]; final: jumlah gim), simulasikan pertandingan lain, lalu maju, gugur, atau juara.
export function catat(t, menang, skor, sampai, rng = Math.random) {
  const r = babakKini(t), b = t.babak[r], lanjut = [], sk = [];
  for (let i = 0; i < b.length; i += 2) {
    const [x, y] = [b[i], b[i + 1]];
    if (x === KAMU || y === KAMU) { const aku = x === KAMU; lanjut.push(menang ? KAMU : aku ? y : x); sk.push(aku ? skor : [skor[1], skor[0]]); }
    else { const h = simulasi(x, y, sampai, rng); lanjut.push(h.menang); sk.push(h.skor); }
  }
  t.skor[r] = sk;
  if (!menang) { // gugur: sisa bagan tetap dimainkan supaya juaranya ketahuan
    t.gugur = true; t.babak.push(lanjut);
    while (t.babak[t.babak.length - 1].length > 1) {
      const c = t.babak[t.babak.length - 1], n = [], s = [];
      for (let i = 0; i < c.length; i += 2) { const h = simulasi(c[i], c[i + 1], sampai, rng); n.push(h.menang); s.push(h.skor); }
      t.skor.push(s); t.babak.push(n);
    }
  } else { t.babak.push(lanjut); if (lanjut.length === 1) t.juara = true; }
  return t;
}
export const namaPeserta = (id, kamu = 'Kamu') => id === KAMU ? kamu : lawan(id).nama;
export {LAWAN};
