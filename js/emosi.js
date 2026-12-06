// Ekspresi tokoh: reaksi setelah poin (selebrasi, kecewa, minta maaf), gaya saat pertandingan usai, dan gerak iseng di antara poin.
// Dua bagian: (1) pilihEmosi memilih jenisnya dari aturan (bagaimana poin berakhir, reli, poin penentu, keberuntungan, watak tokoh) lalu diundi berbobot,
// jadi situasi yang sama tidak selalu memberi reaksi yang sama; (2) EMOSI menggambarkan tiap jenis sebagai kurva waktu untuk beberapa saluran gerak
// yang dipasang Gerak.pose di atas sikap dasarnya. Tanpa DOM atau three.js, supaya bisa dites.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const halus = t => t * t * (3 - 2 * t);
const naik = (t, a, b) => halus(clamp((t - a) / (b - a)));
// selubung: masuk dalam 'a' detik, bertahan, keluar dalam 'b' detik terakhir dari d
const sel = (t, d, a = .18, b = .32) => naik(t, 0, a) * (1 - naik(t, d - b, d));
const PI = Math.PI;

// Saluran (semua 0 = sikap dasar):
//   hip, lean, yaw, roll  badan: tinggi pinggul (x tinggi badan), condong ke depan, putar, miring (rad)
//   pitch, toleh          kepala: mendongak (+) / menunduk (-), menoleh (rad)
//   rahang, sipit         0..1: mulut terbuka, mata menyipit sampai terpejam
//   wB, B, bentuk, pr, siku   lengan bebas: bobot, sasaran [ke sisi tangan bebas, ke atas dari dada, ke depan] (x tinggi badan/1,72), bentuk jari,
//                         putaran telapak, arah siku [ke luar, ke atas, ke depan]
//   wBat, Bat             bat (hanya tokoh yang digerakkan komputer): bobot dan sasaran [ke sisi bat, tinggi mutlak (m), ke depan] dari tempat badan berdiri;
//                         [.42, y, .24] = badan tidak perlu bergeser
//   lompat                meter di atas lantai
//   pump, lesu            0..1: sikap dasar gembira (dada terbuka) / lesu (bahu turun, menunduk)
export const saluran = () => ({hip: 0, lean: 0, yaw: 0, roll: 0, pitch: 0, toleh: 0, rahang: 0, sipit: 0, wB: 0, B: [0, 0, 0], bentuk: 'santai', pr: null, siku: null,
  wBat: 0, Bat: [0, 0, 0], lompat: 0, pump: 0, lesu: 0});
export function kosongkan(o) {
  o.hip = o.lean = o.yaw = o.roll = o.pitch = o.toleh = o.rahang = o.sipit = o.wB = o.wBat = o.lompat = o.pump = o.lesu = 0;
  o.B[0] = o.B[1] = o.B[2] = o.Bat[0] = o.Bat[1] = o.Bat[2] = 0; o.bentuk = 'santai'; o.pr = null; o.siku = null;
  return o;
}
const B = (o, x, y, z) => { o.B[0] = x; o.B[1] = y; o.B[2] = z; };
const Bat = (o, x, y, z) => { o.Bat[0] = x; o.Bat[1] = y; o.Bat[2] = z; };
const SIKU_LUAR = [1, -.2, -.3], SIKU_BAWAH = [.3, -1, .2];

// d = lama (detik); f(t, o) mengisi saluran; fp = kepalan tangan bebas muncul di sudut pandang orang pertama; besar = sorak penonton ikut
export const EMOSI = {
  // ---------- menang poin ----------
  kepal: {d: 1.1, fp: 1, f(t, o) { // kepalan kecil di depan dada, dua hentakan
    const k = sel(t, 1.1, .12, .3), h = Math.max(0, Math.sin(t * 13)) * (1 - naik(t, .5, .8));
    o.wB = k; B(o, .2, -.12 + .07 * h, .26); o.bentuk = 'kepal'; o.pr = -.2; o.pump = .35 * k; o.hip = -.02 * k * h; o.rahang = .25 * k; o.sipit = .3 * k;
  }},
  tinju: {d: 1.5, fp: 1, besar: 1, f(t, o) { // kepalan ditarik dari bawah ke setinggi bahu, badan menegang, berteriak
    const k = sel(t, 1.5, .1, .4), a = naik(t, .05, .28), g = Math.sin(t * 16) * .02 * (1 - naik(t, .6, 1));
    o.wB = k; B(o, .21, -.3 + .34 * a + g, .2 + .06 * a); o.bentuk = 'kepal'; o.pr = -.5; o.siku = SIKU_BAWAH;
    o.pump = .8 * k; o.lean = -.06 * k * a; o.hip = (-.03 * (1 - a) + .01) * k; o.rahang = .75 * k * a; o.sipit = .6 * k; o.pitch = .1 * k;
  }},
  angkat: {d: 1.9, fp: 1, besar: 1, f(t, o) { // lengan lurus ke atas, kepalan di udara, kepala mendongak
    const k = sel(t, 1.9, .22, .45);
    o.wB = k; B(o, .22, .56, .1); o.bentuk = 'kepal'; o.pr = 0; o.siku = SIKU_LUAR; o.pump = .7 * k; o.pitch = .28 * k; o.lean = -.1 * k; o.hip = .03 * k; o.rahang = .45 * k; o.sipit = .4 * k;
  }},
  raung: {d: 1.7, fp: 1, besar: 1, f(t, o) { // dua tangan mengepal di samping pinggul, dada membusung, meraung ke atas
    const k = sel(t, 1.7, .14, .45), g = Math.sin(t * 22) * .012 * k;
    o.wB = k; B(o, .32, -.36 + g, .06); o.bentuk = 'kepal'; o.pr = .9; o.siku = SIKU_LUAR; o.wBat = k; Bat(o, .44, .93 + g, .14);
    o.pump = k; o.lean = -.2 * k; o.hip = -.035 * k; o.pitch = .42 * k; o.rahang = k; o.sipit = .9 * k;
  }},
  lompat: {d: 1.5, fp: 1, besar: 1, f(t, o) { // jongkok sedikit lalu melompat dengan kepalan ke atas
    const k = sel(t, 1.5, .1, .35), u = clamp((t - .22) / .5), di = u > 0 && u < 1;
    o.lompat = di ? .9 * u * (1 - u) : 0; o.hip = -.05 * (naik(t, 0, .2) * (1 - naik(t, .2, .3)) + naik(t, .72, .8) * (1 - naik(t, .8, 1.05)));
    o.wB = k; B(o, .24, -.1 + .64 * naik(t, .15, .4), .1 + .04 * naik(t, .15, .4)); o.bentuk = 'kepal'; o.siku = SIKU_LUAR; o.pump = .8 * k; o.pitch = .2 * k; o.rahang = .7 * k; o.sipit = .5 * k; o.lean = -.08 * k;
  }},
  angguk: {d: 1.2, f(t, o) { // tenang: anggukan kecil, kepalan sekilas di pinggang
    const k = sel(t, 1.2, .15, .3);
    o.pitch = -.16 * Math.max(0, Math.sin((t - .1) * 9)) * k; o.wB = .7 * k; B(o, .22, -.24, .2); o.bentuk = 'kepal'; o.pump = .15 * k;
  }},
  maaf: {d: 1.5, f(t, o) { // bola untung (net atau tepi meja): telapak terbuka diangkat, kepala menunduk sedikit
    const k = sel(t, 1.5, .2, .4);
    o.wB = k; B(o, .27, .3, .2); o.bentuk = 'datar'; o.pr = 1.5; o.siku = SIKU_BAWAH; o.pitch = -.12 * k; o.rahang = .1 * k;
  }},
  // ---------- kehilangan poin ----------
  lesu: {d: 1.4, f(t, o) { o.lesu = sel(t, 1.4, .25, .4); }}, // bahu turun, menunduk
  geleng: {d: 1.5, f(t, o) { // menggeleng
    const k = sel(t, 1.5, .15, .35);
    o.toleh = .34 * Math.sin(t * 8.5) * k; o.pitch = -.12 * k; o.lesu = .45 * k; o.sipit = .3 * k;
  }},
  tengadah: {d: 1.9, f(t, o) { // mendongak ke langit-langit dengan mata terpejam, lengan menggantung
    const k = sel(t, 1.9, .3, .5);
    o.pitch = .55 * k; o.lean = -.12 * k; o.sipit = k; o.rahang = .3 * k; o.wB = k; B(o, .2, -.52, -.02); o.siku = SIKU_BAWAH; o.wBat = .8 * k; Bat(o, .38, .8, .16);
  }},
  kesal: {d: 1.2, f(t, o) { // kepalan dihentakkan ke bawah
    const k = sel(t, 1.2, .1, .35), a = naik(t, .12, .3);
    o.wB = k; B(o, .2, .0 - .42 * a, .22 - .1 * a); o.bentuk = 'kepal'; o.pr = .6; o.lean = .14 * k * a; o.hip = -.03 * k * a; o.rahang = .45 * k; o.sipit = .7 * k; o.pitch = -.15 * k * a; o.lesu = .3 * k;
  }},
  pegangKepala: {d: 2.1, f(t, o) { // tangan ke atas kepala, menunduk
    const k = sel(t, 2.1, .3, .5);
    o.wB = k; B(o, .03, .34, .1); o.bentuk = 'datar'; o.pr = -1.1; o.siku = [1, .3, .3]; o.pitch = -.26 * k; o.lean = .08 * k; o.sipit = .8 * k; o.rahang = .2 * k; o.lesu = .3 * k;
  }},
  pinggang: {d: 2, f(t, o) { // tangan di pinggang, memandang ke samping
    const k = sel(t, 2, .3, .45);
    o.wB = k; B(o, .17, -.31, -.03); o.bentuk = 'santai'; o.pr = 1.2; o.siku = [1, .1, -.7]; o.toleh = -.5 * k; o.pitch = -.08 * k; o.lesu = .25 * k;
  }},
  salut: {d: 1.4, f(t, o) { // mengakui pukulan lawan: mengangguk sambil mengangkat tangan terbuka
    const k = sel(t, 1.4, .2, .4);
    o.wB = k; B(o, .26, .02, .26); o.bentuk = 'datar'; o.pr = 1.3; o.siku = SIKU_BAWAH; o.pitch = -.2 * Math.max(0, Math.sin((t - .2) * 7)) * k;
  }},
  // ---------- pertandingan usai ----------
  juara: {d: 2.6, fp: 1, besar: 1, f(t, o) { // dua lengan terangkat membentuk V, bat diacungkan, melonjak kecil
    const k = sel(t, 2.6, .25, .5), l = Math.max(0, Math.sin((t - .3) * 6.5)) * (1 - naik(t, 1.5, 2));
    o.wB = k; B(o, .3, .54, .08); o.bentuk = 'kepal'; o.siku = SIKU_LUAR; o.wBat = k; Bat(o, .46, 2.0, .2);
    o.lompat = .07 * l * k; o.pump = k; o.lean = -.14 * k; o.pitch = .3 * k; o.rahang = .8 * k; o.sipit = .6 * k;
  }},
  tunduk: {d: 2.8, f(t, o) { // kalah: badan membungkuk, kepala jatuh, lengan lunglai
    const k = sel(t, 2.8, .4, .6);
    o.lesu = k; o.lean = .24 * k; o.hip = -.04 * k; o.pitch = -.4 * k; o.sipit = .8 * k; o.wB = k; B(o, .18, -.56, .08); o.siku = SIKU_BAWAH; o.wBat = k; Bat(o, .38, .72, .18);
  }},
  // ---------- upacara podium (diulang terus selama upacara; tangan pemukul diatur scene.js) ----------
  piala: {d: 3.2, upacara: 1, ulang: 1, f(t, o) { // juara: tangan pemukul mengangkat piala, kepalan tangan bebas di udara, bersorak, melonjak kecil. Berkala, tanpa selubung
    const w = 2 * PI / 3.2, l = Math.max(0, Math.sin(4 * w * t));
    o.wB = 1; B(o, .24, .52 + .04 * Math.sin(2 * w * t), .1); o.bentuk = 'kepal'; o.pr = 0; o.siku = SIKU_LUAR;
    o.pump = 1; o.pitch = .2 + .06 * Math.sin(w * t); o.lean = -.1; o.rahang = .45 + .3 * Math.max(0, Math.sin(3 * w * t)); o.sipit = .45; o.lompat = .035 * l * l; o.toleh = .25 * Math.sin(w * t);
  }},
  lambai: {d: 2.6, upacara: 1, f(t, o) { // perak dan perunggu: melambai ke penonton dengan telapak terbuka, tersenyum
    const k = sel(t, 2.6, .35, .5), g = Math.sin(t * 9.5);
    o.wB = k; B(o, .34 + .07 * g, .46, .12); o.bentuk = 'datar'; o.pr = 1.45; o.siku = [1, -.6, .2];
    o.pump = .55 * k; o.pitch = .06 * k; o.rahang = .18 * k; o.sipit = .25 * k; o.toleh = .3 * Math.sin(t * 1.2) * k; o.roll = .03 * g * k;
  }},
  tepuk: {d: 2.2, upacara: 1, f(t, o) { // tangan bebas di dada (terima kasih), mengangguk ke penonton
    const k = sel(t, 2.2, .35, .45);
    o.wB = k; B(o, .02, .02, .17); o.bentuk = 'datar'; o.pr = -1.2; o.siku = SIKU_BAWAH; o.pitch = -.18 * Math.max(0, Math.sin((t - .4) * 3)) * k; o.pump = .4 * k; o.rahang = .1 * k;
  }},
  // ---------- iseng di antara poin ----------
  jinjit: {d: 1.3, iseng: 1, f(t, o) { const k = sel(t, 1.3, .15, .25); o.lompat = .035 * Math.max(0, Math.sin(t * 15)) * k; o.hip = -.012 * k; }}, // melonjak kecil di ujung kaki
  goyang: {d: 2.2, iseng: 1, f(t, o) { const k = sel(t, 2.2, .3, .4), g = Math.sin(t * 4.2) * k; o.roll = .07 * g; o.yaw = .08 * g; o.hip = -.015 * k; }}, // berat badan pindah kiri-kanan
  lap: {d: 1.6, iseng: 1, f(t, o) { // mengelap telapak di celana
    const k = sel(t, 1.6, .25, .35);
    o.wB = k; B(o, .2 + .0, -.47 + .05 * Math.sin(t * 9), .05); o.bentuk = 'datar'; o.pr = 1.4; o.siku = [1, 0, -.5]; o.pitch = -.1 * k; o.toleh = -.2 * k;
  }},
  leher: {d: 2, iseng: 1, f(t, o) { const k = sel(t, 2, .3, .4); o.toleh = .5 * Math.sin(t * PI) * k; o.pitch = .12 * Math.sin(t * 2 * PI) * k; o.sipit = .5 * k; }}, // meregangkan leher
  tiup: {d: 1.6, iseng: 1, f(t, o) { // meniup telapak tangan
    const k = sel(t, 1.6, .25, .35);
    o.wB = k; B(o, .02, .15, .27); o.bentuk = 'santai'; o.pr = -.9; o.siku = SIKU_BAWAH; o.pitch = -.14 * k; o.rahang = .18 * k * naik(t, .4, .6);
  }},
  napas: {d: 1.8, iseng: 1, f(t, o) { const k = sel(t, 1.8, .5, .6); o.hip = .012 * k; o.lean = -.06 * k; o.pitch = .1 * k; o.rahang = .15 * k * naik(t, .8, 1.1); }} // tarik napas panjang
};
export const ISENG = Object.keys(EMOSI).filter(n => EMOSI[n].iseng);

function undi(bobot, rng) {
  let jml = 0; for (const [, w] of bobot) jml += Math.max(0, w);
  let r = rng() * jml;
  for (const [n, w] of bobot) { r -= Math.max(0, w); if (r < 0) return n; }
  return bobot[bobot.length - 1][0];
}
// Reaksi setelah satu poin (atau saat pertandingan usai). c:
//   menang   sisi ini yang mendapat poin              why      alasan poin dari fisika: 'miss' = lawannya tidak bisa mengembalikan, selain itu salah sendiri
//   rally    panjang reli                              smash    pukulan terakhirnya smash
//   untung   bola menyerempet net atau kena tepi meja  penentu  poin penentu (salah satu tinggal satu poin, atau baru saja)
//   runtun   poin berturut-turut sisi ini (menang) atau lawannya (kalah)      akhir    pertandingan usai
//   sifat    {heboh, sabar} 0..1 (lihat LAWAN di cpu.js)
// Hasil: nama emosi, atau '' = tanpa reaksi khusus.
export function pilihEmosi(c, rng = Math.random) {
  const h = c.sifat ? c.sifat.heboh : .6, sb = c.sifat ? c.sifat.sabar : .5, hebat = c.smash || c.rally >= 8, seru = hebat || c.penentu || c.runtun >= 3;
  if (c.akhir) return c.menang ? undi([['juara', 1 + 2 * h], ['lompat', 2 * h], ['angkat', 1.5 - h], ['tinju', .6]], rng)
    : undi([['tunduk', 2], ['pegangKepala', 1.5 - sb], ['tengadah', 1], ['geleng', .5 + sb]], rng);
  if (c.menang) {
    if (c.why === 'miss') { // poin dari pukulan sendiri
      if (c.untung) return undi([['maaf', 4], ['angguk', 1], ['kepal', h]], rng);
      if (seru) return undi([['tinju', 3], ['raung', 2.5 * h], ['angkat', 1.5 + h], ['lompat', h > .7 ? 1.2 : 0], ['kepal', 1.5 - h], ['angguk', c.penentu ? 0 : 1 - h]], rng);
      return undi([['kepal', 2 + h], ['angguk', 2.2 - 1.6 * h], ['tinju', .8 * h], ['', 1]], rng);
    }
    // lawan salah sendiri: lebih kalem, kecuali di poin penting
    if (c.penentu) return undi([['kepal', 2], ['tinju', 1 + h], ['angguk', 1.5 - h]], rng);
    return undi([['angguk', 2], ['kepal', .6 + h], ['', 2.4 - h]], rng);
  }
  if (c.why === 'miss') { // dikalahkan pukulan lawan
    if (c.untung) return undi([['tengadah', 2], ['geleng', 1.5], ['kesal', 1.2 - sb], ['lesu', 1]], rng);
    if (hebat) return undi([['salut', 2.5 * sb], ['lesu', 1.5], ['pinggang', 1], ['geleng', 1], ['tengadah', c.penentu ? 1.5 : .4]], rng);
    return undi([['lesu', 2], ['', 2], ['pinggang', .7], ['geleng', .8], ['kesal', c.runtun >= 3 ? 1.5 - sb : 0]], rng);
  }
  // salah sendiri (bola keluar, menyangkut net, servis gagal)
  const servis = c.why === 'serve' || c.why === 'toss' || c.why === 'lowtoss';
  return undi([['geleng', servis ? 3 : 2], ['kesal', (servis ? .6 : 2.2) * (1.2 - sb)], ['tengadah', 1.2], ['pegangKepala', c.penentu || c.rally >= 8 ? 2 : .4],
    ['lesu', 1 + sb], ['pinggang', .6], ['', servis ? 0 : .8 * sb]], rng);
}
export const pilihIseng = (rng = Math.random) => ISENG[Math.floor(rng() * ISENG.length) % ISENG.length];
// Isi saluran o untuk emosi 'jenis' pada detik t, dikali bobot w. Hasil: false bila emosinya sudah selesai (saluran dikosongkan).
export function nilaiEmosi(jenis, t, o, w = 1) {
  kosongkan(o);
  const E = EMOSI[jenis]; if (!E || t >= E.d) return false;
  E.f(t, o);
  if (w < 1) for (const k of ANGKA) o[k] *= w;
  return true;
}
const ANGKA = ['hip', 'lean', 'yaw', 'roll', 'pitch', 'toleh', 'rahang', 'sipit', 'wB', 'wBat', 'lompat', 'pump', 'lesu'];
