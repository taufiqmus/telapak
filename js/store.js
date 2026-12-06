// Kemajuan pemain di perangkat ini (localStorage): statistik, pencapaian, karier (kj, lihat karier.js), tutorial, catatan near-miss.
const KEY = 'telapak-v1', LOGKEY = 'telapak-log';

// Pencapaian: nama dan keterangannya ada di i18n.js (ach.<id>.n, ach.<id>.k)
export const ACH = [
  {id: 'pukul1', ok: s => s.pukulan >= 1},
  {id: 'tutorial', ok: s => s.tutorial},
  {id: 'reli10', ok: s => s.reli >= 10},
  {id: 'reli25', ok: s => s.reli >= 25},
  {id: 'smash1', ok: s => s.smash >= 1},
  {id: 'smash25', ok: s => s.smash >= 25},
  {id: 'topspin', ok: s => s.topspin >= 20},
  {id: 'menang1', ok: s => s.menang >= 1},
  {id: 'bersih', ok: s => s.bersih >= 1},
  {id: 'latihan100', ok: s => s.latihan >= 100},
  {id: 'medali1', ok: s => s.emas + s.perak + s.perunggu >= 1},
  {id: 'karier', ok: s => s.juara},
  {id: 'kota', ok: s => s.juaraKota},
  {id: 'nasional', ok: s => s.juaraNas},
  {id: 'asia', ok: s => s.juaraAsia},
  {id: 'dunia', ok: s => s.juaraDunia},
  {id: 'master', ok: s => s.juaraMaster},
  {id: 'piala5', ok: s => s.piala >= 5},
  {id: 'liga', ok: s => s.liga >= 1},
  {id: 'ligaTop', ok: s => s.ligaTop},
  {id: 'tantang10', ok: s => s.tantang >= 10},
  {id: 'legenda', ok: s => s.tantang >= 21},
  {id: 'duel', ok: s => s.duel >= 1},
  {id: 'berdua', ok: s => s.berdua >= 1}
];

const fresh = () => ({
  stats: {main: 0, menang: 0, pukulan: 0, smash: 0, topspin: 0, reli: 0, detik: 0, latihan: 0, bersih: 0, duel: 0, berdua: 0, tutorial: false, juara: false, juaraKota: false, juaraNas: false,
    juaraAsia: false, juaraDunia: false, juaraMaster: false, piala: 0, emas: 0, perak: 0, perunggu: 0, liga: 0, ligaTop: false, tantang: 0},
  ach: {}, karier: 0
});

export function load(ls = globalThis.localStorage) {
  try { const d = JSON.parse(ls.getItem(KEY)); if (d && d.stats) return {...fresh(), ...d, stats: {...fresh().stats, ...d.stats}}; } catch { /* data rusak: mulai baru */ }
  return fresh();
}
export function save(d, ls = globalThis.localStorage) { try { ls.setItem(KEY, JSON.stringify(d)); } catch { /* penyimpanan penuh atau diblokir: tetap bisa main */ } }

// Tambah ke statistik (angka dijumlah, 'reli' dan 'tantang' diambil maksimum, boolean di-OR), lalu kembalikan pencapaian yang baru terbuka.
export function add(d, delta) {
  for (const [k, v] of Object.entries(delta)) d.stats[k] = k === 'reli' || k === 'tantang' ? Math.max(d.stats[k], v) : typeof v === 'boolean' ? d.stats[k] || v : d.stats[k] + v;
  const baru = ACH.filter(a => !d.ach[a.id] && a.ok(d.stats));
  for (const a of baru) d.ach[a.id] = Date.now();
  return baru;
}

// Catatan jarak bola-bat untuk menyetel HIT dan jendela waktu dari permainan sungguhan. Ekspor: musvamosLog() di konsol.
export function logShot(e, ls = globalThis.localStorage) {
  try {
    const L = JSON.parse(ls.getItem(LOGKEY) || '[]'); L.push({...e, t: Date.now()});
    ls.setItem(LOGKEY, JSON.stringify(L.slice(-500)));
  } catch { /* abaikan */ }
}
export const readLog = (ls = globalThis.localStorage) => JSON.parse(ls.getItem(LOGKEY) || '[]');
