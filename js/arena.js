// Arena turnamen: lapangan merah 14 x 7 m di aula gelap, papan LED keliling, tribun berisi penonton, rangka lampu, dua layar skor.
// Semua prosedural (tanpa berkas gambar). Penonton satu InstancedMesh per bagian tubuh, jadi ratusan orang tetap ringan.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import {TY} from './physics.js';
import {canvasTex, bintik} from './alat.js';

const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

export function buatArena(scene) {
  const S = (c, o = {}) => new THREE.MeshStandardMaterial({color: c, roughness: .85, ...o});
  const box = (w, h, d, m, x, y, z, bayang = true) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.receiveShadow = bayang; scene.add(o); return o; };

  // ---------- cahaya ----------
  // key: lampu utama di atas meja (pembuat bayangan), dari sisi +z supaya wajah lawan terang. fill: sisi seberang. rim: garis tepi dari belakang.
  const hemi = new THREE.HemisphereLight(0xcfd8ff, 0x3a1512, .3); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff1dc, 2.3); key.position.set(1.6, 8, 3.2); key.target.position.set(0, TY, 0); scene.add(key, key.target);
  Object.assign(key.shadow.camera, {left: -3.6, right: 3.6, top: 4.6, bottom: -4.6, near: 2, far: 14}); key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.0004; key.shadow.normalBias = .02;
  const fill = new THREE.DirectionalLight(0xe8f0ff, 1.05); fill.position.set(-1.8, 7, -3.4); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x9fc0ff, .45); rim.position.set(0, 4, -9); scene.add(rim);
  const rim2 = rim.clone(); rim2.position.set(0, 4, 9); scene.add(rim2);

  // ---------- lantai dan lapangan ----------
  const lantaiT = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#151a22'; g.fillRect(0, 0, w, h); bintik(g, w, h, 3000, .05); g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeRect(0, 0, w, h); }, {repeat: [18, 22]});
  box(36, .02, 44, S(0xffffff, {map: lantaiT, roughness: .5}), 0, -.012, 0);
  const matrasT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#84211d'; g.fillRect(0, 0, w, h); bintik(g, w, h, 11000, .05); bintik(g, w, h, 8000, .09, 0); }, {repeat: [3.5, 7]});
  const matras = box(7, .012, 14, S(0xffffff, {map: matrasT, roughness: .78}), 0, .004, 0);

  // ---------- papan LED keliling (75 cm) ----------
  // Tulisannya merek + nama kompetisi yang sedang dimainkan, warnanya ikut tema kompetisi (lihat tema() di bawah)
  const TEMA0 = {a: '#0f3470', b: '#081d44', aksen: '#ff9a3c', judul: ''};
  let tema = TEMA0;
  const lukisPapan = (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, tema.a); gr.addColorStop(1, tema.b); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    for (let i = 0; i < 2; i++) { const x = i * 1024;
      g.fillStyle = '#f7f9fc'; g.font = `700 76px ${FONT}`; g.fillText('MUSVAMOS', x + 40, h / 2 + 4);
      const w1 = g.measureText('MUSVAMOS').width;
      g.fillStyle = tema.aksen; g.fillText('PINGPONG', x + 64 + w1, h / 2 + 4);
      const x2 = x + 100 + w1 + g.measureText('PINGPONG').width, sisa = x + 1000 - x2, j = (tema.judul || '').toUpperCase();
      g.fillStyle = 'rgba(255,255,255,.82)'; let f = 44; g.font = `600 ${f}px ${FONT}`;
      while (f > 22 && g.measureText(j).width > sisa) g.font = `600 ${--f}px ${FONT}`;
      g.fillText(j, x2, h / 2 + 4); }
  };
  const papanT = canvasTex(2048, 128, lukisPapan, {repeat: [1, 1]}), papanTs = [];
  const papanM = (rep) => { const t = papanT.clone(); t.repeat.set(rep, 1); t.needsUpdate = true; papanTs.push(t); return [S(0x0a1326), S(0x0a1326), S(0x0a1326), S(0x0a1326), 0, 0].map((m, i) => m || new THREE.MeshStandardMaterial({map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .55, roughness: .4})); };
  const led = [];
  for (const x of [-3.5, 3.5]) { const m = papanM(2), b = box(.06, .75, 14, [m[4], m[5], m[0], m[1], m[2], m[3]], x, .375, 0); led.push(b); }
  for (const z of [-7, 7]) led.push(box(7.06, .75, .06, papanM(1), 0, .375, z));

  // ---------- aula: dinding gelap, tribun bertingkat ----------
  const aula = new THREE.Mesh(new THREE.BoxGeometry(36, 13, 44), new THREE.MeshStandardMaterial({color: 0x0b111c, side: THREE.BackSide, roughness: 1})); aula.position.y = 6.5; scene.add(aula);
  const beton = S(0x1a212d), ROWS = 6, kursi = [];
  for (let r = 0; r < ROWS; r++) {
    const y = .55 + r * .42, d = .8;
    for (const sx of [-1, 1]) { box(d, y, 17.6, beton, sx * (4.5 + r * d + d / 2), y / 2, 0, false); for (let z = -8.4; z <= 8.41; z += .6) kursi.push([sx * (4.5 + r * d + .42), y, z + (r % 2) * .3, -sx * Math.PI / 2]); }
    for (const sz of [-1, 1]) { box(9, y, d, beton, 0, y / 2, sz * (8.3 + r * d + d / 2), false); for (let x = -4.2; x <= 4.21; x += .6) kursi.push([x + (r % 2) * .3, y, sz * (8.3 + r * d + .42), sz > 0 ? Math.PI : 0]); }
  }
  for (const sx of [-1, 1]) box(.05, .95, 17.6, S(0x2a3344, {metalness: .5, roughness: .5}), sx * 4.45, .475, 0, false);
  for (const sz of [-1, 1]) box(9, .95, .05, S(0x2a3344, {metalness: .5, roughness: .5}), 0, .475, sz * 8.25, false);

  // ---------- penonton ----------
  const N = kursi.length, rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const KAUS = [0xf59e0b, 0x22c55e, 0x3b82f6, 0xe11d48, 0xa855f7, 0xf1f5f9, 0x0f766e, 0x1e293b, 0xfacc15, 0x64748b], KULIT = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xb97a4a], RAMBUT = [0x1a1410, 0x3b2314, 0x6b4a2b, 0x111111, 0x2b1d12];
  const badanG = new THREE.CapsuleGeometry(.17, .3, 3, 10); badanG.scale(1.25, 1, .72);
  const bagian = [
    {geo: badanG, y: .22, warna: i => KAUS[Math.floor(rnd(i, 1) * KAUS.length)]},
    {geo: new THREE.SphereGeometry(.105, 12, 9), y: .68, warna: i => KULIT[Math.floor(rnd(i, 2) * KULIT.length)]},
    {geo: new THREE.SphereGeometry(.112, 12, 7, 0, Math.PI * 2, 0, Math.PI * .55), y: .69, warna: i => RAMBUT[Math.floor(rnd(i, 3) * RAMBUT.length)]}
  ].map(b => { const m = new THREE.InstancedMesh(b.geo, S(0x4a4f5c, {roughness: 1}), N); m.userData = b; m.frustumCulled = false; scene.add(m); return m; });
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), C = new THREE.Color();
  const duduk = (naik) => {
    for (const m of bagian) {
      for (let i = 0; i < N; i++) {
        const k = kursi[i], s = .92 + rnd(i, 4) * .16;
        Q.setFromAxisAngle(UP, k[3] + (rnd(i, 5) - .5) * .5);
        M4.compose(P.set(k[0], k[1] + m.userData.y * s + (naik ? naik(i) : 0), k[2]), Q, ONE.setScalar(s)); m.setMatrixAt(i, M4);
      }
      m.instanceMatrix.needsUpdate = true;
    }
  };
  for (const m of bagian) { for (let i = 0; i < N; i++) m.setColorAt(i, C.setHex(m.userData.warna(i))); m.instanceColor.needsUpdate = true; }
  duduk();

  // ---------- rangka lampu di atas lapangan ----------
  const besi = S(0x10151d, {metalness: .6, roughness: .5}), lampuM = new THREE.MeshStandardMaterial({color: 0xfff6dc, emissive: 0xfff2cf, emissiveIntensity: 4});
  for (const x of [-2.6, 2.6]) box(.12, .12, 9.2, besi, x, 6.6, 0, false);
  for (const z of [-4.6, 0, 4.6]) box(5.32, .12, .12, besi, 0, 6.6, z, false);
  const kerucut = new THREE.Group(); scene.add(kerucut);
  const sinarM = new THREE.MeshBasicMaterial({color: 0xfff3d6, transparent: true, opacity: .011, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide});
  for (const x of [-2.6, 2.6]) for (const z of [-3.4, -1.15, 1.15, 3.4]) {
    box(.5, .1, .7, lampuM, x, 6.5, z, false);
    const c = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6.6, 20, 1, true), sinarM); c.position.set(x * .55, 3.25, z * .8); c.rotation.z = -x * .07; kerucut.add(c);
  }

  // ---------- layar skor besar di kedua ujung ----------
  const kv = document.createElement('canvas'); kv.width = 1024; kv.height = 320;
  const skorT = new THREE.CanvasTexture(kv); skorT.colorSpace = THREE.SRGBColorSpace; skorT.anisotropy = 4;
  const layarM = new THREE.MeshStandardMaterial({map: skorT, emissiveMap: skorT, emissive: 0xffffff, emissiveIntensity: .9, roughness: .3});
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) { // di sudut, supaya dari kursi pemain tidak tertutup papan skor di layar
    const l = new THREE.Group(); l.position.set(sx * 7.6, 5.2, sz * 13.6); l.rotation.y = (sz > 0 ? Math.PI : 0) - sz * sx * .42; scene.add(l);
    l.add(new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.75), layarM));
    const b = new THREE.Mesh(new THREE.BoxGeometry(5.85, 2, .12), besi); b.position.z = -.08; l.add(b);
  }
  let kunci = '', skorLalu = null;
  function skor(D) {
    const k = [D.nh, D.ng, D.sl, D.sr, D.srv, D.mode, tema.judul].join('|');
    if (k === kunci || D.sl === undefined) return; kunci = k; skorLalu = D;
    const g = kv.getContext('2d'), w = kv.width, h = kv.height;
    g.fillStyle = '#060a12'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff9a3c'; g.font = `700 44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tema === TEMA0 ? 'MUSVAMOS PINGPONG' : (tema.judul || '').toUpperCase(), w / 2, 40);
    g.fillStyle = '#1b2640'; g.fillRect(40, 78, w - 80, 3);
    const baris = (x, nama, n, warna, srv) => {
      g.fillStyle = warna; g.fillRect(x - 200, 262, 400, 10);
      g.fillStyle = '#f4f6fa'; g.font = `700 150px ${FONT}`; g.fillText(String(n), x, 170);
      g.font = `600 44px ${FONT}`; g.fillStyle = '#c9d3e6'; g.fillText((nama || '').toUpperCase().slice(0, 14) + (srv ? '  ●' : ''), x, 292);
    };
    const lat = D.mode === 'latihan';
    baris(w * .27, D.nh || '', D.sl, '#2f7de1', !lat && D.srv === 'h'); baris(w * .73, D.ng || '', D.sr, '#dc2626', !lat && D.srv === 'g');
    g.fillStyle = '#56627a'; g.font = `700 90px ${FONT}`; g.fillText(':', w / 2, 160);
    skorT.needsUpdate = true;
  }
  skor({nh: '', ng: '', sl: 0, sr: 0});

  // ---------- peta lingkungan sendiri (tanpa modul tambahan): aula gelap dengan panel lampu di atas dan pantulan lantai merah ----------
  function lingkungan(renderer) {
    const sc = new THREE.Scene(), B = (c) => new THREE.MeshBasicMaterial({color: c, side: THREE.BackSide});
    const terang = new THREE.Color(1, .96, .88).multiplyScalar(14);
    sc.add(new THREE.Mesh(new THREE.BoxGeometry(30, 12, 40), [B(0x0c1220), B(0x0c1220), B(0x05070c), B(0x2a0c0a), B(0x0c1220), B(0x0c1220)]));
    for (const x of [-2.6, 2.6]) for (const z of [-3.4, -1.15, 1.15, 3.4]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({color: terang, side: THREE.DoubleSide})); p.rotation.x = Math.PI / 2; p.position.set(x, 5.6, z); sc.add(p); }
    const lantai = new THREE.Mesh(new THREE.PlaneGeometry(7, 14), new THREE.MeshBasicMaterial({color: new THREE.Color(.55, .12, .1)})); lantai.rotation.x = -Math.PI / 2; lantai.position.y = -5.9; sc.add(lantai);
    for (const x of [-14.9, 14.9]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(30, 3), new THREE.MeshBasicMaterial({color: new THREE.Color(.5, .6, .9), side: THREE.DoubleSide})); p.rotation.y = Math.PI / 2; p.position.set(x, -3, 0); sc.add(p); }
    const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(sc, .03).texture; pm.dispose();
    sc.traverse(o => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()); } });
    return t;
  }

  let sorak = 0;
  return {
    key, hemi, fill, rim, matras, lingkungan, skor,
    // tema kompetisi: {a, b: warna latar papan LED (gradasi), aksen, judul}; null = bawaan
    tema(c) {
      const baru = c ? {...TEMA0, ...c} : TEMA0;
      if (JSON.stringify(baru) === JSON.stringify(tema)) return;
      tema = baru; const cv = papanT.image; lukisPapan(cv.getContext('2d'), cv.width, cv.height);
      papanT.needsUpdate = true; for (const t of papanTs) t.needsUpdate = true;
      kunci = ''; if (skorLalu) skor(skorLalu);
    },
    tanpaBayangan: [aula, ...kerucut.children, ...bagian],
    // cfg: tingkat grafis. Kerucut cahaya hanya di tingkat realistis; penonton tidak membuat bayangan.
    tingkat(cfg) { kerucut.visible = !!cfg.kabut; sinarM.opacity = cfg.post ? .004 : .011; // pasca-proses menjumlah cahaya sebelum tone mapping, jadi kabut harus lebih tipis
      for (const b of led) for (const m of [].concat(b.material)) if (m.emissiveMap) m.emissiveIntensity = cfg.post ? .8 : .55; },
    update(dt, t, cheer) {
      if (cheer > 0) { duduk(i => Math.abs(Math.sin(t * 9 + i * 1.7)) * .13 * Math.min(1, cheer) * (.4 + rnd(i, 6))); sorak = 1; }
      else if (sorak) { duduk(); sorak = 0; }
    }
  };
}
