// Genggaman bat (shakehand), dihitung dari bentuk tangan dan bentuk bat: tidak ada sudut jari yang ditulis tangan.
// Tiap jari mulai dari terbuka lalu ditutup sampai kulitnya menyentuh bat; yang menghentikan sebuah ruas adalah sentuhan itu, jadi jari tidak
// pernah masuk ke dalam bilah atau gagang. Telunjuk berhenti di karet backhand, tiga jari melingkari gagang sampai ujungnya menekan sisi forehand,
// dan jempol dicari supaya bantalannya menempel di sisi forehand dekat leher. Dihitung sekali per tangan (tangan diam terhadap bat).
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q4 = () => new THREE.Quaternion();
const _q = Q4(), _r = Q4(), _v = V(), _x = V(), _d = V();
const BUKA = [-.3, -.15, -.1], BATAS = [1.45, 1.75, 1.1]; // lengkung awal (jari terbuka) dan lengkung terbesar tiap ruas [pangkal, tengah, ujung], radian dari pose diam
const TELUNJUK = {buka: [-.35, -.2, -.15], batas: [.6, .5, .4], sebar: -.15}; // telunjuk hampir lurus, sedikit merapat ke jari tengah: rebah di tepi bawah karet
const SINERGI = [1, 1.1, .7]; // jari menutup serempak dulu (seperti mengepal), baru tiap ruas dirapatkan sendiri-sendiri
const TEKAN = -.001, LANGKAH = .025; // kulit boleh tertekan 1 mm ke bat (daging jari memang pipih saat menggenggam); langkah menutup (radian)
const IBU = {sasaran: [.014, -.062], putar: [.5, .5, .4], langkah: [.125, .125, .2], batas: [.7, .9]}; // jempol: sasaran bantalan di bat [ke sisi jempol, sepanjang gagang] (m)

// Titik kulit tiap ruas jari, relatif pangkal ruasnya di pose diam: titik yang paling terikat ke tulang itu.
export function kulitJari(R, S, mesh) {
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  if (!pos || !si || !sw) return null;
  const peta = new Map(), out = S.jari.map(f => f.map(() => []));
  S.jari.forEach((f, a) => f.forEach((b, j) => peta.set(b, out[a][j])));
  for (let i = 0; i < pos.count; i++) {
    let bi = 0, bw = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
    const l = peta.get(bi); if (l) l.push(V().fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix).sub(R.kepala[bi]));
  }
  if (!out.every(f => f.every(l => l.length))) return null;
  // sebagian titik saja (tiap ketiga) untuk memilih di antara banyak kemungkinan; penutupan akhir tetap memakai semua titik
  return {semua: out, jarang: out.map(f => f.map(l => l.filter((_, i) => i % 3 === 0)))};
}

// Jarak terkecil kulit jari f ke bat (negatif = menembus) untuk ruas >= j0. Pangkal jari diputar qd, ruas ditekuk c. di: titik kulit terdekat, koordinat bat.
function jarak(R, S, kulit, B, f, qd, c, j0, di) {
  const K = R.kepala, b = S.jari[f]; let sum = 0, min = 1e9; _x.copy(K[b[0]]);
  for (let j = 0; j < 3; j++) {
    sum += c[j]; _q.copy(qd).multiply(_r.setFromAxisAngle(S.sumbuJari[f], sum));
    if (j >= j0) for (const p of kulit[f][j]) {
      _v.copy(p).applyQuaternion(_q).add(_x).sub(B.C);
      const x = _v.dot(B.bx) / B.skala, y = _v.dot(B.g0) / B.skala, z = _v.dot(B.n) / B.skala, d = B.sdf(x, y, z) * B.skala;
      if (d < min) { min = d; if (di) di.set(x, y, z); }
    }
    if (j < 2) _x.add(_d.subVectors(K[b[j + 1]], K[b[j]]).applyQuaternion(_q));
  }
  return min;
}
// tutup ruas j (dan hanya itu) sampai kulit ruas itu atau ruas di ujungnya menyentuh bat
function rapatkan(R, S, kulit, B, f, qd, c, j, batas) {
  while (c[j] < batas) { c[j] += LANGKAH; if (jarak(R, S, kulit, B, f, qd, c, j) < TEKAN) { c[j] -= LANGKAH; break; } }
}
function tutup(R, S, kulit, B, f, qd, mulai, batas, sinergi) {
  const c = mulai.slice();
  if (sinergi) for (;;) {
    const d = c.map((v, j) => Math.min(batas[j], v + LANGKAH * SINERGI[j]));
    if (d.every((v, j) => v === c[j]) || jarak(R, S, kulit, B, f, qd, d, 0) < TEKAN) break;
    for (let j = 0; j < 3; j++) c[j] = d[j];
  }
  for (let j = 0; j < 3; j++) rapatkan(R, S, kulit, B, f, qd, c, j, batas[j]);
  return c;
}

// R: rangka, S: sisi tangan (lihat Gerak), kulit: hasil kulitJari, B: bat di pose diam tangan {C: pusat bilah, g0: gagang -> ujung, n: muka forehand,
// bx: g0 x n, skala, sdf(x, y, z): jarak bertanda ke bat ukuran asli}. Hasil: bentuk jari untuk Gerak.jari(), plus jarak ujung tiap jari ke bat (m).
export function rancangGenggam(R, S, kulit, B) {
  const sg = S.sg, di = V(), bentuk = {j: [], ibu: [0, 0, 0], rapat: 1, sebar: [], ibuQ: Q4(), ujung: []}, K = kulit.jarang, KS = kulit.semua;
  for (let f = 1; f < 5; f++) {
    const buka = f === 1 ? TELUNJUK.buka : BUKA, batas = f === 1 ? TELUNJUK.batas : BATAS, qd = Q4(); let best = null;
    // jari pembungkus boleh sedikit merapat ke arah jempol (jari yang mengepal memang mengumpul), dan dicoba dua cara menutup
    for (const ds of (f === 1 ? [TELUNJUK.sebar] : [0, .12, .24])) for (const sinergi of (f === 1 ? [false] : [true, false])) {
      qd.setFromAxisAngle(S.n0, -S.rapat[f] + sg * ds);
      const c = tutup(R, S, K, B, f, qd, buka, batas, sinergi), d = jarak(R, S, K, B, f, qd, c, 2, di);
      // yang menang: ujung jari menempel, di sisi forehand gagang; bila sama, yang menutup serempak dan tidak digeser
      const nilai = Math.max(d, 0) * 1000 + 2 * Math.abs(ds) + (f > 1 && di.z < .004 ? 4 : 0) + (sinergi ? 0 : 1);
      if (!best || nilai < best.nilai) best = {nilai, ds, sinergi};
    }
    qd.setFromAxisAngle(S.n0, -S.rapat[f] + sg * best.ds);
    const c = tutup(R, S, KS, B, f, qd, buka, batas, best.sinergi);
    bentuk.j.push(c); bentuk.sebar.push(best.ds); bentuk.ujung.push(jarak(R, S, KS, B, f, qd, c, 2));
  }
  // jempol: pangkalnya (sendi pelana) boleh berputar ke segala arah; dua ruas ujungnya ditekuk sampai menempel. Dicari kasar dulu, lalu halus di sekitarnya
  const ax = V(), P = IBU.putar, H = IBU.langkah, qd = Q4(), calon = []; let best = null;
  const putar = (da, dl, dn) => { ax.set(0, 0, 0).addScaledVector(S.a0, da).addScaledVector(S.li0, dl).addScaledVector(S.n0, dn); const an = ax.length(); if (an > 1e-6) qd.setFromAxisAngle(ax.normalize(), sg * an); else qd.identity(); return an; };
  const tekuk = (kul, c) => { rapatkan(R, S, kul, B, 0, qd, c, 1, IBU.batas[0]); rapatkan(R, S, kul, B, 0, qd, c, 2, IBU.batas[1]); return c; };
  const coba = (da, dl, dn) => {
    const an = putar(da, dl, dn), c = [0, -.3, -.3]; if (jarak(R, S, K, B, 0, qd, c, 0) < TEKAN) return;
    const d = jarak(R, S, K, B, 0, qd, tekuk(K, c), 2, di); if (di.z < 0) return; // harus di sisi forehand
    const nilai = 3000 * Math.max(d, 0) + 400 * Math.hypot(di.x + sg * IBU.sasaran[0], di.y - IBU.sasaran[1]) + 6 * an + 2 * Math.abs(c[1]) + 2 * Math.abs(c[2] - .2);
    calon.push({nilai, p: [da, dl, dn]}); if (!best || nilai < best.nilai) best = calon[calon.length - 1];
  };
  for (let da = -P[0]; da <= P[0] + 1e-9; da += 2 * H[0]) for (let dl = -P[1]; dl <= P[1] + 1e-9; dl += 2 * H[1]) for (let dn = -P[2]; dn <= P[2] + 1e-9; dn += 2 * H[2]) coba(da, dl, dn);
  if (best) { const p = best.p; for (const a of [-1, 0, 1]) for (const l of [-1, 0, 1]) for (const n of [-1, 0, 1]) if (a || l || n) coba(p[0] + a * H[0], p[1] + l * H[1], p[2] + n * H[2]); }
  // penutupan akhir dengan semua titik kulit; calon yang ternyata menembus dilewati
  best = null; calon.sort((a, b) => a.nilai - b.nilai);
  for (const k of calon) {
    putar(...k.p); const c = [0, -.3, -.3]; if (jarak(R, S, KS, B, 0, qd, c, 0) < TEKAN) continue;
    bentuk.ibu = tekuk(KS, c); bentuk.ibuQ.copy(qd); bentuk.ujung.unshift(jarak(R, S, KS, B, 0, qd, c, 2)); best = k; break;
  }
  if (!best) bentuk.ujung.unshift(NaN); // tidak ada sikap jempol yang bebas tembus: jempol dibiarkan di pose diamnya
  return bentuk;
}
