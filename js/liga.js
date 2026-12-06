// Liga dan Tantangan beruntun. Murni (tanpa DOM), supaya bisa dites. Nama divisi dan teksnya ada di i18n.js.
//
// Liga: enam pemain (kamu + 5 lawan dari divisi itu) bertanding setengah kompetisi, lima pekan. Tiap pekan kamu main satu pertandingan;
// dua pertandingan lainnya disimulasikan. Klasemen: kemenangan, lalu selisih poin, lalu poin yang dicetak. Tiga teratas naik podium;
// dua teratas promosi (divisi berikutnya terbuka). Juara divisi tertinggi = juara liga.
// Tantangan beruntun: semua lawan dari yang termudah, satu per satu, pertandingan pendek sampai 5 poin. Sekali kalah, tantangan berakhir.
import {LAWAN, lawan} from './cpu.js';
import {KAMU, simulasi} from './karier.js';

export const DIVISI = [
  {id: 'd3', calon: ['rina', 'pakrt', 'tono', 'bayu', 'dimas', 'wulan', 'juara'], tema: {a: '#334155', b: '#0f172a', aksen: '#38bdf8'}},
  {id: 'd2', calon: ['wulan', 'juara', 'sari', 'agus', 'yoga', 'mega', 'bima'], tema: {a: '#155e75', b: '#083344', aksen: '#a3e635'}},
  {id: 'd1', calon: ['mega', 'bima', 'arjun', 'kenji', 'ana', 'kofi', 'jiho'], tema: {a: '#831843', b: '#500724', aksen: '#fde68a'}}
];
export const N_LIGA = 6;

export const ligaBaru = () => ({buka: 0, gelar: DIVISI.map(() => 0), m: null});
export function muatLiga(d) {
  const L = {...ligaBaru(), ...(d && d.liga || {})};
  L.gelar = DIVISI.map((_, i) => (L.gelar || [])[i] | 0);
  L.buka = Math.max(0, Math.min(DIVISI.length - 1, L.buka | 0));
  if (L.m && !(Array.isArray(L.m.peserta) && L.m.peserta.length === N_LIGA && Array.isArray(L.m.jadwal) && L.m.jadwal.length === N_LIGA - 1 && DIVISI[L.m.div])) L.m = null;
  return L;
}

const acak = (a, rng) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Jadwal setengah kompetisi (metode lingkaran): n-1 pekan, tiap pemain main sekali tiap pekan
export function jadwal(ids) {
  const n = ids.length, a = ids.slice(), R = [];
  for (let r = 0; r < n - 1; r++) {
    const p = []; for (let i = 0; i < n / 2; i++) p.push(r % 2 && i === 0 ? [a[n - 1 - i], a[i]] : [a[i], a[n - 1 - i]]);
    R.push(p); a.splice(1, 0, a.pop());
  }
  return R;
}
export function musimBaru(div, rng = Math.random) {
  const lawan5 = acak(DIVISI[div].calon, rng).slice(0, N_LIGA - 1), peserta = [KAMU, ...lawan5];
  return {div, peserta, jadwal: acak(jadwal(acak(peserta, rng)), rng), hasil: [], pekan: 0, selesai: false};
}
const pasanganKu = m => m.jadwal[m.pekan] && m.jadwal[m.pekan].find(p => p.includes(KAMU));
export function lawanLiga(m) { if (!m || m.selesai) return null; const p = pasanganKu(m); return p ? lawan(p[0] === KAMU ? p[1] : p[0]) : null; }
// Catat pertandinganmu di pekan ini (skor [kamu, lawan]), simulasikan yang lain, lalu maju ke pekan berikutnya
export function catatLiga(m, menang, skor, sampai, rng = Math.random) {
  const h = m.jadwal[m.pekan].map(([a, b]) => {
    if (a === KAMU) return skor.slice(); // skor dari pertandinganmu: menang selalu berarti skor[0] > skor[1]
    if (b === KAMU) return [skor[1], skor[0]];
    return simulasi(a, b, sampai, rng).skor;
  });
  m.hasil[m.pekan] = h; m.pekan++;
  if (m.pekan >= m.jadwal.length) m.selesai = true;
  return m;
}
// Klasemen: [{id, main, menang, kalah, cetak, kemasukan, selisih}] urut dari yang teratas
export function klasemen(m) {
  const T = Object.fromEntries(m.peserta.map(id => [id, {id, main: 0, menang: 0, kalah: 0, cetak: 0, kemasukan: 0}]));
  m.hasil.forEach((pekan, r) => pekan && pekan.forEach(([x, y], i) => {
    const [a, b] = m.jadwal[r][i], A = T[a], B = T[b];
    A.main++; B.main++; A.cetak += x; A.kemasukan += y; B.cetak += y; B.kemasukan += x;
    if (x > y) { A.menang++; B.kalah++; } else { B.menang++; A.kalah++; }
  }));
  const rows = Object.values(T); for (const r of rows) r.selisih = r.cetak - r.kemasukan;
  return rows.sort((p, q) => q.menang - p.menang || q.selisih - p.selisih || q.cetak - p.cetak || (p.id === KAMU ? -1 : q.id === KAMU ? 1 : 0));
}
export const peringkatKu = m => klasemen(m).findIndex(r => r.id === KAMU) + 1;

// ---------- tantangan beruntun ----------
export const URUT_TANTANGAN = LAWAN.map(o => o.id);
export const POIN_TANTANGAN = 5;
export const BATAS_MEDALI = {b: 5, s: 10, g: 15}; // kemenangan beruntun untuk perunggu, perak, emas; semua lawan = legenda
export const medaliTantangan = n => n >= URUT_TANTANGAN.length ? 'l' : n >= BATAS_MEDALI.g ? 'g' : n >= BATAS_MEDALI.s ? 's' : n >= BATAS_MEDALI.b ? 'b' : null;
export const tantanganBaru = () => ({terbaik: 0, jalan: null}); // jalan: {n: kemenangan beruntun} selama tantangan berlangsung
export function muatTantangan(d) {
  const T = {...tantanganBaru(), ...(d && d.tantang || {})};
  T.terbaik = Math.max(0, T.terbaik | 0);
  if (T.jalan && !(T.jalan.n >= 0 && T.jalan.n < URUT_TANTANGAN.length)) T.jalan = null;
  return T;
}
export const lawanTantangan = T => T.jalan ? lawan(URUT_TANTANGAN[T.jalan.n]) : lawan(URUT_TANTANGAN[0]);
// hasil satu pertandingan: menang = maju; kalah atau semua lawan dikalahkan = selesai. Hasil: {selesai, n, rekor}
export function catatTantangan(T, menang) {
  if (!T.jalan) T.jalan = {n: 0};
  if (menang) T.jalan.n++;
  const n = T.jalan.n, tamat = !menang || n >= URUT_TANTANGAN.length;
  if (n > T.terbaik) { T.terbaik = n; T.jalan.rekor = true; } // rekor: tetap tercatat sampai tantangan ini berakhir (juga saat akhirnya kalah)
  const rekor = !!T.jalan.rekor;
  if (tamat) T.jalan = null;
  return {selesai: tamat, n, rekor};
}
