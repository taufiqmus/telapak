// Gerak tokoh: dari posisi bat (dan bola) ke pose seluruh rangka. Tanpa klip animasi: semuanya dihitung tiap frame.
// - Kaki: badan mengejar titik di belakang bat (pegas teredam), telapak kaki menapak dan melangkah bergantian (tidak meluncur).
// - Badan: kuda-kuda atletis, jongkok untuk bola rendah, condong saat menjangkau, pinggang-bahu memutar ke arah bat.
// - Lengan: anatomi dulu, bat belakangan. Yang ditentukan permainan hanya pusat bilah dan arah muka bilah; sisanya (putaran bilah di genggaman,
//   posisi siku) dicari tiap frame di antara semua sikap yang mungkin: yang dipilih adalah yang semua sendinya (bahu, putaran lengan atas, siku,
//   putaran lengan bawah, pergelangan) ada dalam batas gerak manusia dan paling dekat ke posisi santainya. Lihat SENDI dan raih().
// - Lengan bebas: santai di depan pinggang dengan pergelangan lurus, memegang dan melempar bola servis, mengepal saat menang poin.
// - Kepala dan mata menatap bola, berkedip, bernapas.
// Sumbu tokoh di pose diam: +y atas, +z depan, +x kiri tokoh. Rotasi dunia tulang = putaran dari pose diam (lihat Rangka di tokoh.js).
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import {TL, BR, clamp} from './physics.js';
import {saluran} from './emosi.js';
import {kulitJari, rancangGenggam} from './genggam.js';

const V = () => new THREE.Vector3(), Q4 = () => new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _q = Q4(), _r = Q4(), _t = Q4();
const _u1 = V(), _f1 = V(), _h1 = V(), _w1 = V(), _w2 = V(), _s1 = V(); // sementara milik lengan() dan kaki
const _x = V(), _y = V();
// sementara milik pemecah lengan (raih)
const L = {bu: V(), bc: V(), ta: V(), tl: V(), W: V(), Wr: V(), dn: V(), Cc: V(), c1: V(), c2: V(), E: V(), u: V(), f: V(), h: V(), m: V(), p: V(), n: V(), r: V(), l: V(),
  e1: V(), e2: V(), cu: V(), cf: V(), lat: V(), nd: V(), ur: V(), cr: V()};
const ease = (dt, k) => 1 - Math.exp(-k * dt);
const halus = t => t * t * (3 - 2 * t);
const PI = Math.PI, selisih = d => d - Math.round(d / (2 * PI)) * 2 * PI; // selisih sudut terpendek
// putaran busur terpendek yang membawa a ke b (keduanya satuan), dikenakan pada v. out tidak boleh sama dengan v
function busur(a, b, v, out) {
  const c = a.dot(b); _x.crossVectors(a, b);
  return out.crossVectors(_x, v).addScaledVector(v, c).addScaledVector(_x, _x.dot(v) / Math.max(1e-3, 1 + c));
}
// k[0] a + k[1] b + k[2] c
const gab = (k, a, b, c, out) => out.copy(a).multiplyScalar(k[0]).addScaledVector(b, k[1]).addScaledVector(c, k[2]);

// kuaternion basis ortonormal (d, h tegak lurus d, d x h)
function basis(d, h, out) {
  _a.copy(d).normalize(); _b.copy(h).addScaledVector(_a, -h.dot(_a));
  if (_b.lengthSq() < 1e-10) _b.crossVectors(_a, Math.abs(_a.x) < .9 ? AX : AY); // h sejajar d: ambil sembarang arah tegak lurus
  _b.normalize(); _c.crossVectors(_a, _b); _m.makeBasis(_a, _b, _c);
  return out.setFromRotationMatrix(_m);
}
// putaran yang membawa kerangka diam (kebalikannya F0i) ke kerangka (d, h)
const arahkan = (F0i, d, h, out) => basis(d, h, out).multiply(F0i);
const rotY = (a, out) => out.setFromAxisAngle(AY, a);
// bagian puntir kuaternion q mengelilingi sumbu a (satuan)
function puntir(q, a, out) {
  const p = q.x * a.x + q.y * a.y + q.z * a.z;
  out.set(a.x * p, a.y * p, a.z * p, q.w);
  if (out.lengthSq() < 1e-12) return out.identity();
  if (out.w < 0) out.set(-out.x, -out.y, -out.z, -out.w);
  return out.normalize();
}
// komponen v di kerangka (g, n, g x n)
const ke = (v, g, n) => [v.dot(g), v.dot(n), v.dot(_x.crossVectors(g, n))];
// IK dua tulang: dari sendi A ke target T, sendi tengah J ditekuk ke arah pole. E = ujung (= T bila terjangkau).
function ik(A, T, a, b, pole, J, E) {
  const L = _d.subVectors(T, A).length() || 1e-6, d = clamp(L, Math.abs(a - b) * 1.02 + 1e-4, (a + b) * .999);
  _d.divideScalar(L);
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _e.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_e.lengthSq() < 1e-8) _e.set(0, -1, 0); _e.normalize();
  J.copy(A).addScaledVector(_d, a * ca).addScaledVector(_e, a * sa);
  E.copy(A).addScaledVector(_d, d);
}

// lengkung jari [pangkal, tengah, ujung] dalam radian: telunjuk..kelingking, lalu jempol. rapat: seberapa jari dirapatkan (0 = renggang seperti pose diam)
// sebar: geseran tiap jari ke arah jempol (radian); ibuQ: putaran pangkal jempol. Bentuk genggaman bat tidak ada di sini: dihitung dari bentuk
// tangan dan bat (genggam.js) supaya jari menempel tanpa menembus; `genggam` hanya cadangan bila bentuk bat tidak diberikan.
export const JARI = {
  genggam: {j: [[-.15, -.05, -.13], [.8, 1.03, .83], [.83, 1.06, .67], [1.47, .45, -.1]], ibu: [0, -.13, -.2], rapat: 1, sebar: [-.15, 0, 0, 0]},
  santai: {j: [[.38, .5, .3], [.46, .58, .34], [.54, .64, .38], [.6, .68, .4]], ibu: [.22, .2, .15], rapat: .8},
  kepal: {j: [[1.35, 1.6, 1], [1.4, 1.65, 1], [1.4, 1.65, 1], [1.4, 1.6, 1]], ibu: [.5, .5, .5], rapat: 1},
  datar: {j: [[.08, .1, .06], [.08, .1, .06], [.1, .1, .06], [.12, .12, .08]], ibu: [.05, .05, .05], rapat: .9}
};
// Model sendi lengan: batas gerak [min, max] (radian), posisi santai (nyaman), dan seberapa cepat rasa tidak nyaman naik saat menjauh darinya (w).
// Semua diukur dari posisi anatomi netral (lengan menggantung, siku ditekuk, jempol di atas):
//   eks   pergelangan menekuk ke punggung tangan (+) / ke telapak (-)
//   uln   pergelangan miring ke kelingking (+) / ke jempol (-)
//   pro   lengan bawah berputar: telapak ke bawah (+, pronasi) / ke atas (-, supinasi)
//   rot   lengan atas berputar di bahu: lengan bawah ke luar (+) / ke arah perut (-)
//   tekuk siku, 0 = lurus
export const SENDI = {
  eks: {min: -.7, max: .85, nyaman: .12, w: .5},
  uln: {min: -.3, max: .6, nyaman: .3, w: .5},
  pro: {min: -1.45, max: 1.4, nyaman: .15, w: .14},
  rot: {min: -1.3, max: 1.15, nyaman: -.3, w: .16},
  tekuk: {min: .3, max: 2.45, nyaman: 1.5, w: .05}
};
// Letak bat di tangan (shakehand). sudut: gagang terhadap arah jari, di bidang telapak (gagang melintang miring dari pangkal telunjuk ke tumit
// telapak sisi kelingking); angkat: ujung gagang sedikit menjauh dari tumit telapak; pusat: titik sumbu gagang [sepanjang jari, ke arah telunjuk]
// dari pergelangan; kulit: tebal telapak dari bidang tulang; gagang: setengah tebal gagang (ukuran asli bat).
const PEGANG = {sudut: .785, angkat: -.026, pusat: [.088, .019], kulit: .0175, gagang: .0115};
// Orang pertama: letak bahu (meter ruang lengan) relatif kamera, dan seberapa jauh tangan dari bahu (bagian dari panjang lengan) sebelum badan ikut condong
// Arah [ke luar, atas, maju]: lengan bawah saat forehand dan backhand, lengan bawah tangan bebas, dan lengan atas (bahu -> siku). turun: jarak bahu di bawah tepi layar
// badan: letak bahu badan relatif kamera [ke luar, atas, ke belakang]: ke sanalah potongan lengan disambung, jadi lengan tidak pernah berakhir di dalam layar
export const FP = {lb: [[.72, .58, .4], [-.82, .52, .25]], bebas: [-.55, .5, .7], la: [.1, -.15, .98], turun: .08, w: 1.5, miring: [.55, -.6], wm: .5, badan: [.2, -.22, .03]};
const E0 = saluran(), RAHANG = .4; // tanpa ekspresi; sudut rahang terbuka penuh (rad)
const TEKNIK = [.6, -.9]; // putaran lengan atas yang khas: forehand lengan bawah ke luar, backhand ke dalam (menyilang perut)
const BATAS = 14; // bobot pelanggaran batas: jauh di atas rasa tidak nyaman, jadi batas hanya dilewati bila tidak ada sikap lain
const luar = (v, lo, hi) => v < lo ? lo - v : v > hi ? v - hi : 0;
const sendi = (v, J) => BATAS * luar(v, J.min, J.max) ** 2 + J.w * (v - J.nyaman) ** 2;
const LAJU = [14, 16]; // rad/detik: laju terbesar putaran bilah dan putaran siku
const NPSI = 24, NPHI = 16; // kisi pencarian: putaran bilah x putaran siku
const Q_DIAM = new THREE.Quaternion(), SIMPAN = new Map(); // genggaman yang sudah dihitung, per tokoh, tangan, dan ukuran bat
const TETANGGA = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];

export class Gerak {
  // bat: {skala, sdf} bentuk bat yang dipegang (skala relatif tangan; sdf = jarakBat di alat.js). Tanpa itu jari memakai bentuk cadangan.
  constructor(tokoh, bat = null) {
    const R = this.R = tokoh.rangka, K = R.kepala, E = R.ekor, i = n => R.idx[n];
    this.tokoh = tokoh; this.bat = bat; this.gg = {};
    this.u = tokoh.tinggi / 1.72;
    this.i = {akar: 0, tb: ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].map(i), leher: [i('neck01'), i('neck02')], kepala: i('head'), rahang: i('jaw')};
    this.sisi = {};
    for (const s of ['L', 'R']) {
      const b = n => i(n + '.' + s), sg = s === 'L' ? 1 : -1;
      const S = K[b('upperarm01')], El = K[b('lowerarm01')], W = K[b('wrist')], H = K[b('upperleg01')], Kn = K[b('lowerleg01')], An = K[b('foot')];
      const u0 = V().subVectors(El, S), f0 = V().subVectors(W, El), h0 = V().crossVectors(u0, f0).normalize();
      const jari = [1, 2, 3, 4, 5].map(f => [1, 2, 3].map(j => b(`finger${f}-${j}`)));
      // tangan: a = arah jari, lintang = kelingking -> telunjuk, n = arah telapak menghadap
      const a0 = V().addVectors(K[jari[1][0]], K[jari[4][0]]).multiplyScalar(.5).sub(W).normalize();
      const li = V().subVectors(K[jari[1][0]], K[jari[4][0]]); li.addScaledVector(a0, -li.dot(a0)).normalize();
      const n0 = V().crossVectors(a0, li).multiplyScalar(sg).normalize();
      // genggaman shakehand: bilah keluar di antara jempol dan telunjuk. g0 = arah gagang -> ujung bilah, ng = arah muka forehand (hampir = arah telapak)
      const ca = Math.cos(PEGANG.angkat), g0 = V().copy(a0).multiplyScalar(Math.cos(PEGANG.sudut) * ca).addScaledVector(li, Math.sin(PEGANG.sudut) * ca).addScaledVector(n0, Math.sin(PEGANG.angkat)).normalize();
      const ng = V().copy(n0).addScaledVector(g0, -n0.dot(g0)).normalize();
      // pusat genggaman: titik di sumbu gagang; punggung gagang menempel di kulit telapak
      const telapak = V().copy(W).addScaledVector(a0, PEGANG.pusat[0] * this.u).addScaledVector(li, PEGANG.pusat[1] * this.u).addScaledVector(n0, (PEGANG.kulit + PEGANG.gagang * (bat ? bat.skala : 1)) * this.u);
      const tengah = V().addScaledVector(a0, .06 * this.u).addScaledVector(n0, -.003 * this.u); // tengah telapak terbuka (tempat bola servis), relatif pergelangan
      // sudut tiap jari terhadap arah tangan di bidang telapak (jari merenggang di pose diam): dipakai untuk merapatkan jari
      const rapat = jari.map((f, k) => { if (k === 0) return 0; const d = V().subVectors(E[f[0]], K[f[0]]); d.addScaledVector(n0, -d.dot(n0)).normalize(); return Math.atan2(V().crossVectors(a0, d).dot(n0), a0.dot(d)); });
      const sumbuJari = jari.map((f, k) => k === 0
        ? V().subVectors(E[f[1]], K[f[0]]).normalize().cross(V().copy(n0).multiplyScalar(.75).addScaledVector(li, -.65)).normalize() // jempol menekuk melintang telapak
        : V().subVectors(E[f[0]], K[f[0]]).normalize().cross(n0).normalize());
      const t0 = V().subVectors(Kn, H), s0 = V().subVectors(An, Kn);
      this.sisi[s] = {sg, sd: s, b: {kl: b('clavicle'), bh: b('shoulder01'), la1: b('upperarm01'), la2: b('upperarm02'), lb1: b('lowerarm01'), lb2: b('lowerarm02'), pt: b('wrist'),
          pa1: b('upperleg01'), pa2: b('upperleg02'), bt1: b('lowerleg01'), bt2: b('lowerleg02'), kaki: b('foot'), jariKaki: b('toe1-1'),
          mata: b('eye'), kelopakA: b('orbicularis03'), kelopakB: b('orbicularis04')},
        jari, sumbuJari, rapat, li0: li.clone(), la: u0.length(), lb: f0.length(), u0: u0.clone().normalize(), f0: f0.clone().normalize(),
        Fu: basis(u0, h0, Q4()).invert(), Ff: basis(f0, h0, Q4()).invert(), Ftangan: basis(g0, ng, Q4()).invert(), Fdatar: basis(a0, n0, Q4()).invert(),
        a0, n0, g0, ng, telapak: telapak.sub(W), // relatif pergelangan
        // tangan di kerangka genggaman (g0, ng, g0 x ng): arah jari, garis buku jari, pusat genggaman, dan titik tengah telapak terbuka (bola servis)
        kA: ke(a0, g0, ng), kL: ke(li, g0, ng), kTel: ke(telapak, g0, ng), kDatar: ke(tengah, g0, ng),
        lp: t0.length(), lt: s0.length(), t0: t0.clone().normalize(), s0: s0.clone().normalize(),
        Fp: basis(t0, AX, Q4()).invert(), Fs: basis(s0, AX, Q4()).invert(), mataKaki: An.y, pinggulX: H.x, kakiX: An.x, kakiZ: An.z - K[0].z};
    }
    this.H0 = K[0].y; this.akar0 = K[0].clone();
    this.mataT = V().addVectors(K[i('eye.L')], K[i('eye.R')]).multiplyScalar(.5); // titik tengah mata (pose diam)
    this.st = null; this.kedip = 2 + Math.random() * 3; this.t = Math.random() * 10;
    this.P = {sh: V(), el: V(), en: V(), pole: V(), hip: V(), kn: V(), an: V(), tgt: V(), d: V(), ba: V(), bd: V()};
    this.Qt = {akar: Q4(), dada: Q4(), tangan: Q4(), tbebas: Q4(), a: Q4(), b: Q4(), c: Q4(), kepala: Q4()};
    const awal = () => ({j: JARI.santai.j.map(c => c.slice()), ibu: JARI.santai.ibu.slice(), rapat: JARI.santai.rapat, sebar: [0, 0, 0, 0], ibuQ: Q4()});
    this.jariNow = {L: awal(), R: awal()};
    // keadaan pemecah tiap lengan: putaran bilah (psi) dan putaran siku (phi) yang dihaluskan; sudut sendi terakhir (untuk audit); arah bilah hasil
    this.ls = {L: {psi: 0, phi: 0, el: V(), baru: true}, R: {psi: 0, phi: 0, el: V(), baru: true}};
    this.sudut = {L: {}, R: {}}; this.bu = {L: V(0, 1, 0), R: V(0, 1, 0)}; this.pas = {L: V(), R: V()}; // arah bilah dan titik pergelangan hasil pemecah
    this.k = {S: null, T: null, sh: null, rr: 0, tekuk: 0, kurang: 0, minR: 0, maxR: 1};
    this.Th = {C: V(), bn: V(), jarak: 0, geser: 0, tel: null, badan: null}; this.Tb = {C: V(), bn: V(), jarak: 0, geser: 0, tel: null, badan: null};
    this.gelang = {L: {naik: 0, maju: 0, atas: 0}, R: {naik: 0, maju: 0, atas: 0}}; // gelang bahu: ikut terangkat dan maju saat lengan diangkat atau menjangkau
  }

  // jari: kejar bentuk tujuan pelan-pelan, lalu putar tiap ruas mengelilingi sumbu tekuknya
  jari(s, Qtangan, bentuk, dt) {
    const S = this.sisi[s], R = this.R, now = this.jariNow[s], k = ease(dt, 14);
    now.rapat += ((bentuk.rapat ?? 0) - now.rapat) * k; now.ibuQ.slerp(bentuk.ibuQ || Q_DIAM, k);
    for (let f = 0; f < 5; f++) {
      const tgt = f === 0 ? bentuk.ibu : bentuk.j[f - 1], cur = f === 0 ? now.ibu : now.j[f - 1];
      _t.copy(Qtangan);
      if (f) { now.sebar[f - 1] += ((bentuk.sebar ? bentuk.sebar[f - 1] : 0) - now.sebar[f - 1]) * k; _t.multiply(_r.setFromAxisAngle(S.n0, -S.rapat[f] * now.rapat + S.sg * now.sebar[f - 1])); }
      else _t.multiply(now.ibuQ);
      let sum = 0;
      for (let j = 0; j < 3; j++) {
        cur[j] += (tgt[j] - cur[j]) * k; sum += cur[j];
        R.set(S.jari[f][j], _q.copy(_t).multiply(_r.setFromAxisAngle(S.sumbuJari[f], sum)));
      }
    }
  }

  // Bentuk jari yang memegang bat: dihitung sekali per tangan dari kulit tangan dan bentuk bat (genggam.js), jadi jari menempel tanpa menembus.
  // jarak: pusat bilah -> pusat genggaman sepanjang gagang.
  genggaman(sd, jarak) {
    if (this.gg[sd]) return this.gg[sd];
    let bentuk = JARI.genggam;
    if (this.bat) {
      const S = this.sisi[sd], T = this.tokoh, kunci = [T.id, sd, this.bat.skala, jarak.toFixed(4)].join('|');
      bentuk = SIMPAN.get(kunci);
      if (!bentuk) {
        const mesh = T.meshes['kulit.' + sd] || T.meshes.kulit, kulit = mesh && kulitJari(this.R, S, mesh);
        const C = V().copy(this.R.kepala[S.b.pt]).add(S.telapak).addScaledVector(S.g0, jarak);
        bentuk = kulit ? rancangGenggam(this.R, S, kulit, {C, g0: S.g0, n: S.ng, bx: V().crossVectors(S.g0, S.ng), skala: this.bat.skala, sdf: this.bat.sdf}) : JARI.genggam;
        SIMPAN.set(kunci, bentuk);
      }
    }
    return this.gg[sd] = bentuk;
  }

  // Lengan dengan siku di El dan pergelangan ke arah W, orientasi tangan Qh. Tulang lengan atas dan bawah dibagi dua supaya puntiran tersebar.
  // pas: titik pergelangan yang tepat menurut genggaman. Puntiran lengan menggeser ujung lengan bawah beberapa milimeter; tangan ditaruh persis di
  // titik itu (paling jauh 8 mm) supaya jari yang dihitung menempel di bat benar-benar menempel.
  lengan(s, El, W, Qh, pas) {
    const S = this.sisi[s], R = this.R, b = S.b;
    const sh = R.pangkal(b.la1);
    const u = _u1.subVectors(El, sh), f = _f1.subVectors(W, El), h = _h1.crossVectors(u, f);
    if (h.lengthSq() < 1e-10) h.crossVectors(u, _a.set(0, -1, .01));
    const Qu = arahkan(S.Fu, u, h, this.Qt.a), Qf = arahkan(S.Ff, f, h, this.Qt.b);
    // lengan atas: separuh puntiran di ruas dekat bahu supaya bahu tidak terpelintir
    const Qp = R.Q[R.induk[b.la1]];
    _q.copy(Qp).invert().multiply(Qu); puntir(_q, S.u0, _r); _t.identity().slerp(_r, .5);
    R.set(b.la1, _q.multiply(_r.invert()).multiply(_t).premultiply(Qp)); R.set(b.la2, Qu);
    // lengan bawah: putaran telapak (pronasi) sebagian besar di ruas dekat pergelangan
    R.set(b.lb1, Qf);
    _q.copy(Qf).invert().multiply(Qh); puntir(_q, S.f0, _r); _t.identity().slerp(_r, .75);
    R.set(b.lb2, _q.copy(Qf).multiply(_t)); R.lekat(b.pt); R.set(b.pt, Qh);
    if (pas) { const X = R.X[b.pt], d = _a.subVectors(pas, X).length(); if (d > 1e-5) R.taruh(b.pt, _b.copy(X).addScaledVector(_a, Math.min(1, .008 * this.u / d))); }
  }

  // ---------- pemecah lengan ----------
  // Sasaran T: {C: pusat bilah (atau titik di telapak), bn: arah telapak (= muka forehand bilah), jarak: dari C ke sumbu genggaman sepanjang gagang,
  //   tel: titik telapak yang harus ada di sana (kerangka genggaman; bawaan = pusat genggaman), geser: putaran bilah tambahan dari pemain (roll),
  //   badan: kapsul badan {a, d, l2, r} yang tidak boleh ditembus siku | null}
  // Dua hal yang bebas: putaran bilah mengelilingi normalnya (psi) dan putaran siku mengelilingi garis bahu-pergelangan (phi).
  siapRaih(s, T, Qd) {
    const S = this.sisi[s], k = this.k, bn = T.bn;
    k.S = S; k.T = T; k.sh = this.R.pangkal(S.b.la1); k.maxR = (S.la + S.lb) * .985; k.minR = Math.abs(S.la - S.lb) * 1.02 + 1e-4;
    // kerangka dada: atas, depan, dan sisi luar lengan ini
    L.cu.set(0, 1, 0).applyQuaternion(Qd); L.cf.set(0, 0, 1).applyQuaternion(Qd); L.lat.set(S.sg, 0, 0).applyQuaternion(Qd); L.nd.copy(L.cu).negate();
    L.ur.copy(L.lat).multiplyScalar(.35).addScaledVector(L.cu, -.8).addScaledVector(L.cf, .45).normalize(); // lengan atas santai: menggantung, sedikit ke depan-luar
    L.cr.copy(L.cu).multiplyScalar(-1).addScaledVector(L.cf, -.6).normalize(); // acuan "bawah" lingkaran siku
    // putaran bilah diukur dari arah "atas" di bidang bilah
    const ref = Math.abs(bn.y) < .92 ? AY : L.cf;
    L.e1.copy(ref).addScaledVector(bn, -ref.dot(bn)).normalize(); L.e2.crossVectors(L.e1, bn);
  }
  // Tangan untuk putaran bilah q: arah bilah, sumbu tangan, pergelangan, lalu lingkaran tempat siku bisa berada. Hasil: biaya yang tidak bergantung pada siku.
  _psi(q) {
    const k = this.k, S = k.S, T = k.T, bn = T.bn, a = S.la, b = S.lb;
    L.bu.copy(L.e1).multiplyScalar(Math.cos(q)).addScaledVector(L.e2, Math.sin(q)); L.bc.crossVectors(L.bu, bn);
    gab(S.kA, L.bu, bn, L.bc, L.ta); gab(S.kL, L.bu, bn, L.bc, L.tl);
    gab(T.tel || S.kTel, L.bu, bn, L.bc, L.W).negate().add(T.C).addScaledVector(L.bu, -(T.jarak || 0));
    const Ld = L.dn.subVectors(L.W, k.sh).length() || 1e-6, d = clamp(Ld, k.minR, k.maxR);
    L.dn.divideScalar(Ld);
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    k.rr = a * Math.sqrt(1 - ca * ca); L.Cc.copy(k.sh).addScaledVector(L.dn, a * ca); L.Wr.copy(k.sh).addScaledVector(L.dn, d);
    L.c1.copy(L.cr).addScaledVector(L.dn, -L.cr.dot(L.dn)); if (L.c1.lengthSq() < 1e-6) L.c1.copy(L.lat).addScaledVector(L.dn, -L.lat.dot(L.dn));
    L.c1.normalize(); L.c2.crossVectors(L.dn, L.c1);
    k.tekuk = Math.acos(clamp((d * d - a * a - b * b) / (2 * a * b), -1, 1)); k.kurang = Ld - d;
    return 220 * k.kurang ** 2 + sendi(k.tekuk, SENDI.tekuk) + (T.wpsi ? T.wpsi * (1 - Math.cos(q - T.psi0)) : 0); // psi0: kemiringan bilah yang khas (orang pertama)
  }
  // Biaya untuk putaran siku q (setelah _psi): sudut semua sendi dibanding batas dan posisi santainya. catat = simpan sudutnya.
  _phi(q, catat) {
    const k = this.k, S = k.S, T = k.T, sg = S.sg, bn = T.bn;
    L.E.copy(L.Cc).addScaledVector(L.c1, k.rr * Math.cos(q)).addScaledVector(L.c2, k.rr * Math.sin(q));
    L.u.subVectors(L.E, k.sh).divideScalar(S.la); L.f.subVectors(L.Wr, L.E).divideScalar(S.lb);
    // pergelangan: arah lengan bawah dilihat dari tangan
    const eks = Math.asin(clamp(L.f.dot(bn), -1, 1)), uln = Math.atan2(L.f.dot(L.tl), L.f.dot(L.ta));
    // putaran lengan bawah: arah telapak (tanpa tekukan pergelangan) dibanding engsel siku. Netral = telapak menghadap ke dalam
    L.h.crossVectors(L.u, L.f); const hl = L.h.length() || 1e-6;
    L.m.copy(L.h).multiplyScalar(sg / hl); L.p.crossVectors(L.f, L.m).multiplyScalar(sg);
    busur(L.ta, L.f, bn, L.n);
    const pro = Math.atan2(L.n.dot(L.p), L.n.dot(L.m));
    // putaran lengan atas: arah lengan bawah dibanding "depan" yang dibawa ayunan bahu (lengan menggantung, lengan bawah ke depan = 0)
    busur(L.nd, L.u, L.cf, L.r); busur(L.nd, L.u, L.lat, L.l);
    const rot = Math.atan2(L.f.dot(L.l), L.f.dot(L.r));
    const ul = L.u.dot(L.lat), uy = L.u.dot(L.cu), uf = L.u.dot(L.cf), kt = Math.min(1, hl / .5); // siku hampir lurus: kedua putaran tidak terpisah
    let c = sendi(eks, SENDI.eks) + sendi(uln, SENDI.uln) + kt * sendi(pro, SENDI.pro);
    if (T.fp) c += T.fp.w * (1 - L.f.dot(T.fp.f)); // orang pertama: bahu di luar layar, jadi yang dijaga arah lengan bawah yang terlihat
    else {
      // putaran lengan atas; T.rot = sikap teknik (forehand: lengan bawah ke luar, backhand: ke dalam)
      const J = SENDI.rot;
      c += kt * (BATAS * luar(rot, J.min, J.max) ** 2 + (T.rot === undefined ? J.w * (rot - J.nyaman) ** 2 : (T.wrot || J.w) * (rot - T.rot) ** 2));
      // bahu: siku tidak di atas bahu, tidak jauh di belakang punggung, tidak menyilang dada kecuali lengan diangkat ke depan; santai = menggantung
      c += 6 * Math.max(0, uy) ** 2 + 8 * Math.max(0, -uf - .45) ** 2 + 8 * Math.max(0, -ul - .25 - .45 * Math.max(0, uf)) ** 2 + .25 * (1 - L.u.dot(L.ur));
    }
    if (T.badan) { // siku dan tengah lengan bawah di luar badan
      const B = T.badan;
      let t = clamp(_y.subVectors(L.E, B.a).dot(B.d) / B.l2), jr = _y.addScaledVector(B.d, -t).length();
      c += 14 * Math.max(0, B.r - jr) ** 2;
      _y.addVectors(L.E, L.Wr).multiplyScalar(.5).sub(B.a); t = clamp(_y.dot(B.d) / B.l2); jr = _y.addScaledVector(B.d, -t).length();
      c += 14 * Math.max(0, B.r - .03 - jr) ** 2;
    }
    if (catat) { const o = this.sudut[S.sd]; o.eks = eks; o.uln = uln; o.pro = pro; o.rot = rot; o.tekuk = k.tekuk; o.ul = ul; o.uy = uy; o.uf = uf; o.kurang = k.kurang; o.biaya = c; }
    return c;
  }
  // sudut siku frame lalu pada lingkaran siku yang sekarang (parameter lingkaran ikut berubah saat tangan dan bahu bergerak)
  _phiLalu(st) { const k = this.k; _y.copy(st.el).add(k.sh).sub(L.Cc); return Math.atan2(_y.dot(L.c2), _y.dot(L.c1)); }
  // Cari sikap lengan terbaik untuk sasaran T. Hasil: siku di P.el, pergelangan di P.en, arah bilah di this.bu[s], orientasi tangan di out.
  raih(s, T, Qd, dt, out) {
    const S = this.sisi[s], st = this.ls[s], P = this.P, baru = st.baru || !(dt > 0), lanjut = st.baru ? 0 : .22, D = 2 * PI;
    this.siapRaih(s, T, Qd);
    // 1. seluruh kisi: sikap terbaik secara menyeluruh, dengan keengganan berpindah dari sikap sekarang (tidak berkedip di antara dua sikap setara)
    let bp = st.psi, bf = st.phi, cb = 1e9;
    for (let i = 0; i < NPSI; i++) {
      const q = i * D / NPSI, c0 = this._psi(q) + lanjut * (1 - Math.cos(q - st.psi));
      if (c0 >= cb) continue;
      const p0 = st.baru ? 0 : this._phiLalu(st);
      for (let j = 0; j < NPHI; j++) { const p = -PI + j * D / NPHI, c = c0 + this._phi(p) + lanjut * (1 - Math.cos(p - p0)); if (c < cb) { cb = c; bp = q; bf = p; } }
    }
    for (let h = PI / NPSI, r = 0; r < 4; r++, h /= 2) for (const [dq, dp] of TETANGGA) {
      const q = bp + dq * h, p = bf + dp * h, c0 = this._psi(q), p0 = st.baru ? 0 : this._phiLalu(st), c = c0 + this._phi(p) + lanjut * (2 - Math.cos(q - st.psi) - Math.cos(p - p0));
      if (c < cb) { cb = c; bp = q; bf = p; }
    }
    // 2. putaran bilah menuju sikap terbaik dengan laju terbatas: mengikuti tanpa tertinggal, berpindah sikap tanpa melompat. Lalu ditambah roll dari pemain
    if (baru) st.psi = bp; else st.psi += clamp(selisih(bp - st.psi), -LAJU[0] * dt, LAJU[0] * dt);
    const c0 = this._psi(st.psi + (T.geser || 0));
    // 3. siku terbaik untuk putaran bilah itu, juga dengan laju terbatas
    const p0 = st.baru ? 0 : this._phiLalu(st);
    let bq = p0; cb = 1e9;
    for (let j = 0; j < 24; j++) { const p = -PI + j * D / 24, c = this._phi(p) + lanjut * (1 - Math.cos(p - p0)); if (c < cb) { cb = c; bq = p; } }
    for (let h = PI / 24, r = 0; r < 4; r++, h /= 2) for (const p of [bq - h, bq + h]) { const c = this._phi(p) + lanjut * (1 - Math.cos(p - p0)); if (c < cb) { cb = c; bq = p; } }
    st.phi = baru ? bq : p0 + clamp(selisih(bq - p0), -LAJU[1] * dt, LAJU[1] * dt);
    st.baru = false;
    this._phi(st.phi, true); this.sudut[s].biaya += c0;
    st.el.subVectors(L.E, this.k.sh);
    P.el.copy(L.E); P.en.copy(L.Wr); this.bu[s].copy(L.bu); this.pas[s].copy(L.W);
    return arahkan(S.Ftangan, L.bu, T.bn, out);
  }
  // Seberapa jauh tangan sudah berputar ke backhand (0..1), dilihat dari letak bat terhadap badan: di samping badan = forehand, di depan perut = backhand,
  // di depan bahu pemukul = di antaranya (bilah menyamping, seperti posisi siap). Jadi putaran tangan mengikuti badan yang sedang berpindah,
  // bukan berganti seketika. tb = putaran menurut aturan permainan (dipakai sebelum badan ada).
  balikBadan(pusat, s, hs, tb, dt) {
    const st = this.st; if (!st) return this.blk = tb;
    const rx = (pusat.x - st.x) * s * hs / this.u, t = halus(clamp((.3 - rx) / .36));
    return this.blk = this.blk === undefined || !(dt > 0) ? t : this.blk + (t - this.blk) * ease(dt, 24);
  }
  // gelang bahu: tulang selangka ikut terangkat dan maju mengikuti lengan atas (dari frame lalu), supaya bahu tidak tertinggal saat lengan diangkat
  bahu(s, dt) {
    const S = this.sisi[s], R = this.R, g = this.gelang[s], o = this.sudut[s], k = dt > 0 ? ease(dt, 12) : 0;
    // Lengan di atas bahu: gelang bahu ikut memutar (ritme skapulohumeral, kira-kira sepertiga dari angkatan lengan). Selangka naik dulu,
    // lalu ruas bahu (shoulder01) menyusul di atas horizontal, jadi tekukan tersebar di dua sendi dan bahu tetap membulat, tidak menekuk di ketiak.
    if (o.uy !== undefined) {
      g.naik += (clamp(.32 * (o.uy + .4), 0, .38) - g.naik) * k; g.maju += (clamp(.3 * (o.uf - .25), -.06, .2) - g.maju) * k;
      g.atas += (clamp(.8 * o.uy, 0, .7) - g.atas) * k;
    }
    _q.copy(this.Qt.dada).multiply(_r.setFromAxisAngle(AZ, S.sg * g.naik)).multiply(_t.setFromAxisAngle(AY, -S.sg * g.maju));
    R.set(S.b.kl, _q); R.set(S.b.bh, _q.multiply(_r.setFromAxisAngle(AZ, S.sg * g.atas)));
  }

  // Satu frame. I: {s: +1 sisi h / -1 sisi g, hs: +1 kanan / -1 kidal, pusat: pusat bilah, bn: arah muka forehand bilah, jarak: pusat bilah -> genggaman,
  //   geser: putaran bilah tambahan (roll pemain), bh: backhand, ayun: fase ayunan -1 (ancang-ancang) .. 0 (kontak) .. 1 (lanjutan) untuk bat komputer,
  //   e: geseran kepala, look: titik yang ditatap, play, dt, bola: {pos, pegang, lempar} saat servis sisi ini, menang: -1|0|1 (reaksi poin sederhana),
  //   emo: saluran ekspresi dari emosi.js (menggantikan 'menang')}
  // Sesudahnya this.bu[sisi tangan] = arah gagang -> ujung bilah yang dipilih.
  pose(I) {
    const R = this.R, P = this.P, u = this.u, s = I.s, hs = I.hs, dt = I.dt, base = s === 1 ? PI : 0, hand = I.pusat;
    const st = this.st || (this.st = {x: hand.x, z: s * (TL / 2 + .8), vx: 0, vz: 0, lean: .3, yaw: 0, hip: this.H0 * .9, roll: 0, napas: 0, pump: 0, lesu: 0, bx: 0, by: 0, bz: 0,
      kaki: {L: null, R: null}, look: V().copy(I.look), tinju: 0, pg: I.bola && I.bola.pegang ? 1 : 0, ay: 0});
    this.t += dt;
    // ayunan dimulai dari badan: pinggang memutar ke belakang saat ancang-ancang lalu membuka saat memukul, berat badan pindah dari kaki belakang ke depan
    st.ay += ((I.ayun || 0) - st.ay) * ease(dt, 22);
    const ay = st.ay, sisiAyun = I.bh ? -.55 : 1; // backhand: putaran badan lebih kecil dan berlawanan arah
    // 1. badan mengejar titik di belakang bat (pegas teredam kritis = langkah dengan sedikit lambat, seperti footwork)
    const tg0 = I.tegak || 0; // berdiri tegak: tangan pemukul menggantung dekat badan
    let tx = hand.x - s * hs * ((I.bh ? -.12 : .42 - .2 * tg0) + .05 * ay * sisiAyun) * u, tz = s * clamp(s * hand.z + ((I.bh ? .3 : .24 - .16 * tg0) - .05 * ay) * u, TL / 2 + .3, TL / 2 + 1.4); // forehand: tangan di samping-depan badan; backhand: di depan perut
    const J = I.jangkar; // ekspresi dengan bat: badan tetap di tempatnya, bat yang menyesuaikan (lihat langkah 3)
    if (J && J.w > 0) { tx += (J.x - tx) * J.w; tz += (J.z - tz) * J.w; }
    if (I.bola && I.bola.pegang) { tx += (I.bola.pos.x + s * hs * .16 - tx) * .6; tz = s * clamp(s * I.bola.pos.z + .44 * u, TL / 2 + .25, TL / 2 + 1.4); } // servis: badan mendekat ke bola di tangan bebas
    const w = 10;
    st.vx += (w * w * (tx - st.x) - 2 * w * st.vx) * dt; st.vz += (w * w * (tz - st.z) - 2 * w * st.vz) * dt;
    st.x += st.vx * dt; st.z += st.vz * dt;
    // 2. jongkok untuk bola rendah, condong saat menjangkau, putar pinggang-bahu ke arah bat
    const rx = (hand.x - st.x) * s, fz = -(hand.z - st.z) * s; // bat relatif badan: kanan pemain, ke depan
    const tg = tg0, bebas = 1 - tg; // tegak 0..1: berdiri santai (upacara podium), bukan kuda-kuda siap
    const low = clamp((1.02 - hand.y) / .4) * bebas, far = clamp((fz - .35) / .5) * bebas, sp = Math.hypot(st.vx, st.vz);
    const bob = I.play ? .01 * Math.sin(this.t * 9) : .004 * Math.sin(this.t * 1.7);
    // ekspresi (lihat emosi.js): saluran gerak yang ditumpangkan di atas sikap dasar. Tanpa I.emo: reaksi sederhana dari I.menang
    const E = I.emo || E0, pumpT = I.emo ? E.pump : I.menang > 0 ? 1 : 0, lesuT = I.emo ? E.lesu : I.menang < 0 ? 1 : 0;
    st.pump += (pumpT - st.pump) * ease(dt, pumpT > st.pump ? 9 : 4); st.lesu += (lesuT - st.lesu) * ease(dt, 4);
    st.hip += (this.H0 * (.87 + .115 * tg - .08 * low - .02 * clamp(sp / 2) + .05 * st.pump + .03 * st.lesu - .035 * Math.max(0, -ay) + .012 * Math.max(0, ay)) + Math.min(0, I.e.y) * .6 + bob - st.hip) * ease(dt, 10);
    st.lean += (.32 - .28 * tg + .24 * far + .22 * low - .14 * st.pump + .1 * st.lesu + .05 * Math.max(0, -ay) - st.lean) * ease(dt, 10);
    st.yaw += (clamp(-Math.atan2(rx, Math.max(.1, fz)) * (I.bh ? .75 : .5) * bebas + hs * sisiAyun * ay * (ay < 0 ? .5 : .42), -1.15, 1.15) - st.yaw) * ease(dt, 16); // + = putar ke kiri pemain
    st.roll += (clamp(rx * .32, -.24, .24) * (.35 + .65 * low) * bebas - st.roll) * ease(dt, 10);
    const napas = Math.sin(this.t * (I.play ? 3.2 : 1.9)) * .012;
    const tubuh = () => {
      const Qa = this.Qt.akar;
      const yawB = st.yaw + E.yaw, lean = st.lean + E.lean, roll = st.roll + E.roll;
      rotY(base + yawB * .35, Qa);
      P.d.set(this.akar0.x, 0, this.akar0.z).applyQuaternion(Qa); // pangkal tulang akar sedikit di belakang garis badan
      R.mulai(P.tgt.set(st.x + P.d.x, st.hip + this.H0 * E.hip + E.lompat, st.z + P.d.z), _q.copy(Qa).multiply(_r.setFromAxisAngle(AX, lean * .32)));
      const fy = [.12, .32, .58, .82, 1], fl = [.45, .6, .76, .9, 1];
      for (let k = 0; k < 5; k++) {
        rotY(base + yawB * (.35 + .65 * fy[k]), _q).multiply(_r.setFromAxisAngle(AX, lean * fl[k] + (k > 2 ? napas : 0))).multiply(_t.setFromAxisAngle(AZ, roll * fl[k]));
        R.set(this.i.tb[k], _q);
      }
      this.Qt.dada.copy(R.Q[this.i.tb[4]]);
    };
    tubuh();
    // 3. lengan pemukul: bat di luar jangkauan = badan digeser sampai tangan sampai, jadi lengan tidak meregang
    const hn = hs === 1 ? 'R' : 'L', fn = hs === 1 ? 'L' : 'R', Sh = this.sisi[hn], Sf = this.sisi[fn], Qd = this.Qt.dada;
    const Th = this.Th; Th.C.copy(hand); Th.bn.copy(I.bn); Th.jarak = I.jarak; Th.geser = I.geser || 0; Th.badan = null;
    const blk = I.balik === undefined ? (I.bh ? 1 : 0) : I.balik; Th.rot = TEKNIK[0] + (TEKNIK[1] - TEKNIK[0]) * blk; Th.wrot = SENDI.rot.w;
    this.bahu(hn, dt);
    this.siapRaih(hn, Th, Qd); this._psi(this.ls[hn].psi + Th.geser); // pergelangan menurut putaran bilah frame lalu
    const sh = R.pangkal(Sh.b.la1), W = L.W;
    const dx = W.x - sh.x, dy = W.y - sh.y, dz = W.z - sh.z, hz = Math.hypot(dx, dz) || 1e-6, max = (Sh.la + Sh.lb) * .9;
    const jauh = Math.hypot(hz, dy);
    if (jauh > max && J && J.w > .01) {
      // badan dijangkar (selebrasi dengan bat): sasaran bat ditarik ke dalam jangkauan, bukan badan yang dipindah.
      // I.pusat adalah posisi bat yang digambar, jadi bat tetap di genggaman dan badan tidak bergeser sedikit demi sedikit
      const k = (jauh - max) / jauh;
      hand.x -= dx * k; hand.y -= dy * k; hand.z -= dz * k; Th.C.copy(hand);
      this.siapRaih(hn, Th, Qd); this._psi(this.ls[hn].psi + Th.geser);
    } else if (jauh > max) {
      const m = hz - Math.sqrt(Math.max(0, max * max - dy * dy));
      st.x += dx / hz * m; st.z += dz / hz * m; tubuh(); this.bahu(hn, 0);
    }
    const tb = this.i.tb, bd = P.bd, ba = P.ba.copy(R.X[tb[1]]); // ruas badan untuk menjaga siku tidak menembus dada
    bd.subVectors(R.pangkal(this.i.leher[0]), ba);
    const badan = {a: ba, d: bd, l2: bd.lengthSq() || 1, r: .17 * u};
    Th.badan = badan;
    const Qh = this.raih(hn, Th, Qd, dt, this.Qt.tangan);
    this.lengan(hn, P.el, P.en, Qh, this.pas[hn]);
    this.jari(hn, Qh, this.genggaman(hn, I.jarak), dt);
    // 4. lengan bebas: santai di depan pinggang sebagai penyeimbang; saat servis memegang lalu melempar bola; mengepal saat menang poin
    this.bahu(fn, dt);
    const Qb = this.Qt.tbebas, B = I.bola, shf = R.pangkal(Sf.b.la1);
    let bentuk = JARI.santai;
    const Wb = P.tgt, pegang = !!(B && B.pegang);
    st.tinju += ((!I.emo && st.pump > .3 ? 1 : 0) - st.tinju) * ease(dt, 10);
    st.pg += ((pegang ? 1 : 0) - st.pg) * ease(dt, pegang ? 14 : 9);
    // posisi istirahat: siku menggantung di samping badan, lengan bawah ke depan, tangan setinggi pinggang; ikut putaran badan dan mengimbangi ayunan
    Wb.set(hs * (.27 - .06 * tg - .08 * st.pump) * u, -(.27 + .25 * tg - .5 * st.pump + .05 * ay * sisiAyun) * u, (.2 - .16 * tg + .02 * st.pump - .08 * ay * sisiAyun) * u).applyQuaternion(rotY(base + st.yaw * .6, _q)).add(R.X[tb[4]]);
    if (E.wB > 0) Wb.lerp(_b.set(hs * E.B[0] * u, E.B[1] * u, E.B[2] * u).applyQuaternion(rotY(base + (st.yaw + E.yaw) * .8, _q)).add(R.X[tb[4]]), E.wB); // ekspresi: kepalan, tangan di kepala, dan lain-lain
    if (pegang) { st.bx = B.pos.x; st.by = B.pos.y; st.bz = B.pos.z; st.angkat = 0; }
    else if (B && B.lempar && st.angkat !== undefined) { // ikut naik sebentar setelah melepas bola, lalu turun
      st.angkat = Math.min(1, (st.angkat || 0) + dt * 3.2);
      const k = Math.sin(Math.min(1, st.angkat * 1.6) * PI) * (1 - st.angkat * .4);
      Wb.lerp(_b.set(st.bx, st.by + .1, st.bz), clamp(k));
    }
    P.pole.set(-s * hs * .55, -1, s * .45);
    if (E.siku && E.wB > 0) P.pole.lerp(_b.set(hs * E.siku[0], E.siku[1], E.siku[2]).applyQuaternion(rotY(base + st.yaw * .8, _q)), E.wB);
    ik(shf, Wb, Sf.la, Sf.lb, P.pole, P.el, P.en);
    // tangan lurus dengan lengan bawah (pergelangan netral); putaran lengan bawah diukur dari engsel siku, jadi selalu dalam batas sendinya:
    // jempol di atas-dalam, telapak sedikit ke bawah
    L.u.subVectors(P.el, shf).normalize(); L.f.subVectors(P.en, P.el).normalize();
    { const o = this.sudut[fn]; o.uy = L.u.dot(_a.set(0, 1, 0).applyQuaternion(Qd)); o.uf = L.u.dot(_a.set(0, 0, 1).applyQuaternion(Qd)); } // untuk gelang bahu frame berikut
    L.m.crossVectors(L.u, L.f).normalize().multiplyScalar(Sf.sg); L.p.crossVectors(L.f, L.m).multiplyScalar(Sf.sg);
    let pr = .55 - .35 * st.pump;
    if (E.pr !== null && E.wB > 0) pr += (E.pr - pr) * E.wB;
    L.n.copy(L.m).multiplyScalar(Math.cos(pr)).addScaledVector(L.p, Math.sin(pr));
    arahkan(Sf.Fdatar, L.f, L.n, _t);
    if (st.tinju > .5) bentuk = JARI.kepal;
    if (E.wB > .4) bentuk = JARI[E.bentuk] || JARI.santai;
    if (st.pg > .002) { // memegang bola servis: telapak terbuka menghadap atas di bawah bola; sikapnya dicari pemecah yang sama, lalu dibaurkan dari posisi istirahat
      const Tb = this.Tb, k = halus(clamp(st.pg));
      if (st.pg < .05 && pegang) this.ls[fn].baru = true;
      Tb.C.set(st.bx, st.by - (B && B.r || BR) * 1.05, st.bz); Tb.bn.set(s * hs * .28, 1, s * .12).normalize(); Tb.jarak = 0; Tb.tel = Sf.kDatar; Tb.badan = badan;
      _w1.copy(P.el); _w2.copy(P.en); this.Qt.c.copy(_t);
      this.raih(fn, Tb, Qd, dt, _t);
      P.el.lerpVectors(_w1, P.el, k); P.en.lerpVectors(_w2, P.en, k); _t.slerpQuaternions(this.Qt.c, _t, k);
      if (k > .5) bentuk = JARI.datar;
    }
    if (dt > 0) Qb.slerp(_t, ease(dt, 16)); else Qb.copy(_t);
    this.lengan(fn, P.el, P.en, Qb);
    this.jari(fn, Qb, bentuk, dt);
    // 5. kaki: kuda-kuda lebar, kaki sisi pemukul sedikit di belakang; telapak menapak dan melangkah bila badan bergeser
    const Qa = this.Qt.akar, lebar = (.25 - .12 * tg) * u * (1 + .25 * low);
    for (const [sd, side] of [['R', -1], ['L', 1]]) {
      const S = this.sisi[sd], f = st.kaki[sd] || (st.kaki[sd] = {x: 0, z: 0, baru: true, t: 1, fx: 0, fz: 0, tx: 0, tz: 0, dur: .2}), lain = st.kaki[sd === 'R' ? 'L' : 'R'];
      // tempat ideal telapak: relatif badan, kaki sisi pemukul sedikit di belakang
      _a.set(side * lebar, 0, (side === -hs ? -.07 : .09) * u * bebas).applyQuaternion(Qa);
      const ix = st.x + _a.x + st.vx * .1, iz = st.z + _a.z + st.vz * .1;
      if (f.baru) { f.x = ix; f.z = iz; f.baru = false; }
      const jauh = Math.hypot(ix - f.x, iz - f.z);
      if (f.t >= 1 && (jauh > .4 || jauh > (sp > .25 ? .1 : .045) && (!lain || lain.t >= 1 || lain.t > .55))) { f.t = 0; f.fx = f.x; f.fz = f.z; f.dur = clamp(.13 + jauh * .28, .13, .26); }
      let angkat = 0, ujung = 0;
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / f.dur); f.tx = ix; f.tz = iz;
        const k = halus(f.t); f.x = f.fx + (f.tx - f.fx) * k; f.z = f.fz + (f.tz - f.fz) * k;
        angkat = Math.sin(f.t * Math.PI) * clamp(.03 + jauh * .12, .03, .08); ujung = Math.sin(f.t * Math.PI) * .25;
      }
      const hip = R.pangkal(S.b.pa1);
      if (E.lompat > 0) { angkat += E.lompat * .82; ujung += Math.min(.7, E.lompat * 5); } // melompat: telapak ikut terangkat, ujung kaki menunjuk ke bawah
      P.an.set(f.x, S.mataKaki + angkat, f.z);
      P.pole.set(side * .35, 0, 1).applyQuaternion(Qa);
      ik(hip, P.an, S.lp, S.lt, P.pole, P.kn, P.en);
      const t1 = _a.subVectors(P.kn, hip), s1 = _b.subVectors(P.en, P.kn), h1 = _c.crossVectors(t1, s1);
      if (h1.lengthSq() < 1e-10) h1.crossVectors(P.pole, t1);
      const tt = _u1.copy(t1), ss = _f1.copy(s1), hh = _h1.copy(h1);
      R.set(S.b.pa1, arahkan(S.Fp, tt, hh, _q)); R.set(S.b.pa2, _q);
      R.set(S.b.bt1, arahkan(S.Fs, ss, hh, _q)); R.set(S.b.bt2, _q);
      rotY(base + st.yaw * .15 + side * .2, _q).multiply(_r.setFromAxisAngle(AX, ujung));
      R.set(S.b.kaki, _q); R.set(S.b.jariKaki, _q);
    }
    // 6. kepala dan mata menatap bola (dengan sedikit lambat), kedipan
    st.look.lerp(I.look, ease(dt, 12));
    const mata = R.titik(this.i.kepala, this.mataT, _a); // posisi mata menurut pose frame lalu (cukup dekat)
    _b.subVectors(st.look, mata).applyQuaternion(_q.copy(Qd).invert()).normalize();
    const yaw = clamp(Math.atan2(_b.x, _b.z) + hs * E.toleh, -1.1, 1.1), pitch = clamp(Math.asin(clamp(_b.y, -1, 1)) - .35 * st.lesu + E.pitch, -.8, .75);
    const bagi = [[this.i.leher[0], .28], [this.i.leher[1], .56], [this.i.kepala, .9]];
    for (const [bi, k] of bagi) R.set(bi, _q.copy(Qd).multiply(_r.setFromAxisAngle(AY, yaw * k)).multiply(_t.setFromAxisAngle(AX, -pitch * k)));
    const Qk = this.Qt.kepala.copy(R.Q[this.i.kepala]);
    R.set(this.i.rahang, E.rahang > 0 ? _q.copy(Qk).multiply(_r.setFromAxisAngle(AX, RAHANG * E.rahang)) : Qk);
    this.kedip -= dt; if (this.kedip < -.14) this.kedip = 1.8 + Math.random() * 3.6;
    const tutup = Math.max(this.kedip < 0 ? Math.sin(-this.kedip / .14 * Math.PI) : 0, .9 * E.sipit);
    for (const sd of ['L', 'R']) {
      const b = this.sisi[sd].b;
      R.set(b.mata, _q.copy(Qk).multiply(_r.setFromAxisAngle(AY, yaw * .1)).multiply(_t.setFromAxisAngle(AX, -pitch * .1)));
      R.set(b.kelopakA, _q.copy(Qk).multiply(_r.setFromAxisAngle(AX, .42 * tutup))); R.set(b.kelopakB, _q.copy(Qk).multiply(_r.setFromAxisAngle(AX, -.12 * tutup)));
    }
    R.selesai();
  }

  // Orang pertama: hanya lengan yang tampil. Badannya tidak digambar tetapi tetap ada: bahu menempel di bawah kepala (= kamera), dada condong ke meja,
  // dan lengan dicari dengan pemecah yang sama dengan tokoh utuh. Bila bat di luar jangkauan, badan ikut condong atau melangkah (bahu bergeser) di bawah tepi layar.
  // I: {s, hs, pusat, bn, jarak, geser, kam: posisi kamera, bawah: normal bidang tepi bawah layar (menunjuk ke dalam layar), dt,
  //     bebas: {pos, r, kepal} | null = tangan bebas menadah bola servis (kepal: kepalan selebrasi)}. Semua dalam ruang lengan (dunia / BIG).
  poseLengan(I) {
    const R = this.R, P = this.P, s = I.s, hs = I.hs, hn = hs === 1 ? 'R' : 'L', fn = hs === 1 ? 'L' : 'R', base = s === 1 ? PI : 0, dt = I.dt;
    const Q = rotY(base, this.Qt.dada);
    R.mulai(_a.set(0, -5, 0), Q);
    for (const k of this.i.tb) R.set(k, Q);
    const fp = this.fp || (this.fp = {L: {sh: V(), baru: true}, R: {sh: V(), baru: true}});
    const satu = (sd, T, sx, out) => { // sx: arah x dunia sisi lengan ini
      const S = this.sisi[sd], b = S.b, f = fp[sd], maxR = S.la + S.lb;
      // tulang selangka dilepas dari badan dan ditaruh supaya pangkal lengan atas ada di titik bahu
      const taruh = sh => { _b.subVectors(R.kepala[b.la1], R.kepala[b.kl]).applyQuaternion(Q); R.lekat(b.bh); R.taruh(b.kl, _c.copy(sh).sub(_b)); R.set(b.kl, Q); R.set(b.bh, Q); };
      taruh(f.sh);
      this.siapRaih(sd, T, Q); this._psi(this.ls[sd].psi + (T.geser || 0)); // pergelangan menurut putaran bilah frame lalu
      // Siku ditaruh di bawah-samping tangan menurut arah lengan bawah yang khas, bahu di belakang-bawahnya dan selalu di bawah tepi layar.
      // Pemecah lalu mencari sikap yang sendinya sah dari bahu itu, jadi hasilnya bisa sedikit bergeser dari arah khas tadi.
      const W = L.W, sh = P.sh.copy(W).addScaledVector(T.fp.f, -S.lb).addScaledVector(_d.set(sx * FP.la[0], FP.la[1], -s * FP.la[2]).normalize(), -S.la);
      const di = _a.subVectors(sh, I.kam).dot(I.bawah) + FP.turun; if (di > 0) sh.addScaledVector(I.bawah, -di);
      const jauh = _a.subVectors(W, sh).length(); // bahu terdorong terlalu jauh (bat tinggi sekali): naik lagi ke arah tangan
      if (jauh > maxR * .95) sh.addScaledVector(_a, 1 - maxR * .95 / jauh);
      if (f.baru || !(dt > 0)) f.sh.copy(sh); else f.sh.lerp(sh, ease(dt, 14));
      f.baru = false;
      taruh(f.sh);
      this.raih(sd, T, Q, dt, out);
      this.lengan(sd, P.el, P.en, out, this.pas[sd]);
      // sambungan ke badan: tulang selangka (pemegang cincin ujung tabung, lihat tokoh.js) pindah ke bahu badan di bawah-samping kamera, di luar layar;
      // cincinnya menghadap balik ke potongan lengan. Tulang bahu dilepas dulu supaya lengannya sendiri tidak ikut pindah
      const pt = this.tokoh.ujung && this.tokoh.ujung[sd];
      if (pt) {
        const cA = R.titik(b.la1, pt, _w1), D = _w2.set(sx * FP.badan[0], FP.badan[1], s * FP.badan[2]).multiplyScalar(this.u).add(I.kam).sub(cA);
        const pj = D.length() || 1e-6; D.divideScalar(pj);
        _s1.copy(S.u0).applyQuaternion(R.Q[b.la1]).negate(); // arah potongan menghadap (siku -> bahu)
        const Qk = this.Qt.c.setFromUnitVectors(_s1, D).multiply(R.Q[b.la1]);
        _c.copy(pt).sub(R.kepala[b.kl]).applyQuaternion(Qk); _b.copy(cA).addScaledVector(D, Math.max(pj, .06 * this.u)).sub(_c);
        _s1.copy(R.X[b.bh]); R.taruh(b.kl, _b); R.set(b.kl, Qk); R.taruh(b.bh, _s1);
      }
    };
    const Th = this.Th; Th.C.copy(I.pusat); Th.bn.copy(I.bn); Th.jarak = I.jarak; Th.geser = I.geser || 0; Th.badan = null;
    // arah lengan bawah yang khas dilihat dari mata pemain: forehand hampir tegak dari bawah, backhand menyilang dari sisi tangan pemukul
    const tb = I.balik || 0, A = FP.lb[0], B2 = FP.lb[1], fpH = this.fpH || (this.fpH = {f: V(), w: 0}), fpB = this.fpB || (this.fpB = {f: V(), w: 0});
    fp.pg = (fp.pg || 0) + ((I.bebas ? 1 : 0) - (fp.pg || 0)) * (dt > 0 ? ease(dt, 8) : 0); // memegang bola servis: lengan pemukul masuk dari sisinya sendiri, tidak menyilang lengan bebas
    const fx = A[0] + (B2[0] - A[0]) * tb;
    fpH.f.set(s * hs * (fx > 0 ? fx * (1 - .8 * fp.pg) : fx), A[1] + (B2[1] - A[1]) * tb, -s * (A[2] + (B2[2] - A[2]) * tb)).normalize(); fpH.w = FP.w;
    Th.fp = fpH; Th.wpsi = FP.wm; Th.psi0 = (FP.miring[0] * (1 - .8 * fp.pg) * (1 - tb) + FP.miring[1] * tb) * s * hs * I.bn.z; // ujung bilah condong ke luar (forehand) / ke dalam (backhand)
    satu(hn, Th, s * hs, this.Qt.tangan);
    this.jari(hn, this.Qt.tangan, this.genggaman(hn, I.jarak), dt);
    if (I.bebas) {
      const Sf = this.sisi[fn], B = I.bebas, Tb = this.Tb;
      if (!this.bebasLalu) { this.ls[fn].baru = true; fp[fn].baru = true; }
      Tb.C.set(B.pos.x, B.pos.y - (B.r || BR) * 1.05, B.pos.z); Tb.jarak = 0; Tb.tel = Sf.kDatar; Tb.badan = null;
      if (B.kepal) Tb.bn.set(s * hs * .35, .2, s).normalize(); else Tb.bn.set(s * hs * .28, 1, s * .12).normalize(); // kepalan selebrasi: telapak menghadap pemain; bola servis: telapak ke atas
      fpB.f.set(s * hs * -FP.bebas[0], FP.bebas[1], -s * FP.bebas[2]).normalize(); fpB.w = FP.w * 2.5; Tb.fp = fpB; Tb.wpsi = 0; // telapak sedikit miring ke dalam: tidak perlu memutar lengan bawah sampai habis
      satu(fn, Tb, -s * hs, this.Qt.tbebas);
      this.jari(fn, this.Qt.tbebas, B.kepal ? JARI.kepal : JARI.datar, dt);
    }
    this.bebasLalu = !!I.bebas;
    R.selesai();
  }
}
