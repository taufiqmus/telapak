// Lawan komputer yang bermain seperti manusia: bereaksi terlambat, menebak arah bola dengan galat,
// bergerak dengan percepatan terbatas, kembali ke posisi siap, salah membaca spin, dan goyah saat tertekan.
// Kontak bat-bola, kesalahan, dan aturan tetap lewat fisika yang sama dengan pemain.
//
// Profil:
//   mv: kecepatan gerak maksimum (m/s)        acc: percepatan (m/s²)        react: waktu reaksi (s)
//   noise: galat tebakan titik temu (m)      read: kemampuan membaca spin 0..1
//   bh: pengali galat dan reaksi di backhand risk: seberapa dekat ke garis meja ia membidik (0..1)
//   power: rentang kecepatan ayun (m/s)      spin: kecenderungan memberi spin     smash: peluang smash bola tinggi
//   lob, drop: peluang pukulan sengaja        press: kepekaan terhadap tekanan (reli panjang, poin penentu)
//   arah: kecenderungan spin khas (-1 backspin .. 1 topspin; tanpa ini: acak dan melawan spin yang dibaca)
import {clamp, fly, backhand, TY, NET_TOP, EYE_Y, EYE_Z} from './physics.js';

// Lawan karier, urut dari yang paling mudah. tokoh = badan di assets/tokoh yang dipakai (bawaan: id), seragam = warna kaus, celana, dan pengali warna kulit/rambut;
// kuat = peringkat untuk mensimulasikan pertandingan antarlawan (bagan, liga); arah = kecenderungan spin (-1 selalu backspin .. 1 selalu topspin);
// sifat = watak untuk ekspresi: heboh (seberapa besar selebrasinya), sabar (seberapa tenang saat kehilangan poin); negara = kode tiga huruf.
// Nama tampilan, gaya, dan kelemahan ada di i18n.js (teks per bahasa); 'nama' di sini nama bawaan.
export const LAWAN = [
  {id: 'rina', nama: 'Rina', negara: 'IDN', kuat: 1, sifat: {heboh: .3, sabar: .9},
    mv: 3, acc: 11, react: .2, noise: .042, read: .85, bh: 1.1, risk: .4, power: [.8, 1.6], spin: .2, smash: 0, lob: .2, drop: 0, press: .5},
  {id: 'pakrt', nama: 'The Chairman', negara: 'IDN', tokoh: 'juara', seragam: {kaus: 0x7c4a1e, celana: 0x1c1917, rambut: 0xb9b9b9}, kuat: 2, sifat: {heboh: .5, sabar: .8},
    mv: 2.8, acc: 10.5, react: .19, noise: .04, read: .6, bh: 1.3, risk: .4, power: [.9, 1.9], spin: .25, smash: 0, lob: .5, drop: 0, press: .7},
  {id: 'tono', nama: 'Tono', negara: 'IDN', tokoh: 'tamu', seragam: {kaus: 0x0d9488, celana: 0x111827}, kuat: 3, sifat: {heboh: 1, sabar: .2},
    mv: 2.1, acc: 7.5, react: .24, noise: .088, read: .2, bh: 1.5, risk: 1, power: [1.5, 3.1], spin: .3, smash: .5, lob: 0, drop: 0, press: 1.2},
  {id: 'bayu', nama: 'Bayu', negara: 'IDN', kuat: 4, sifat: {heboh: .5, sabar: .5},
    mv: 3, acc: 11.5, react: .17, noise: .05, read: .7, bh: 1.9, risk: .5, power: [.9, 2], spin: .95, smash: .1, lob: 0, drop: .1, press: 1},
  {id: 'dimas', nama: 'Dimas', negara: 'IDN', kuat: 4.5, sifat: {heboh: .8, sabar: .5},
    mv: 3, acc: 11, react: .17, noise: .042, read: .35, bh: 1.1, risk: .4, power: [1, 2.6], spin: .5, smash: .3, lob: .05, drop: .05, press: 1},
  {id: 'wulan', nama: 'Wulan', negara: 'IDN', tokoh: 'rina', seragam: {kaus: 0x7c3aed, celana: 0x0f172a, rambut: 0xc9a27a}, kuat: 5.5, sifat: {heboh: .3, sabar: .7},
    mv: 3.1, acc: 11.5, react: .17, noise: .04, read: .8, bh: 1.15, risk: .45, power: [.9, 1.9], spin: .9, arah: -.9, smash: .1, lob: .05, drop: .15, press: .8},
  {id: 'juara', nama: 'Old Champ', negara: 'IDN', kuat: 6.5, sifat: {heboh: .6, sabar: .6},
    mv: 3.2, acc: 12, react: .16, noise: .038, read: .85, bh: 1.15, risk: .5, power: [1.2, 2.8], spin: .7, smash: .4, lob: .05, drop: .1, press: 1.4},
  {id: 'sari', nama: 'Sari', negara: 'IDN', kuat: 7.5, sifat: {heboh: .9, sabar: .3},
    mv: 2, acc: 7.5, react: .22, noise: .048, read: .6, bh: 1.2, risk: 1, power: [1.4, 3.4], spin: .4, smash: .6, lob: 0, drop: 0, press: 1.3},
  {id: 'agus', nama: 'Agus', negara: 'IDN', tokoh: 'cepat', seragam: {kaus: 0x2563eb, celana: 0xf1f5f9}, kuat: 8, sifat: {heboh: .4, sabar: .6},
    mv: 3.3, acc: 12.5, react: .15, noise: .035, read: .8, bh: 1.2, risk: .7, power: [1.1, 2.6], spin: .6, smash: .45, lob: .05, drop: .5, press: 1},
  {id: 'yoga', nama: 'Yoga', negara: 'IDN', tokoh: 'bayu', seragam: {kaus: 0x111827, celana: 0xb91c1c, kulit: 0xe9d3c2}, kuat: 9, sifat: {heboh: .7, sabar: .5},
    mv: 3.2, acc: 12, react: .16, noise: .045, read: .8, bh: 1.35, risk: .6, power: [1.3, 2.8], spin: .75, arah: .7, smash: .4, lob: 0, drop: .05, press: 1.1},
  {id: 'mega', nama: 'Mega', negara: 'IDN', tokoh: 'sari', seragam: {kaus: 0xf8fafc, celana: 0xb91c1c, rambut: 0x8a8a8a}, kuat: 10, sifat: {heboh: .8, sabar: .3},
    mv: 3.5, acc: 13.5, react: .11, noise: .033, read: .8, bh: 1.05, risk: .55, power: [1.2, 2.9], spin: .5, smash: .45, lob: 0, drop: .1, press: 1.7},
  {id: 'bima', nama: 'Bima', negara: 'IDN', tokoh: 'dimas', seragam: {kaus: 0x0a0a0a, celana: 0x0a0a0a, kulit: 0xdcc3ae}, kuat: 11.5, sifat: {heboh: .5, sabar: .8},
    mv: 3.5, acc: 13, react: .14, noise: .034, read: .9, bh: 1.1, risk: .6, power: [1.3, 3.1], spin: .8, smash: .6, lob: .05, drop: .1, press: .9},
  // ---------- panggung internasional ----------
  {id: 'arjun', nama: 'Arjun', negara: 'IND', tokoh: 'mesin', seragam: {kaus: 0xf97316, celana: 0x1e3a8a, kulit: 0xc99a74}, kuat: 12, sifat: {heboh: .4, sabar: .9},
    mv: 3.4, acc: 13, react: .12, noise: .03, read: .92, bh: 1.05, risk: .55, power: [1.4, 3.1], spin: 1, arah: -1, smash: .35, lob: .15, drop: .2, press: .8},
  {id: 'kenji', nama: 'Kenji', negara: 'JPN', tokoh: 'cepat', seragam: {kaus: 0xf8fafc, celana: 0x1e3a8a}, kuat: 12.5, sifat: {heboh: .5, sabar: .7},
    mv: 3.6, acc: 14, react: .115, noise: .033, read: .9, bh: 1, risk: .65, power: [1.4, 3.1], spin: .45, smash: .5, lob: 0, drop: .05, press: 1.1},
  {id: 'ana', nama: 'Ana', negara: 'BRA', tokoh: 'rina', seragam: {kaus: 0xfacc15, celana: 0x15803d, kulit: 0xd8ab85, rambut: 0x9a6a46}, kuat: 13, sifat: {heboh: 1, sabar: .4},
    mv: 3.5, acc: 13.5, react: .12, noise: .03, read: .85, bh: 1.1, risk: .8, power: [1.1, 3], spin: .7, smash: .45, lob: .05, drop: .45, press: 1.2},
  {id: 'kofi', nama: 'Kofi', negara: 'GHA', tokoh: 'bayu', seragam: {kaus: 0x16a34a, celana: 0x111827}, kuat: 13.5, sifat: {heboh: .9, sabar: .3},
    mv: 3.3, acc: 12.5, react: .12, noise: .034, read: .8, bh: 1.15, risk: .95, power: [1.5, 3.3], spin: .5, smash: .6, lob: 0, drop: 0, press: 1.3},
  {id: 'jiho', nama: 'Ji-ho', negara: 'KOR', tokoh: 'dimas', seragam: {kaus: 0x1e40af, celana: 0xf8fafc}, kuat: 14, sifat: {heboh: .7, sabar: .5},
    mv: 3.6, acc: 14, react: .11, noise: .032, read: .88, bh: 1.35, risk: .7, power: [1.4, 3.2], spin: .75, arah: .6, smash: .55, lob: 0, drop: .05, press: 1},
  {id: 'lucas', nama: 'Lucas', negara: 'PHI', tokoh: 'tamu', seragam: {kaus: 0x0ea5e9, celana: 0x111827}, kuat: 14.5, sifat: {heboh: .3, sabar: .9},
    mv: 3.5, acc: 13.5, react: .11, noise: .028, read: .95, bh: 1.05, risk: .6, power: [1.4, 3.3], spin: .85, smash: .55, lob: .05, drop: .2, press: .8},
  {id: 'nadia', nama: 'Nadia', negara: 'MAS', tokoh: 'sari', seragam: {kaus: 0x9333ea, celana: 0x111827, rambut: 0x5a4234}, kuat: 15, sifat: {heboh: .6, sabar: .6},
    mv: 3.7, acc: 14.5, react: .1, noise: .031, read: .9, bh: 1, risk: .65, power: [1.3, 3.1], spin: .75, arah: .6, smash: .5, lob: 0, drop: .1, press: 1},
  {id: 'meilin', nama: 'Mei Lin', negara: 'CHN', tokoh: 'rina', seragam: {kaus: 0xdc2626, celana: 0xfacc15}, kuat: 16, sifat: {heboh: .5, sabar: .8},
    mv: 3.8, acc: 15, react: .09, noise: .027, read: .95, bh: 1, risk: .65, power: [1.5, 3.5], spin: .85, smash: .6, lob: 0, drop: .1, press: .9},
  {id: 'tan', nama: 'Master Tan', negara: 'SGP', tokoh: 'juara', seragam: {kaus: 0x0a0a0a, celana: 0x0a0a0a, rambut: 0xdedede}, kuat: 17, sifat: {heboh: .3, sabar: 1},
    mv: 3.6, acc: 14, react: .08, noise: .024, read: 1, bh: 1, risk: .6, power: [1.4, 3.4], spin: .95, smash: .6, lob: .05, drop: .2, press: .6}
];
export const lawan = id => LAWAN.find(o => o.id === id);
// Tanding cepat: level dari menu (Mudah 1.2, Sedang 2.2, Sulit 4).
export const quick = lvl => ({id: 'cepat', nama: 'Computer', mv: 2.6 + .2 * lvl, acc: 10 + .5 * lvl, react: .22 - .015 * lvl,
  noise: .05 - .0045 * lvl, read: .2 + .15 * lvl, bh: 1.3, risk: .15 + .12 * lvl, power: [.8, 1.3 + .4 * lvl], spin: .4,
  smash: lvl > 3 ? .3 : .1, lob: .05, drop: .05, press: 1});
export const MESIN = {id: 'mesin', nama: 'Ball machine', mv: 0, acc: 0, react: 0, noise: 0, read: 0, bh: 1, risk: 0, power: [.6, 2.4], spin: .6, smash: 0, lob: 0, drop: 0, press: 0};

const READY = {x: -.06, y: 1.02, z: -1.45}; // posisi siap komputer (tangan kanan: sedikit ke sisi forehand)
// Servis komputer, relatif bola [x, y, z]: siap = bat menunggu di sisi forehand, sedikit di belakang bola; anc = ancang-ancang (y relatif tinggi kontak);
// kontak = rentang tinggi bola saat dipukul (m)
export const SERVIS = {siap: [-.3, 1, -.27], anc: [-.2, -.05, -.33], kontak: [1, 1.1]};

// Titik temu: bola disimulasikan sampai memantul di meja sisi 'side', lalu dicari saat pertama ia berada di jangkauan
// (turun di bawah 1,3 m atau sudah lewat ujung meja). null = bola tidak akan sah sampai (net, keluar).
export function intercept(S, side = 'g') {
  const k = side === 'h' ? 1 : -1, B = {bx: S.bx, by: S.by, bz: S.bz, vx: S.vx, vy: S.vy, vz: S.vz, w: S.w, ws: S.ws, cord: S.cord};
  let bounced = S.last !== side && S.bn >= 1 && Math.sign(S.bz) === k;
  for (let i = 0; i < 400; i++) {
    const vy0 = B.vy; fly(B, 1 / 120);
    if (!bounced && vy0 < 0 && B.vy > 0 && B.by < TY + .15) { if (Math.sign(B.bz) !== k) continue; bounced = true; continue; }
    if (B.by < TY - .2 || Math.abs(B.bz) > 3.2) return null;
    if (bounced && k * B.bz >= 1.05 && (B.vy < 0 && B.by < 1.3 || k * B.bz > 1.55)) return {x: B.bx, y: B.by, z: B.bz, t: (i + 1) / 120, v: Math.hypot(B.vx, B.vz), w: B.w};
  }
  return null;
}

// Kena dinilai di garis pandang pemain (reach): bat di kedalaman z harus menutupi titik bola I di layar,
// jadi posisinya diskalakan terhadap mata, bukan sekadar disamakan dengan x dan y bola.
export function aimBat(I, z, side = 'g', eye = {x: 0, y: 0}) {
  const s = side === 'h' ? 1 : -1, ex = s * eye.x, ey = EYE_Y + eye.y, k = (I.z - s * EYE_Z) / (z - s * EYE_Z);
  return {x: ex + (I.x - ex) / k, y: ey + (I.y - ey) / k, z};
}

const gauss = rng => Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(2 * Math.PI * rng());

export class Cpu {
  constructor(prof, rng = Math.random) { this.p = prof; this.rng = rng; this.seen = -1; this.feedX = 0; this.v = {x: 0, y: 0, z: 0}; this.plan = null; this.t = 0; }
  // Menggerakkan bat sisi 'g' sebelum langkah fisika.
  think(S, dt) {
    const p = this.p, r = this.rng;
    this.t += dt;
    if (S.ph === 'serve' && S.srv === 'g') {
      if (!p.mv) { // mesin bola: bat ke bola begitu lemparan turun; bat digeser agar arah lemparannya bervariasi
        if (!S.toss || S.vy > 0) { this.feedX = null; return; }
        if (this.feedX === null) this.feedX = (r() - .5) * .28;
        S.gx = S.bx + this.feedX; S.gy = S.by; S.gz = S.bz; S.gr = 0; S.gp = 0;
        return;
      }
      // Servis seperti pemain: bat menunggu di samping-belakang bola (tidak menutupi bola di tangan), ditarik ke belakang selagi bola naik,
      // lalu memukul saat bola sudah turun ke tinggi kontak (tidak di puncak lemparan). Selama menunggu, bat cukup jauh di belakang bola
      // sehingga tidak dinilai kena (lihat tryHit: along < -0,2).
      if (!S.toss) { this.sv = null; this.move(S, {x: S.bx + SERVIS.siap[0], y: SERVIS.siap[1], z: S.bz + SERVIS.siap[2]}, dt); S.gr = 0; S.gp = 0; return; }
      if (!this.sv) this.sv = {yc: SERVIS.kontak[0] + r() * (SERVIS.kontak[1] - SERVIS.kontak[0])};
      if (S.vy > 0 || S.by > this.sv.yc) { this.move(S, {x: S.bx + SERVIS.anc[0], y: this.sv.yc + SERVIS.anc[1], z: S.bz + SERVIS.anc[2]}, dt); S.gr = this.aimR(S, S.bx); return; }
      S.gx = S.bx; S.gy = S.by; S.gz = S.bz; S.gr = this.aimR(S, S.gx); S.gp = 0;
      return;
    }
    if (!p.mv) return;
    // bola baru datang dari pemain: rencanakan setelah waktu reaksi
    if (S.hits !== this.seen) {
      this.seen = S.hits;
      this.plan = S.last === 'h' || (S.ph === 'serve' && S.srv === 'h') ? {at: this.t, target: null, shot: '', readN: gauss(r) * (1 - p.read) * .5, side: Math.sign(r() - .5)} : null;
    }
    const pl = this.plan, stress = 1 + p.press * (.035 * Math.max(0, S.rally - 6) + (this.decider(S) ? .25 : 0));
    let tgt = READY;
    if (pl && S.ph === 'play' && S.last === 'h') {
      const bh = backhand('g', S.gx, S.gh, false), slow = bh ? p.bh : 1;
      if (!pl.target && this.t - pl.at >= p.react * slow * stress) {
        const I = intercept(S, 'g');
        if (I) {
          const sd = p.noise * slow * stress * (1 + .2 * I.v + .8 * Math.abs(I.w)); // bola cepat dan berputar lebih sulit ditebak
          pl.shot = I.z < -1.55 && r() < p.lob ? 'lob' : I.z > -1.3 && r() < p.drop ? 'drop' : ''; // hanya bila titik temunya cocok: lob dari jauh, drop dari dekat meja
          const z = pl.shot === 'lob' ? -1.75 : pl.shot === 'drop' ? -1.2 : clamp(I.z, -1.62, -1.28), b = aimBat(I, z, 'g');
          pl.target = {x: b.x + gauss(r) * sd, y: clamp(b.y + gauss(r) * sd * .6, .8, 1.4), z};
        }
      }
      if (pl.target) tgt = pl.target;
      else tgt = {x: S.gx, y: S.gy, z: S.gz}; // belum bereaksi: diam di tempat
      // bidik menjauhi pemain, baca spin lewat sudut bilah
      S.gr = this.aimR(S, S.gx, pl.side);
      S.gp = .6 * clamp(p.read * S.w / .8 + pl.readN, -1, 1);
    }
    this.move(S, tgt, dt); // tanpa bola datang: kembali pelan ke posisi siap
  }
  // gerak dengan kecepatan dan percepatan terbatas (badan manusia), tiap sumbu sendiri
  move(S, tgt, dt) {
    const p = this.p, pos = {x: S.gx, y: S.gy, z: S.gz};
    for (const k of ['x', 'y', 'z']) {
      const vmax = p.mv * (k === 'x' ? 1 : .7), want = clamp((tgt[k] - pos[k]) * 7, -vmax, vmax);
      this.v[k] += clamp(want - this.v[k], -p.acc * dt, p.acc * dt);
      pos[k] += this.v[k] * dt;
    }
    S.gx = clamp(pos.x, -.95, .95); S.gy = clamp(pos.y, .8, 1.4); S.gz = clamp(pos.z, -1.9, -1);
  }
  // roll bat agar bola mendarat menjauhi bat pemain; risk tinggi = lebih dekat garis
  aimR(S, gx, side = 1) {
    const p = this.p, away = Math.abs(S.hx) > .15 ? -Math.sign(S.hx) : side;
    const want = away * (.22 + .45 * p.risk);
    return 1.05 * clamp((want - .5 * gx) / .35, -1, 1);
  }
  decider(S) { return Math.max(S.sl, S.sr) >= S.win - 1; } // poin penentu: salah satu tinggal satu poin
  swing(S) {
    const p = this.p, r = this.rng, pl = this.plan || {};
    if (pl.shot === 'lob') return {s: 1, vy: 1.6, vx: 0};
    if (pl.shot === 'drop') return {s: .3, vy: 0, vx: 0};
    if (S.ph === 'play' && S.by > NET_TOP + .15 && r() < p.smash) return {s: 4, vy: 0, vx: 0};
    let vy = (r() * 2 - 1) * p.spin * 2.5;
    if (p.arah && r() < Math.abs(p.arah)) vy = Math.sign(p.arah) * Math.abs(vy); // gaya khas: pemotong (backspin) atau pemutar (topspin)
    else if (Math.abs(S.w) > .2 && r() < p.read) vy = -Math.sign(S.w) * Math.abs(vy); // membaca spin: arah ayunan ikut melawannya
    return {s: p.power[0] + r() * (p.power[1] - p.power[0]), vy, vx: (r() - .5) * p.spin * 2};
  }
}
