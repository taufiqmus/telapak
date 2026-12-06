// Gerak tokoh: dari posisi bat (dan bola) ke pose seluruh rangka. Tanpa klip animasi: semuanya dihitung tiap frame.
// - Kaki: badan mengejar titik di belakang bat (pegas teredam), telapak kaki menapak dan melangkah bergantian (tidak meluncur).
// - Badan: kuda-kuda atletis, jongkok untuk bola rendah, condong saat menjangkau, pinggang-bahu memutar ke arah bat.
// - Lengan pemukul: tangan menggenggam gagang secara shakehand (orientasi tangan dari bilah), lalu siku dicari di lingkaran bahu-pergelangan
//   yang paling nyaman: pergelangan dalam batas sendinya, siku di bawah bahu dan di luar badan.
// - Lengan bebas: santai di depan pinggang dengan pergelangan lurus, memegang dan melempar bola servis, mengepal saat menang poin.
// - Kepala dan mata menatap bola, berkedip, bernapas.
// Sumbu tokoh di pose diam: +y atas, +z depan, +x kiri tokoh. Rotasi dunia tulang = putaran dari pose diam (lihat Rangka di tokoh.js).
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import {TL, BR, clamp} from './physics.js';

const V = () => new THREE.Vector3(), Q4 = () => new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _q = Q4(), _r = Q4(), _t = Q4();
const _u1 = V(), _f1 = V(), _h1 = V(), _w1 = V(), _w2 = V(), _s1 = V(); // sementara milik lengan() dan kaki
const ease = (dt, k) => 1 - Math.exp(-k * dt);
const halus = t => t * t * (3 - 2 * t);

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
export const JARI = {
  // shakehand: tiga jari melingkari gagang, telunjuk lurus menempel di karet backhand, jempol menempel di karet forehand
  genggam: {j: [[.12, .16, .1], [1.3, 1.35, .55], [1.35, 1.4, .6], [1.35, 1.4, .65]], ibu: [.3, .1, .05], rapat: 1, telunjuk: .3},
  santai: {j: [[.38, .5, .3], [.46, .58, .34], [.54, .64, .38], [.6, .68, .4]], ibu: [.22, .2, .15], rapat: .8},
  kepal: {j: [[1.35, 1.6, 1], [1.4, 1.65, 1], [1.4, 1.65, 1], [1.4, 1.6, 1]], ibu: [.5, .5, .5], rapat: 1},
  datar: {j: [[.08, .1, .06], [.08, .1, .06], [.1, .1, .06], [.12, .12, .08]], ibu: [.05, .05, .05], rapat: .9}
};
// batas nyaman pergelangan (radian): tekuk ke punggung tangan (+) / ke telapak (-), dan miring ke kelingking (+) / ke jempol (-)
const PGL = {eks: [-.6, .95], uln: [-.25, .62]};
const luar = (v, lo, hi) => v < lo ? lo - v : v > hi ? v - hi : 0;

export class Gerak {
  constructor(tokoh) {
    const R = this.R = tokoh.rangka, K = R.kepala, E = R.ekor, i = n => R.idx[n];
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
      // genggaman shakehand: bilah keluar di antara jempol dan telunjuk, hampir sejajar garis buku jari, sedikit condong ke arah jari
      const g0 = V().copy(li).multiplyScalar(.85).addScaledVector(a0, .53).normalize();
      const telapak = V().copy(W).addScaledVector(a0, .06 * this.u).addScaledVector(n0, .027 * this.u); // pusat genggaman: sumbu gagang di tengah telapak
      // sudut tiap jari terhadap arah tangan di bidang telapak (jari merenggang di pose diam): dipakai untuk merapatkan jari
      const rapat = jari.map((f, k) => { if (k === 0) return 0; const d = V().subVectors(E[f[0]], K[f[0]]); d.addScaledVector(n0, -d.dot(n0)).normalize(); return Math.atan2(V().crossVectors(a0, d).dot(n0), a0.dot(d)); });
      const sumbuJari = jari.map((f, k) => k === 0
        ? V().subVectors(E[f[1]], K[f[0]]).normalize().cross(V().copy(n0).multiplyScalar(.75).addScaledVector(li, -.65)).normalize() // jempol menekuk melintang telapak
        : V().subVectors(E[f[0]], K[f[0]]).normalize().cross(n0).normalize());
      const t0 = V().subVectors(Kn, H), s0 = V().subVectors(An, Kn);
      this.sisi[s] = {sg, b: {kl: b('clavicle'), bh: b('shoulder01'), la1: b('upperarm01'), la2: b('upperarm02'), lb1: b('lowerarm01'), lb2: b('lowerarm02'), pt: b('wrist'),
          pa1: b('upperleg01'), pa2: b('upperleg02'), bt1: b('lowerleg01'), bt2: b('lowerleg02'), kaki: b('foot'), jariKaki: b('toe1-1'),
          mata: b('eye'), kelopakA: b('orbicularis03'), kelopakB: b('orbicularis04')},
        jari, sumbuJari, rapat, li0: li.clone(), la: u0.length(), lb: f0.length(), u0: u0.clone().normalize(), f0: f0.clone().normalize(),
        Fu: basis(u0, h0, Q4()).invert(), Ff: basis(f0, h0, Q4()).invert(), Ftangan: basis(g0, n0, Q4()).invert(), Fdatar: basis(a0, n0, Q4()).invert(),
        a0, n0, telapak: telapak.sub(W), // relatif pergelangan
        lp: t0.length(), lt: s0.length(), t0: t0.clone().normalize(), s0: s0.clone().normalize(),
        Fp: basis(t0, AX, Q4()).invert(), Fs: basis(s0, AX, Q4()).invert(), mataKaki: An.y, pinggulX: H.x, kakiX: An.x, kakiZ: An.z - K[0].z};
    }
    this.H0 = K[0].y; this.akar0 = K[0].clone();
    this.mataT = V().addVectors(K[i('eye.L')], K[i('eye.R')]).multiplyScalar(.5); // titik tengah mata (pose diam)
    this.st = null; this.kedip = 2 + Math.random() * 3; this.t = Math.random() * 10;
    this.P = {sh: V(), el: V(), en: V(), w: V(), pole: V(), hip: V(), kn: V(), an: V(), tgt: V(), d: V(), bu: V(), bn: V(), ta: V(), tl: V(), tn: V(), ba: V(), bd: V(), maju: V()};
    this.Qt = {akar: Q4(), dada: Q4(), tangan: Q4(), tbebas: Q4(), a: Q4(), b: Q4(), c: Q4(), kepala: Q4()};
    this.jariNow = {L: {...JSON.parse(JSON.stringify(JARI.santai)), telunjuk: 0}, R: {...JSON.parse(JSON.stringify(JARI.santai)), telunjuk: 0}};
    this.putar = {L: 0, R: 0}; // sudut putar siku tiap lengan (dihaluskan)
  }

  // jari: kejar bentuk tujuan pelan-pelan, lalu putar tiap ruas mengelilingi sumbu tekuknya
  jari(s, Qtangan, bentuk, dt) {
    const S = this.sisi[s], R = this.R, now = this.jariNow[s], k = ease(dt, 14);
    now.rapat += ((bentuk.rapat ?? 0) - now.rapat) * k; now.telunjuk += ((bentuk.telunjuk || 0) - now.telunjuk) * k; // telunjuk: dibuka ke arah jempol (menempel di karet)
    for (let f = 0; f < 5; f++) {
      const tgt = f === 0 ? bentuk.ibu : bentuk.j[f - 1], cur = f === 0 ? now.ibu : now.j[f - 1];
      _t.copy(Qtangan); if (f) _t.multiply(_r.setFromAxisAngle(S.n0, -S.rapat[f] * now.rapat + (f === 1 ? S.sg * now.telunjuk : 0)));
      let sum = 0;
      for (let j = 0; j < 3; j++) {
        cur[j] += (tgt[j] - cur[j]) * k; sum += cur[j];
        R.set(S.jari[f][j], _q.copy(_t).multiply(_r.setFromAxisAngle(S.sumbuJari[f], sum)));
      }
    }
  }

  // Lengan dengan siku di El dan pergelangan ke arah W, orientasi tangan Qh. Tulang lengan atas dan bawah dibagi dua supaya puntiran tersebar.
  lengan(s, El, W, Qh) {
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
    R.set(b.lb2, _q.copy(Qf).multiply(_t)); R.set(b.pt, Qh);
  }

  // Tangan menggenggam gagang: bu = arah gagang -> ujung bilah, bn = arah telapak (sisi forehand). Hasil: pergelangan di P.w, orientasi di Qt.tangan.
  genggam(s, gp, bu, bn) {
    const S = this.sisi[s];
    arahkan(S.Ftangan, bu, bn, this.Qt.tangan);
    return this.P.w.copy(S.telapak).applyQuaternion(this.Qt.tangan).negate().add(gp);
  }
  // sumbu tangan di dunia: arah jari, arah kelingking -> telunjuk, arah telapak
  sumbuTangan(s, Qh) { const S = this.sisi[s], P = this.P; P.ta.copy(S.a0).applyQuaternion(Qh); P.tl.copy(S.li0).applyQuaternion(Qh); P.tn.copy(S.n0).applyQuaternion(Qh); }
  // sudut pergelangan untuk lengan bawah berarah f (satuan, siku -> pergelangan); sumbuTangan() harus sudah dipanggil
  pergelangan(f) { const P = this.P; return [Math.asin(clamp(f.dot(P.tn), -1, 1)), Math.atan2(f.dot(P.tl), f.dot(P.ta))]; }

  // Siku: titik di lingkaran mengelilingi garis bahu-pergelangan. Dipilih yang paling nyaman: pergelangan dalam batas sendinya,
  // siku di bawah bahu dan tidak menembus badan, dan tidak melompat dari frame sebelumnya. Hasil di P.el, pergelangan terjangkau di P.en.
  siku(s, W, Qh, dt, badan) {
    const S = this.sisi[s], R = this.R, P = this.P, sh = R.pangkal(S.b.la1), a = S.la, b = S.lb;
    const L = _d.subVectors(W, sh).length() || 1e-6, d = clamp(L, Math.abs(a - b) * 1.02 + 1e-4, (a + b) * .999);
    _d.divideScalar(L);
    const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), rr = a * Math.sqrt(1 - ca * ca);
    P.en.copy(sh).addScaledVector(_d, d);
    const C = _s1.copy(sh).addScaledVector(_d, a * ca);
    // e1 = arah "bawah" tegak lurus garis bahu-pergelangan, e2 melengkapi
    const e1 = _a.set(0, -1, 0).addScaledVector(_d, _d.y); if (e1.lengthSq() < 1e-6) e1.set(0, 0, 1).addScaledVector(_d, -_d.z); e1.normalize();
    const e2 = _b.crossVectors(_d, e1);
    this.sumbuTangan(s, Qh);
    const nilai = ph => {
      const E = _c.copy(C).addScaledVector(e1, rr * Math.cos(ph)).addScaledVector(e2, rr * Math.sin(ph));
      const f = _e.subVectors(P.en, E).normalize(), [eks, uln] = this.pergelangan(f);
      let c = 6 * (luar(eks, PGL.eks[0], PGL.eks[1]) ** 2 + luar(uln, PGL.uln[0], PGL.uln[1]) ** 2) + .22 * ((eks - .2) ** 2 + (uln - .25) ** 2);
      c += 9 * Math.max(0, E.y - sh.y + .1) ** 2 + .1 * (1 - Math.cos(ph)); // siku di bawah bahu; sedikit condong menggantung
      if (badan) c += 5 * Math.max(0, -f.dot(badan.maju) - .15) ** 2; // lengan bawah jangan menunjuk ke belakang (siku menonjol ke depan): tangan dekat badan = siku ke belakang
      if (badan) { // jarak siku ke ruas badan (pinggul -> pangkal leher)
        const t = clamp(_f1.subVectors(E, badan.a).dot(badan.d) / badan.l2), jr = _f1.addScaledVector(badan.d, -t).length();
        c += 14 * Math.max(0, badan.r - jr) ** 2;
      }
      const dp = ph - this.putar[s];
      return c + .12 * (1 - Math.cos(dp));
    };
    let best = 0, cb = 1e9;
    for (let i = 0; i < 24; i++) { const ph = -Math.PI + i * Math.PI / 12, c = nilai(ph); if (c < cb) { cb = c; best = ph; } }
    for (let st = Math.PI / 24, k = 0; k < 3; k++, st /= 2) for (const ph of [best - st, best + st]) { const c = nilai(ph); if (c < cb) { cb = c; best = ph; } }
    let dp = best - this.putar[s]; dp -= Math.round(dp / (2 * Math.PI)) * 2 * Math.PI;
    const ph = this.putar[s] += dp * (dt > 0 ? ease(dt, 16) : 1);
    P.el.copy(C).addScaledVector(e1, rr * Math.cos(ph)).addScaledVector(e2, rr * Math.sin(ph));
    return P.el;
  }

  // Satu frame. I: {s: +1 sisi h / -1 sisi g, hs: +1 kanan / -1 kidal, gp: titik genggam, bu, bn: arah bilah dan telapak, bh: backhand,
  //   e: geseran kepala, look: titik yang ditatap, play, dt, bola: {pos, pegang, lempar} saat servis sisi ini, menang: -1|0|1 (reaksi poin), t: detik}
  pose(I) {
    const R = this.R, P = this.P, u = this.u, s = I.s, hs = I.hs, dt = I.dt, base = s === 1 ? Math.PI : 0, hand = I.gp;
    const st = this.st || (this.st = {x: hand.x, z: s * (TL / 2 + .8), vx: 0, vz: 0, lean: .3, yaw: 0, hip: this.H0 * .9, roll: 0, napas: 0, pump: 0, lesu: 0, bx: 0, by: 0, bz: 0,
      kaki: {L: null, R: null}, look: V().copy(I.look), tinju: 0});
    this.t += dt;
    // 1. badan mengejar titik di belakang bat (pegas teredam kritis = langkah dengan sedikit lambat, seperti footwork)
    let tx = hand.x - s * hs * (I.bh ? -.12 : .3) * u, tz = s * clamp(s * hand.z + (I.bh ? .3 : .3) * u, TL / 2 + .3, TL / 2 + 1.4);
    if (I.bola && I.bola.pegang) { tx += (I.bola.pos.x + s * hs * .16 - tx) * .6; tz = s * clamp(s * I.bola.pos.z + .44 * u, TL / 2 + .25, TL / 2 + 1.4); } // servis: badan mendekat ke bola di tangan bebas
    const w = 8;
    st.vx += (w * w * (tx - st.x) - 2 * w * st.vx) * dt; st.vz += (w * w * (tz - st.z) - 2 * w * st.vz) * dt;
    st.x += st.vx * dt; st.z += st.vz * dt;
    // 2. jongkok untuk bola rendah, condong saat menjangkau, putar pinggang-bahu ke arah bat
    const rx = (hand.x - st.x) * s, fz = -(hand.z - st.z) * s; // bat relatif badan: kanan pemain, ke depan
    const low = clamp((1.02 - hand.y) / .4), far = clamp((fz - .35) / .5), sp = Math.hypot(st.vx, st.vz);
    const bob = I.play ? .01 * Math.sin(this.t * 9) : .004 * Math.sin(this.t * 1.7);
    st.pump += ((I.menang > 0 ? 1 : 0) - st.pump) * ease(dt, I.menang > 0 ? 9 : 4); st.lesu += ((I.menang < 0 ? 1 : 0) - st.lesu) * ease(dt, 4);
    st.hip += (this.H0 * (.87 - .08 * low - .02 * clamp(sp / 2) + .05 * st.pump + .03 * st.lesu) + Math.min(0, I.e.y) * .6 + bob - st.hip) * ease(dt, 10);
    st.lean += (.32 + .24 * far + .22 * low - .14 * st.pump + .1 * st.lesu - st.lean) * ease(dt, 10);
    st.yaw += (clamp(-Math.atan2(rx, Math.max(.1, fz)) * .75, -1, 1) - st.yaw) * ease(dt, 16); // + = putar ke kiri pemain
    st.roll += (clamp(rx * .32, -.24, .24) * (.35 + .65 * low) - st.roll) * ease(dt, 10);
    const napas = Math.sin(this.t * (I.play ? 3.2 : 1.9)) * .012;
    const tubuh = () => {
      const Qa = this.Qt.akar;
      rotY(base + st.yaw * .35, Qa);
      P.d.set(this.akar0.x, 0, this.akar0.z).applyQuaternion(Qa); // pangkal tulang akar sedikit di belakang garis badan
      R.mulai(P.tgt.set(st.x + P.d.x, st.hip, st.z + P.d.z), _q.copy(Qa).multiply(_r.setFromAxisAngle(AX, st.lean * .32)));
      const fy = [.12, .32, .58, .82, 1], fl = [.45, .6, .76, .9, 1];
      for (let k = 0; k < 5; k++) {
        rotY(base + st.yaw * (.35 + .65 * fy[k]), _q).multiply(_r.setFromAxisAngle(AX, st.lean * fl[k] + (k > 2 ? napas : 0))).multiply(_t.setFromAxisAngle(AZ, st.roll * fl[k]));
        R.set(this.i.tb[k], _q);
      }
      this.Qt.dada.copy(R.Q[this.i.tb[4]]);
    };
    tubuh();
    // 3. lengan pemukul: bat di luar jangkauan = badan digeser sampai tangan sampai, jadi lengan tidak meregang
    const hn = hs === 1 ? 'R' : 'L', fn = hs === 1 ? 'L' : 'R', Sh = this.sisi[hn], Sf = this.sisi[fn];
    const bahu = sd => { // bahu ikut terangkat dan maju sedikit ke arah tangan
      const S = this.sisi[sd]; R.set(S.b.kl, this.Qt.dada); R.set(S.b.bh, this.Qt.dada);
    };
    bahu(hn);
    const W = _w1.copy(this.genggam(hn, hand, I.bu, I.bn)), Qh = this.Qt.tangan;
    let sh = R.pangkal(Sh.b.la1);
    const dx = W.x - sh.x, dy = W.y - sh.y, dz = W.z - sh.z, hz = Math.hypot(dx, dz) || 1e-6, max = (Sh.la + Sh.lb) * .92;
    if (Math.hypot(hz, dy) > max) {
      const m = hz - Math.sqrt(Math.max(0, max * max - dy * dy));
      st.x += dx / hz * m; st.z += dz / hz * m; tubuh(); bahu(hn);
    }
    const tb = this.i.tb, bd = P.bd, ba = P.ba.copy(R.X[tb[1]]); // ruas badan untuk menjaga siku tidak menembus dada
    bd.subVectors(R.pangkal(this.i.leher[0]), ba);
    const badan = {a: ba, d: bd, l2: bd.lengthSq() || 1, r: .17 * u, maju: P.maju.set(0, 0, 1).applyQuaternion(this.Qt.akar)};
    this.lengan(hn, this.siku(hn, W, Qh, dt, badan), P.en, Qh);
    this.jari(hn, Qh, JARI.genggam, dt);
    // 4. lengan bebas: santai di depan pinggang sebagai penyeimbang; saat servis memegang lalu melempar bola; mengepal saat menang poin
    bahu(fn);
    const Qb = this.Qt.tbebas, B = I.bola;
    let bentuk = JARI.santai;
    const Wb = P.tgt;
    st.tinju += ((st.pump > .3 ? 1 : 0) - st.tinju) * ease(dt, 10);
    if (B && B.pegang) { // telapak terbuka menghadap atas di bawah bola
      _a.set(0, 0, 1).applyQuaternion(rotY(base - hs * .5, _q)); arahkan(Sf.Fdatar, _a, AY, _t);
      st.bx = B.pos.x; st.by = B.pos.y; st.bz = B.pos.z; st.angkat = 0;
      Wb.copy(Sf.telapak).addScaledVector(Sf.n0, -.03 * u).applyQuaternion(_t).negate().add(_b.set(B.pos.x, B.pos.y - (B.r || BR) * 1.05, B.pos.z));
      Qb.slerp(_t, ease(dt, 18)); bentuk = JARI.datar;
      this.lengan(fn, this.siku(fn, _w2.copy(Wb), Qb, dt, badan), P.en, Qb);
    } else {
      // posisi istirahat: siku menggantung di samping badan, lengan bawah ke depan, tangan setinggi pinggang; ikut putaran badan
      Wb.set(hs * (.27 - .08 * st.pump) * u, -(.27 - .5 * st.pump) * u, (.2 + .02 * st.pump) * u).applyQuaternion(rotY(base + st.yaw * .6, _q)).add(R.X[tb[4]]);
      if (B && B.lempar && st.angkat !== undefined) { // ikut naik sebentar setelah melepas bola, lalu turun
        st.angkat = Math.min(1, (st.angkat || 0) + dt * 3.2);
        const k = Math.sin(Math.min(1, st.angkat * 1.6) * Math.PI) * (1 - st.angkat * .4);
        Wb.lerp(_b.set(st.bx, st.by + .1, st.bz), clamp(k));
      }
      ik(R.pangkal(Sf.b.la1), Wb, Sf.la, Sf.lb, P.pole.set(-s * hs * .55, -1, s * .45), P.el, P.en);
      // tangan lurus dengan lengan bawah (pergelangan netral), telapak menghadap ke dalam dan sedikit ke bawah
      _s1.subVectors(P.en, P.el).normalize(); _w2.set(s * hs * .85, -.5 + .4 * st.pump, s * .2 * st.pump);
      arahkan(Sf.Fdatar, _s1, _w2, _t); Qb.slerp(_t, ease(dt, 12));
      if (st.tinju > .5) bentuk = JARI.kepal;
      this.lengan(fn, P.el, P.en, Qb);
    }
    this.jari(fn, Qb, bentuk, dt);
    // 5. kaki: kuda-kuda lebar, kaki sisi pemukul sedikit di belakang; telapak menapak dan melangkah bila badan bergeser
    const Qa = this.Qt.akar, lebar = .25 * u * (1 + .25 * low);
    for (const [sd, side] of [['R', -1], ['L', 1]]) {
      const S = this.sisi[sd], f = st.kaki[sd] || (st.kaki[sd] = {x: 0, z: 0, baru: true, t: 1, fx: 0, fz: 0, tx: 0, tz: 0, dur: .2}), lain = st.kaki[sd === 'R' ? 'L' : 'R'];
      // tempat ideal telapak: relatif badan, kaki sisi pemukul sedikit di belakang
      _a.set(side * lebar, 0, (side === -hs ? -.07 : .09) * u).applyQuaternion(Qa);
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
    const Qd = this.Qt.dada;
    const mata = R.titik(this.i.kepala, this.mataT, _a); // posisi mata menurut pose frame lalu (cukup dekat)
    _b.subVectors(st.look, mata).applyQuaternion(_q.copy(Qd).invert()).normalize();
    const yaw = clamp(Math.atan2(_b.x, _b.z), -1.1, 1.1), pitch = clamp(Math.asin(clamp(_b.y, -1, 1)) - .35 * st.lesu, -.8, .6);
    const bagi = [[this.i.leher[0], .28], [this.i.leher[1], .56], [this.i.kepala, .9]];
    for (const [bi, k] of bagi) R.set(bi, _q.copy(Qd).multiply(_r.setFromAxisAngle(AY, yaw * k)).multiply(_t.setFromAxisAngle(AX, -pitch * k)));
    const Qk = this.Qt.kepala.copy(R.Q[this.i.kepala]);
    R.set(this.i.rahang, Qk);
    this.kedip -= dt; if (this.kedip < -.14) this.kedip = 1.8 + Math.random() * 3.6;
    const tutup = this.kedip < 0 ? Math.sin(-this.kedip / .14 * Math.PI) : 0;
    for (const sd of ['L', 'R']) {
      const b = this.sisi[sd].b;
      R.set(b.mata, _q.copy(Qk).multiply(_r.setFromAxisAngle(AY, yaw * .1)).multiply(_t.setFromAxisAngle(AX, -pitch * .1)));
      R.set(b.kelopakA, _q.copy(Qk).multiply(_r.setFromAxisAngle(AX, .42 * tutup))); R.set(b.kelopakB, _q.copy(Qk).multiply(_r.setFromAxisAngle(AX, -.12 * tutup)));
    }
    R.selesai();
  }

  // Orang pertama: hanya lengan yang tampil, badan tidak ada. Lengan bawah masuk dari bawah-samping layar dengan pergelangan dalam batas sendinya,
  // lalu bahu ditaruh di belakang-bawah siku (di luar layar). I: {s, hs, gp, bu, bn, dt, bebas: {pos, r} | null = tangan bebas menadah bola servis}
  poseLengan(I) {
    const R = this.R, P = this.P, s = I.s, hs = I.hs, hn = hs === 1 ? 'R' : 'L', fn = hs === 1 ? 'L' : 'R', base = s === 1 ? Math.PI : 0;
    const Q = rotY(base, this.Qt.akar).multiply(_r.setFromAxisAngle(AX, .25));
    R.mulai(_a.set(0, -5, 0), Q);
    for (const k of this.i.tb) R.set(k, Q);
    const satu = (sd, W, Qh, sx) => { // sx: arah x dunia sisi lengan ini
      const S = this.sisi[sd], b = S.b;
      this.sumbuTangan(sd, Qh);
      const f = _s1.set(-sx * .12, .2, -s * .15).normalize(); // arah siku -> pergelangan yang diinginkan
      let [eks, uln] = this.pergelangan(f);
      eks = clamp(eks, PGL.eks[0], PGL.eks[1]); uln = clamp(uln, PGL.uln[0], PGL.uln[1]);
      f.copy(P.ta).multiplyScalar(Math.cos(uln)).addScaledVector(P.tl, Math.sin(uln)).multiplyScalar(Math.cos(eks)).addScaledVector(P.tn, Math.sin(eks)).normalize();
      P.el.copy(W).addScaledVector(f, -S.lb);
      P.sh.copy(P.el).addScaledVector(_b.set(sx * .2, -.5, s * .85).normalize(), S.la);
      _b.subVectors(R.kepala[b.la1], R.kepala[b.kl]).applyQuaternion(Q); R.taruh(b.kl, _c.copy(P.sh).sub(_b)); R.set(b.kl, Q); R.set(b.bh, Q);
      this.lengan(sd, P.el, W, Qh);
    };
    const W = _w1.copy(this.genggam(hn, I.gp, I.bu, I.bn)), Qh = this.Qt.tangan;
    satu(hn, W, Qh, s * hs);
    this.jari(hn, Qh, JARI.genggam, I.dt);
    if (I.bebas) {
      const Sf = this.sisi[fn], B = I.bebas, Qb = this.Qt.tbebas;
      _a.set(0, 0, 1).applyQuaternion(rotY(base - hs * .5, _q)); arahkan(Sf.Fdatar, _a, AY, Qb);
      _w2.copy(Sf.telapak).addScaledVector(Sf.n0, -.03 * this.u).applyQuaternion(Qb).negate().add(_b.set(B.pos.x, B.pos.y - (B.r || BR) * 1.05, B.pos.z));
      satu(fn, _w2, Qb, -s * hs);
      this.jari(fn, Qb, JARI.datar, I.dt);
    }
    R.selesai();
  }
}
