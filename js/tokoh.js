// Tokoh manusia: mesh berkulit (skinned) dari assets/tokoh, dibuat oleh tools/tokoh/buat.py dari data MakeHuman (CC0).
// Semua tokoh berbagi topologi (aset.bin); tiap tokoh hanya membawa posisi titik sendiri (<id>.bin) dan teksturnya.
// Rangka: tiap tulang tanpa rotasi di pose diam, jadi rotasi dunia tulang = putaran dari pose diam. Lihat Rangka di bawah.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const DIR = new URL('../assets/tokoh/', import.meta.url).href;
let aset = null; // {tulang, induk, bagian, tokoh, bin}
const texCache = new Map(), imgCache = new Map();

function muatAset() {
  return aset || (aset = Promise.all([fetch(DIR + 'aset.json').then(r => r.ok ? r.json() : Promise.reject(new Error('aset.json ' + r.status))),
    fetch(DIR + 'aset.bin').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('aset.bin ' + r.status)))])
    .then(([j, bin]) => ({...j, bin, idx: Object.fromEntries(j.tulang.map((n, i) => [n, i]))}))
    .catch(e => { aset = null; throw e; }));
}
const gambar = nama => { // gambar mentah (untuk digambar ke kanvas)
  if (!imgCache.has(nama)) imgCache.set(nama, new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => { imgCache.delete(nama); no(new Error('gambar ' + nama)); }; im.src = DIR + nama; }));
  return imgCache.get(nama);
};
async function tekstur(nama, warna = true) {
  const k = nama + warna;
  if (!texCache.has(k)) {
    const t = new THREE.Texture(await gambar(nama));
    t.colorSpace = warna ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; texCache.set(k, t);
  }
  return texCache.get(k);
}

// ---------- geometri ----------
const geoTopo = new Map(); // topologi bersama per bagian: uv, bobot kulit, peta las
function topologi(A, nama) {
  if (!geoTopo.has(nama)) {
    const b = A.bagian[nama], n = b.nv;
    geoTopo.set(nama, {
      uv: new THREE.BufferAttribute(new Uint16Array(A.bin, b.uv, n * 2), 2, true),
      si: new THREE.BufferAttribute(new Uint8Array(A.bin, b.si, n * 4), 4),
      sw: new THREE.BufferAttribute(new Uint8Array(A.bin, b.sw, n * 4), 4, true),
      las: new Uint16Array(A.bin, b.las, n), nlas: b.nlas, idx: {}
    });
  }
  return geoTopo.get(nama);
}
function indeks(A, nama, grup) {
  const T = topologi(A, nama), g = A.bagian[nama].grup[grup];
  return T.idx[grup] || (T.idx[grup] = new THREE.BufferAttribute(new Uint16Array(A.bin, g[0], g[1]), 1));
}
// normal halus: dijumlah per titik las (titik yang sama di dua sisi sambungan uv), lalu disalin ke titik render
function normalLas(pos, idx, las, nlas) {
  const acc = new Float32Array(nlas * 3), out = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [idx[i], idx[i + 1], idx[i + 2]]) { const w = las[k] * 3; acc[w] += nx; acc[w + 1] += ny; acc[w + 2] += nz; }
  }
  for (let i = 0; i < las.length; i++) {
    const w = las[i] * 3, l = Math.hypot(acc[w], acc[w + 1], acc[w + 2]) || 1;
    out[i * 3] = acc[w] / l; out[i * 3 + 1] = acc[w + 1] / l; out[i * 3 + 2] = acc[w + 2] / l;
  }
  return out;
}

// Kulit di balik pakaian: segitiga badan yang seluruh titiknya tertutup kain (dan jauh dari tepi kain) dibuang,
// supaya kulit tidak menembus kaus atau celana saat sendi menekuk. kain: [{pos, idx, las}] per bagian pakaian.
function saringKulit(pos, idx, kain) {
  const SEL = .035, kunci = (x, y, z) => Math.floor(x / SEL) + ',' + Math.floor(y / SEL) + ',' + Math.floor(z / SEL);
  const petak = new Map(), titik = []; // titik kain: [x, y, z, jarak ke tepi kain]
  for (const K of kain) {
    const p = K.pos, las = K.las, sisi = new Map(), dipakai = new Set();
    for (let i = 0; i < K.idx.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = K.idx[i + e], b = K.idx[i + (e + 1) % 3], la = las[a], lb = las[b], k = la < lb ? la + '_' + lb : lb + '_' + la;
      dipakai.add(a); const v = sisi.get(k); if (v) v[2]++; else sisi.set(k, [a, b, 1]);
    }
    const tepi = []; for (const [a, b, n] of sisi.values()) if (n === 1) tepi.push(a, b);
    for (const v of dipakai) {
      let d = 1e9; const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      for (const t of tepi) { const q = (x - p[t * 3]) ** 2 + (y - p[t * 3 + 1]) ** 2 + (z - p[t * 3 + 2]) ** 2; if (q < d) d = q; }
      const k = kunci(x, y, z); if (!petak.has(k)) petak.set(k, []); petak.get(k).push(titik.length); titik.push([x, y, z, Math.sqrt(d)]);
    }
  }
  const tutup = new Map(); // titik badan -> tertutup?
  const cek = v => {
    if (tutup.has(v)) return tutup.get(v);
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; let best = SEL * SEL, tepi = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const L = petak.get(kunci(x + i * SEL, y + j * SEL, z + k * SEL)); if (!L) continue;
      for (const t of L) { const c = titik[t], q = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2; if (q < best) { best = q; tepi = c[3]; } }
    }
    const r = best < SEL * SEL && tepi > .045; tutup.set(v, r); return r;
  };
  const out = [];
  for (let i = 0; i < idx.length; i += 3) if (!(cek(idx[i]) && cek(idx[i + 1]) && cek(idx[i + 2]))) out.push(idx[i], idx[i + 1], idx[i + 2]);
  return new THREE.BufferAttribute(new Uint16Array(out), 1);
}

// ---------- lengan orang pertama ----------
// Mesh lengan dipotong di pangkal lengan atas. Dua hal supaya potongannya tidak pernah terlihat:
// 1. bobot kulit ke tulang selain lengan (tulang punggung, selangka) dibuang: badan tidak digambar, jadi bobot itu hanya merobek tepi potongan;
// 2. cincin potongan diteruskan sebagai tabung ke cincin kedua yang ikut tulang selangka. Gerak.poseLengan menaruh tulang itu di bahu badan
//    (di bawah-samping kamera, di luar layar), jadi lengan selalu tersambung ke luar layar walau bat diangkat tinggi atau dijulurkan jauh.
const TULANG_LENGAN = /^(shoulder01|upperarm|lowerarm|wrist|finger)/;
function bobotLengan(A, tp) {
  if (tp.lengan) return tp.lengan;
  const ok = A.tulang.map(n => TULANG_LENGAN.test(n)), si = tp.si.array, sw = new Uint8Array(tp.sw.array);
  for (let v = 0; v < sw.length; v += 4) {
    let sum = 0; for (let k = 0; k < 4; k++) { if (!ok[si[v + k]]) sw[v + k] = 0; sum += sw[v + k]; }
    if (!sum) continue; // bukan titik lengan
    let sisa = 255, besar = v; for (let k = 0; k < 4; k++) { sw[v + k] = Math.floor(sw[v + k] * 255 / sum); sisa -= sw[v + k]; if (sw[v + k] > sw[besar]) besar = v + k; }
    sw[besar] += sisa;
  }
  return tp.lengan = new THREE.BufferAttribute(sw, 4, true);
}
// cincin tepi potongan (titik berurutan) dari segitiga grup lengan: sisi yang hanya dipakai satu segitiga
function cincinPotong(idx, las) {
  const sisi = new Map();
  for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = idx[i + e], b = idx[i + (e + 1) % 3], la = las[a], lb = las[b], k = la < lb ? la + '_' + lb : lb + '_' + la, v = sisi.get(k);
    if (v) v[2]++; else sisi.set(k, [a, b, 1]);
  }
  const lanjut = new Map(); for (const [a, b, n] of sisi.values()) if (n === 1) lanjut.set(las[a], [a, b]);
  let best = [];
  const lihat = new Set();
  for (const [a] of lanjut.values()) {
    const L = []; let c = a;
    while (!lihat.has(las[c])) { lihat.add(las[c]); L.push(c); const e = lanjut.get(las[c]); if (!e) break; c = e[1]; }
    if (L.length > best.length) best = L;
  }
  return best;
}
// tabung sambungan: cincin A = tepi potongan (bobot lengan), cincin B = salinannya (sedikit lebih lebar) yang seluruhnya ikut tulang selangka
function sambungan(A, tp, geo, sd, bahan, rangka) {
  const ring = cincinPotong(geo.index.array, tp.las), N = ring.length; if (N < 3) return null;
  const P = geo.attributes.position, uv = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, kl = A.idx['clavicle.' + sd];
  const c = new THREE.Vector3(), v = new THREE.Vector3(), pos = new Float32Array(N * 6), nor = new Float32Array(N * 6), uvs = new Float32Array(N * 4), ji = new Uint8Array(N * 8), jw = new Uint8Array(N * 8), idx = [];
  for (const r of ring) c.add(v.fromBufferAttribute(P, r)); c.divideScalar(N);
  const sumbu = new THREE.Vector3().subVectors(rangka.kepala[A.idx['upperarm01.' + sd]], rangka.kepala[A.idx['lowerarm01.' + sd]]).normalize(); // dari siku ke bahu: arah tabung menjauhi lengan
  ring.forEach((r, i) => {
    v.fromBufferAttribute(P, r); v.toArray(pos, i * 3); c.clone().addScaledVector(v.clone().sub(c), 1.15).toArray(pos, (N + i) * 3);
    v.sub(c).addScaledVector(sumbu, -v.dot(sumbu)).normalize(); v.toArray(nor, i * 3); v.toArray(nor, (N + i) * 3);
    for (const o of [i, N + i]) { uvs[o * 2] = uv.getX(r); uvs[o * 2 + 1] = uv.getY(r); }
    for (let k = 0; k < 4; k++) { ji[i * 4 + k] = si.array[r * 4 + k]; jw[i * 4 + k] = sw.array[r * 4 + k]; }
    ji[(N + i) * 4] = kl; jw[(N + i) * 4] = 255;
  });
  // arah lilitan: muka segitiga menghadap ke luar tabung
  const a0 = new THREE.Vector3().fromArray(pos, 0), a1 = new THREE.Vector3().fromArray(pos, 3), luar = new THREE.Vector3().fromArray(nor, 0);
  const balik = new THREE.Vector3().crossVectors(sumbu, a1.sub(a0)).dot(luar) < 0;
  for (let i = 0; i < N; i++) { const a = i, a2 = (i + 1) % N, b = N + i, b2 = N + a2; if (balik) idx.push(a, a2, b, a2, b2, b); else idx.push(a, b, a2, a2, b, b2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(ji, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(jw, 4, true)); g.setIndex(idx);
  const m = new THREE.SkinnedMesh(g, bahan); m.bind(rangka.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.name = 'sambung.' + sd;
  return {m, pusat: c};
}

// ---------- seragam: warna kaus digambar ke kanvas, bayangan lipatan dari peta AO pakaian ----------
const hex = c => '#' + new THREE.Color(c).getHexString();
function kanvasSeragam(ao, warna) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = hex(warna); g.fillRect(0, 0, 512, 512);
  g.globalCompositeOperation = 'multiply'; g.drawImage(ao, 0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------- rangka ----------
// Kinematika maju sederhana di ruang dunia tokoh. Q[i] = rotasi dunia tulang i (dari pose diam), X[i] = posisi pangkalnya.
// set(i, q) harus dipanggil berurutan dari induk ke anak; tulang yang tidak di-set mewarisi rotasi induknya (lihat selesai()).
export class Rangka {
  constructor(A, T) {
    this.n = A.tulang.length; this.nama = A.tulang; this.idx = A.idx; this.induk = A.induk;
    this.kepala = T.kepala.map(p => new THREE.Vector3(...p)); this.ekor = T.ekor.map(p => new THREE.Vector3(...p));
    this.Q = this.kepala.map(() => new THREE.Quaternion()); this.X = this.kepala.map(p => p.clone()); this.diset = new Uint8Array(this.n); this.lepas = new Uint8Array(this.n);
    this.bones = A.tulang.map(n => { const b = new THREE.Bone(); b.name = n; return b; });
    this.bones.forEach((b, i) => { const p = this.induk[i]; if (p >= 0) { this.bones[p].add(b); b.position.subVectors(this.kepala[i], this.kepala[p]); } else b.position.copy(this.kepala[i]); });
    this.skeleton = new THREE.Skeleton(this.bones, this.kepala.map(p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
    this.akar = this.bones[0];
  }
  mulai(pos, q) { this.diset.fill(0); this.X[0].copy(pos); this.Q[0].copy(q); this.diset[0] = 1; }
  // posisi pangkal tulang i menurut induknya (induk harus sudah final)
  pangkal(i) { const p = this.induk[i]; return this.lepas[i] ? this.X[i] : this.X[i].subVectors(this.kepala[i], this.kepala[p]).applyQuaternion(this.Q[p]).add(this.X[p]); }
  // lepaskan tulang i dari induknya dan taruh pangkalnya di titik dunia p (lengan orang pertama: bahu mengikuti kamera, bukan badan)
  taruh(i, p) { const k = this.induk[i]; this.lepas[i] = 1; this.X[i].copy(p); this.bones[i].position.copy(p).sub(this.X[k]).applyQuaternion(_q.copy(this.Q[k]).invert()); }
  // tempelkan lagi tulang yang pernah dilepas ke induknya
  lekat(i) { if (this.lepas[i]) { this.lepas[i] = 0; this.bones[i].position.subVectors(this.kepala[i], this.kepala[this.induk[i]]); } }
  set(i, q) { this.pangkal(i); this.Q[i].copy(q); this.diset[i] = 1; }
  // titik dunia dari titik pose diam p yang ikut tulang i
  titik(i, p, out) { return out.subVectors(p, this.kepala[i]).applyQuaternion(this.Q[i]).add(this.X[i]); }
  selesai() {
    const b = this.bones, q = _q;
    for (let i = 1; i < this.n; i++) {
      const p = this.induk[i];
      if (!this.diset[i]) { this.pangkal(i); this.Q[i].copy(this.Q[p]); b[i].quaternion.identity(); }
      else b[i].quaternion.copy(q.copy(this.Q[p]).invert()).multiply(this.Q[i]);
    }
    b[0].position.copy(this.X[0]); b[0].quaternion.copy(this.Q[0]);
  }
}
const _q = new THREE.Quaternion();

// ---------- tokoh ----------
// opsi: {kaus, celana: warna; kulit, rambut: pengali warna; lengan: 'L'|'R' = hanya lengan itu (orang pertama)}
export async function muatTokoh(id, o = {}) {
  const A = await muatAset(), T = A.tokoh[id];
  if (!T) throw new Error('tokoh tidak dikenal: ' + id);
  const [bin, kulit, rambut, alis, bulu, mata, sepatu, ao, nrm] = await Promise.all([
    fetch(DIR + id + '.bin').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(id + '.bin ' + r.status))),
    tekstur(T.tekstur.kulit), tekstur(T.tekstur.rambut), tekstur(T.tekstur.alis), tekstur(T.tekstur.bulumata), tekstur(T.tekstur.mata), tekstur(T.tekstur.sepatu),
    gambar(T.tekstur.pakaian), tekstur(T.tekstur.pakaian_n, false)]);
  const rangka = new Rangka(A, T), g = new THREE.Group();
  g.add(rangka.akar);
  const S = THREE.MeshStandardMaterial, potong = {alphaTest: .32, alphaToCoverage: true, side: THREE.DoubleSide};
  const bahan = {
    kulit: new S({map: kulit, color: o.kulit ?? 0xffffff, roughness: .62}),
    kaus: new S({map: kanvasSeragam(ao, o.kaus ?? 0x2f7de1), normalMap: nrm, roughness: .88, side: THREE.DoubleSide}),
    celana: new S({map: kanvasSeragam(ao, o.celana ?? 0x1e293b), normalMap: nrm, normalScale: new THREE.Vector2(.5, .5), roughness: .85, side: THREE.DoubleSide}),
    sepatu: new S({map: sepatu, roughness: .6}),
    mata: new S({map: mata, roughness: .12}),
    alis: new S({map: alis, color: o.rambut ?? 0x221a14, roughness: .9, ...potong, alphaTest: .2}),
    bulumata: new S({map: bulu, color: 0x111111, roughness: .9, ...potong, alphaTest: .2}),
    rambut: new S({map: rambut, color: o.rambut ?? 0xffffff, roughness: .72, ...potong})
  };
  const lo = T.lo, hi = T.hi, meshes = {}, ujung = {}, tambahan = [];
  const daftar = []; // [bagian, grup indeks, nama mesh]
  for (const b of T.bagian) {
    if (!o.lengan) daftar.push([b, b.grup, b.bahan]);
    else for (const sd of o.lengan) { // orang pertama: hanya lengan, 'L', 'R', atau 'LR'
      if (b.aset === 'badan') daftar.push([b, T.jk + '.' + sd, 'kulit.' + sd]); // lengan telanjang: potongan lengan kaus terlihat compang-camping dari dekat
    }
  }
  const posisi = new Map(), daftarGeo = [];
  for (const [b, grup, nama] of daftar) {
    const tp = topologi(A, b.aset), n = tp.uv.count;
    if (!posisi.has(b)) {
      const q = new Uint16Array(bin, b.pos, n * 3), pos = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) pos[i] = lo[i % 3] + q[i] / 65535 * (hi[i % 3] - lo[i % 3]);
      posisi.set(b, [new THREE.BufferAttribute(pos, 3), new THREE.BufferAttribute(normalLas(pos, indeks(A, b.aset, b.grup).array, tp.las, tp.nlas), 3)]);
    }
    const geo = new THREE.BufferGeometry(), [pa, na] = posisi.get(b);
    geo.setAttribute('position', pa); geo.setAttribute('normal', na);
    geo.setAttribute('uv', tp.uv); geo.setAttribute('skinIndex', tp.si); geo.setAttribute('skinWeight', tp.sw); geo.setIndex(indeks(A, b.aset, grup));
    daftarGeo.push([b, geo, tp]);
    const m = new THREE.SkinnedMesh(geo, bahan[b.bahan]);
    m.bind(rangka.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.name = nama;
    g.add(m); meshes[nama] = m;
    if (o.lengan) { // lengan orang pertama: bobot badan dibuang, potongan disambung ke luar layar
      const sd = nama.slice(-1); geo.setAttribute('skinWeight', bobotLengan(A, tp));
      const sm = sambungan(A, tp, geo, sd, bahan[b.bahan], rangka);
      if (sm) { m.add(sm.m); ujung[sd] = sm.pusat; tambahan.push(sm.m.geometry); }
    }
  }
  if (!o.lengan) { // tokoh utuh: buang kulit yang tertutup kaus dan celana
    const kain = daftarGeo.filter(([b]) => b.bahan === 'kaus' || b.bahan === 'celana').map(([, geo, tp]) => ({pos: geo.attributes.position.array, idx: geo.index.array, las: tp.las}));
    for (const [b, geo] of daftarGeo) if (b.bahan === 'kulit' && kain.length) geo.setIndex(saringKulit(geo.attributes.position.array, geo.index.array, kain));
  }
  return {id, g, rangka, bahan, meshes, ujung, jk: T.jk, tinggi: T.tinggi, // ujung: pusat cincin potongan lengan (pose diam), per sisi
    buang() { g.removeFromParent(); for (const m of Object.values(meshes)) { m.geometry.dispose(); } for (const t of tambahan) t.dispose(); for (const k of ['kaus', 'celana']) bahan[k].map.dispose(); for (const m of Object.values(bahan)) m.dispose(); rangka.skeleton.dispose(); }};
}
export const pramuat = id => muatAset().then(A => Promise.all([fetch(DIR + id + '.bin'), ...Object.values(A.tokoh[id].tekstur).map(gambar)])).catch(() => {});
