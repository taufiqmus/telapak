// Peralatan: meja, net, bola, bat. Ukuran asli (ITTF); bola dan bat digambar BIG kali lebih besar oleh pemanggil.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import {TL, TW, TY, NET_TOP, BR, BIG} from './physics.js';

export function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...o.repeat); }
  t.anisotropy = o.aniso ?? 8; if (o.color !== false) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const bintik = (g, w, h, n, a, c = 255) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${c},${c},${c},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };
const S = (c, o = {}) => new THREE.MeshStandardMaterial({color: c, roughness: .8, ...o});

// ---------- meja ----------
// Daun meja 25 mm dengan garis dicat di tekstur (tanpa z-fighting), rangka baja di bawahnya, kaki beroda, net dengan tiang dan penjepit.
export function buatMeja() {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  // permukaan: 4 px per cm. Garis tepi 2 cm, garis tengah 3 mm, cat biru doff dengan sedikit belang
  const PX = 400, W = Math.round(TW * PX), H = Math.round(TL * PX / 2);
  const atas = canvasTex(W, H * 2, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0d4f9f'); gr.addColorStop(.5, '#0b4690'); gr.addColorStop(1, '#0d4f9f');
    c.fillStyle = gr; c.fillRect(0, 0, w, h); bintik(c, w, h, 26000, .03); bintik(c, w, h, 18000, .05, 0);
    c.fillStyle = '#f3f5f8'; const t = .02 * PX;
    c.fillRect(0, 0, w, t); c.fillRect(0, h - t, w, t); c.fillRect(0, 0, t, h); c.fillRect(w - t, 0, t, h);
    c.fillRect(w / 2 - .0015 * PX, 0, .003 * PX, h);
    c.fillStyle = 'rgba(255,255,255,.16)'; c.font = `700 ${.05 * PX}px "Barlow Condensed", "Arial Narrow", sans-serif`; c.textAlign = 'center';
    for (const [y, r] of [[h * .25, Math.PI], [h * .75, 0]]) { c.save(); c.translate(w * .78, y); c.rotate(r); c.fillText('MUSVAMOS', 0, 0); c.restore(); }
  }, {aniso: 16});
  const sisi = S(0x0a2f66, {roughness: .5}), baja = S(0x1b2330, {metalness: .7, roughness: .38}), hitam = S(0x0c0f14, {roughness: .6});
  const daun = add(new THREE.BoxGeometry(TW, .025, TL), [sisi, sisi, S(0xffffff, {map: atas, roughness: .36}), S(0x0a1a33), sisi, sisi], 0, TY - .0125, 0);
  // rangka dan kaki per paruh meja
  for (const s of [-1, 1]) {
    const z0 = s * .12, z1 = s * (TL / 2 - .12), zm = (z0 + z1) / 2, len = Math.abs(z1 - z0), x = TW / 2 - .1;
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(.03, .05, len), baja, sx * x, TY - .05, zm);
    for (const z of [z0, z1]) add(new THREE.BoxGeometry(2 * x + .03, .05, .03), baja, 0, TY - .05, z);
    for (const z of [s * .32, s * (TL / 2 - .3)]) {
      for (const sx of [-1, 1]) {
        add(new THREE.BoxGeometry(.045, TY - .095, .03), baja, sx * (x - .05), (TY - .075) / 2 + .02, z);
        const roda = add(new THREE.CylinderGeometry(.035, .035, .03, 16), hitam, sx * (x - .05), .035, z); roda.rotation.z = Math.PI / 2;
      }
      add(new THREE.BoxGeometry(2 * x - .1, .03, .03), baja, 0, .22, z);
    }
    add(new THREE.BoxGeometry(.03, .03, Math.abs(s * (TL / 2 - .3) - s * .32)), baja, 0, .22, s * (TL / 2 - .3 + .32) / 2);
  }
  // net: jala gelap dengan pita putih di atas, keluar 15,25 cm tiap sisi
  const NW = TW + .305, NH = NET_TOP - TY;
  const jala = canvasTex(64, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = '#0d131d'; c.lineWidth = 4; for (let i = 0; i <= w; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } }, {repeat: [NW / .012, NH / .012]});
  const net = add(new THREE.PlaneGeometry(NW, NH - .012), new THREE.MeshStandardMaterial({map: jala, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: .9}), 0, TY + (NH - .012) / 2, 0); net.castShadow = false;
  add(new THREE.BoxGeometry(NW, .015, .004), S(0xf4f6f9, {roughness: .7}), 0, NET_TOP - .0075, 0);
  add(new THREE.BoxGeometry(NW, .004, .003), S(0xf4f6f9, {roughness: .7}), 0, TY + .004, 0);
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(.008, .008, NH + .01, 12), S(0xb8c0cc, {metalness: .85, roughness: .3}), sx * NW / 2, TY + NH / 2, 0);
    add(new THREE.BoxGeometry(.16, .028, .045), hitam, sx * (TW / 2 + .075), TY - .012, 0); // penjepit ke daun meja
    add(new THREE.BoxGeometry(.03, .06, .045), hitam, sx * (TW / 2 + .14), TY + .005, 0);
  }
  g.userData = {daun, net};
  return g;
}

// ---------- bola ----------
// Cap dan garis sambungan membuat putaran bola terlihat.
export function buatBola() {
  const map = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#ff9a2e'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(120,50,0,.22)'; c.fillRect(0, h / 2 - 1, w, 2); // sambungan dua belahan
    c.fillStyle = '#2a1a0a'; c.textAlign = 'center'; c.font = '700 30px "Barlow Condensed", "Arial Narrow", sans-serif';
    for (const x of [w * .25, w * .75]) { c.fillText('MUSVAMOS', x, h * .43); c.font = '600 20px sans-serif'; c.fillText('★★★ 40+', x, h * .56); c.font = '700 30px "Barlow Condensed", "Arial Narrow", sans-serif'; }
  }, {aniso: 4});
  const m = new THREE.Mesh(new THREE.SphereGeometry(BR * BIG, 32, 20), new THREE.MeshStandardMaterial({map, roughness: .42, emissive: 0xff7a00, emissiveIntensity: .1}));
  m.castShadow = true;
  return m;
}

// ---------- bat ----------
// Sumbu lokal: +y gagang -> ujung bilah, +z karet merah (forehand). Pusat bilah di titik asal. userData.badan diputar di sumbu y untuk membalik sisi.
const RX = .075, RY = .0785, yLeher = -.066, yG0 = -.078, yG1 = -.178, aLeher = 2.72; // aLeher: sudut tempat bilah mulai menyempit ke leher
const T_KAYU = .003, T_KARET = .0038, L_LEHER = .0135, T_GAGANG = .0055, BEVEL = [.003, .0022]; // setengah tebal kayu, tebal karet, setengah lebar leher, tebal belah gagang, bevel [tebal, lebar]
const PROF = [[yG0 + .004, .0135], [yG0 - .012, .0128], [yG0 - .045, .0122], [yG0 - .08, .0142], [yG1, .0168]]; // gagang melebar ke ujung: [y, setengah lebar]
// Jarak bertanda dari titik (koordinat lokal bat, ukuran asli) ke permukaan bat: negatif = di dalam. Dipakai untuk menutup jari tepat sampai menyentuh bat.
const kotak = (a, b, c) => Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0);
export function jarakBat(x, y, z) {
  const ax = Math.abs(x), az = Math.abs(z), e = (Math.hypot(x / RX, y / RY) - 1) * RX, yc = Math.min(PROF[0][0], Math.max(yG1, y));
  let w = PROF[PROF.length - 1][1];
  for (let i = 0; i < PROF.length - 1; i++) if (yc <= PROF[i][0] && yc >= PROF[i + 1][0]) { w = PROF[i][1] + (PROF[i + 1][1] - PROF[i][1]) * (PROF[i][0] - yc) / (PROF[i][0] - PROF[i + 1][0]); break; }
  const tg = (PROF[0][0] + yG1) / 2, tl = (yLeher + yG1) / 2;
  return Math.min(kotak(e, az - T_KAYU - T_KARET, yLeher + .004 - y), kotak(e, az - T_KAYU, RY * Math.cos(aLeher) - y), // karet, lalu kayu bilah di bawah garis karet
    kotak(ax - w - BEVEL[1], az - T_KAYU - T_GAGANG - BEVEL[0], Math.abs(y - tg) - (PROF[0][0] - yG1) / 2), kotak(ax - L_LEHER, az - T_KAYU, Math.abs(y - tl) - (yLeher - yG1) / 2)); // gagang, leher
}
export function buatBat() {
  const g = new THREE.Group(), badan = new THREE.Group(); g.add(badan);
  const lingkar = (sh, a0, a1, n = 40) => { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; sh.lineTo(RX * Math.sin(a) * (1 - .05 * Math.cos(a)), RY * Math.cos(a)); } }; // sedikit lebih lebar di bawah, seperti bilah asli
  // kayu: bilah + leher sampai ujung gagang
  const kayuS = new THREE.Shape(); kayuS.moveTo(-L_LEHER, yG1); kayuS.lineTo(-L_LEHER, yLeher - .004);
  lingkar(kayuS, -aLeher, aLeher); kayuS.lineTo(L_LEHER, yLeher - .004); kayuS.lineTo(L_LEHER, yG1); kayuS.closePath();
  const kayu = new THREE.Mesh(new THREE.ExtrudeGeometry(kayuS, {depth: 2 * T_KAYU, bevelEnabled: false, curveSegments: 4}), S(0xc79a5b, {roughness: .65}));
  kayu.position.z = -T_KAYU; badan.add(kayu);
  // karet: bilah saja, dipotong lurus di garis leher
  const karetS = new THREE.Shape(); const xa = RX * Math.sin(aLeher) * (1 + .05 * .91);
  karetS.moveTo(-xa * .9, yLeher + .004); lingkar(karetS, -aLeher + .05, aLeher - .05); karetS.lineTo(xa * .9, yLeher + .004); karetS.closePath();
  const karetG = new THREE.ExtrudeGeometry(karetS, {depth: T_KARET, bevelEnabled: false, curveSegments: 4});
  const spons = S(0xe8b04a, {roughness: .9});
  const merah = new THREE.Mesh(karetG, [S(0xc81e1e, {roughness: .5}), spons]); merah.position.z = T_KAYU;
  const hitam = new THREE.Mesh(karetG, [S(0x16181c, {roughness: .45}), spons]); hitam.position.z = -T_KAYU; hitam.rotation.y = Math.PI;
  badan.add(merah, hitam);
  // gagang melebar ke ujung (flared): dua belah kayu berlapis di kedua sisi
  const gagS = new THREE.Shape(), prof = PROF;
  gagS.moveTo(-prof[0][1], prof[0][0]); for (const [y, x] of prof.slice(1)) gagS.lineTo(-x, y); for (const [y, x] of prof.slice().reverse()) gagS.lineTo(x, y); gagS.closePath();
  const garis = canvasTex(64, 8, (c, w, h) => { c.fillStyle = '#b98248'; c.fillRect(0, 0, w, h); c.fillStyle = '#5a3418'; c.fillRect(w * .3, 0, w * .09, h); c.fillRect(w * .61, 0, w * .09, h); c.fillStyle = '#e2bb85'; c.fillRect(w * .46, 0, w * .08, h); }, {repeat: [1 / .0336, 1], aniso: 2});
  garis.offset.x = .5;
  const gagG = new THREE.ExtrudeGeometry(gagS, {depth: T_GAGANG, bevelEnabled: true, bevelThickness: BEVEL[0], bevelSize: BEVEL[1], bevelSegments: 3, curveSegments: 4});
  const gagM = S(0xffffff, {map: garis, roughness: .55});
  for (const s of [1, -1]) { const m = new THREE.Mesh(gagG, gagM); m.position.z = s * T_KAYU; if (s < 0) m.rotation.y = Math.PI; badan.add(m);
    const lensa = new THREE.Mesh(new THREE.CylinderGeometry(.0065, .0065, .001, 16), S(0xd8dde6, {metalness: .9, roughness: .25})); lensa.rotation.x = Math.PI / 2; lensa.scale.y = 1; lensa.position.set(0, yG0 - .02, s * (T_KAYU + T_GAGANG + BEVEL[0] + .0001)); badan.add(lensa); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.scale.setScalar(BIG); g.userData.badan = badan;
  return g;
}
