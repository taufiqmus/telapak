// Tampilan 3D: merangkai arena (arena.js), meja-bola-bat (alat.js), dan tokoh manusia (tokoh.js + gerak.js), plus efek dan kamera.
// Tidak tahu apa-apa soal aturan permainan: hanya menggambar keadaan yang diberikan main.js lewat draw(F).
// Tingkat grafis bisa diganti saat main (setQuality): yang berubah resolusi, bayangan, kabut cahaya, dan pasca-proses.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import {TL, TW, TY, BR, BIG, G, EYE_Y, EYE_Z, LOOK_Y, LOOK_Z, FOV, clamp, backhand} from './physics.js';
import {buatMeja, buatBola, buatBat, jarakBat, canvasTex} from './alat.js';
import {buatArena} from './arena.js';
import {muatTokoh} from './tokoh.js';
import {Gerak} from './gerak.js';
import {EMOSI, saluran, nilaiEmosi, pilihEmosi, pilihIseng} from './emosi.js';

export const COLOR = {h: 0x2f7de1, g: 0xdc2626};

// pr: batas pixel ratio. shadow: ukuran peta bayangan (0 = tanpa, diganti bayangan bulat). kabut: kerucut cahaya lampu.
// post: ambient occlusion (GTAO), bloom halus, MSAA. Model pose juga memakai GPU, jadi tingkat tinggi bisa menurunkan FPS pose.
export const GRAFIS = {
  rendah: {pr: 1, shadow: 0, kabut: false, post: false},
  sedang: {pr: 1.5, shadow: 1024, kabut: false, post: false},
  tinggi: {pr: 2, shadow: 2048, kabut: true, post: false},
  ultra: {pr: 2, shadow: 4096, kabut: true, post: true}
};
// seragam tiap tokoh (wajah, badan, dan rambutnya ada di assets/tokoh)
const SERAGAM = {
  pemain: {kaus: COLOR.h, celana: 0x16213a}, tamu: {kaus: COLOR.g, celana: 0x14161c},
  cepat: {kaus: COLOR.g, celana: 0x14161c}, mesin: {kaus: 0x475569, celana: 0x1e293b},
  rina: {kaus: 0x16a34a, celana: 0x111827}, bayu: {kaus: 0xf59e0b, celana: 0x1f2937},
  dimas: {kaus: 0xeab308, celana: 0x0f172a}, sari: {kaus: 0xdb2777, celana: 0x1e1b4b},
  juara: {kaus: 0xb91c1c, celana: 0x111111}
};
const SKALA_TP = 1.15; // bat di tangan tokoh utuh: hampir ukuran asli supaya pas di genggaman. Bat sendiri (orang pertama) tetap BIG bersama lengannya
const GENGGAM = .117; // jarak pusat bilah ke sumbu genggaman di gagang, untuk bat dan tangan ukuran asli (tangan menempel di leher bilah)
const lerp = (a, b, t) => a + (b - a) * t, halus = t => t * t * (3 - 2 * t);
const ease = (dt, k) => 1 - Math.exp(-k * dt), V3 = () => new THREE.Vector3();

export function createScene(cv) {
  const renderer = new THREE.WebGLRenderer({canvas: cv, antialias: true, powerPreference: 'high-performance'});
  renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070c);
  const cam = new THREE.PerspectiveCamera(FOV, 16 / 9, .05, 80);
  const arena = buatArena(scene);
  const meja = buatMeja(); scene.add(meja);
  try { scene.environment = arena.lingkungan(renderer); } catch (e) { console.warn('Peta lingkungan gagal dibuat', e); }
  const ENV = .55;
  const redam = o => o.traverse(m => { if (m.material) for (const k of [].concat(m.material)) if ('envMapIntensity' in k) k.envMapIntensity = ENV; });

  // ---------- bola, bayangan bulat, jejak, penanda, partikel ----------
  const ball = buatBola(); scene.add(ball);
  const bulat = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.75)'); r.addColorStop(.6, 'rgba(0,0,0,.35)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const noda = r => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), new THREE.MeshBasicMaterial({map: bulat, transparent: true, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; scene.add(m); return m; };
  const hantu = new THREE.Mesh(new THREE.SphereGeometry(BR * BIG * 1.04, 20, 12), new THREE.MeshBasicMaterial({color: 0xffb65c, transparent: true, opacity: .42, depthTest: false, depthWrite: false})); hantu.renderOrder = 9; hantu.visible = false; scene.add(hantu);
  const bayangBola = noda(BR * BIG * 1.5), bayangKaki = {h: noda(.42), g: noda(.42)};
  // jejak: pita menghadap kamera yang menipis dan memudar
  const NJ = 22, jejakPos = new Float32Array(NJ * 2 * 3), jejakCol = new Float32Array(NJ * 2 * 3), jejakIdx = [];
  for (let i = 0; i < NJ - 1; i++) jejakIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const jejakG = new THREE.BufferGeometry(); jejakG.setAttribute('position', new THREE.BufferAttribute(jejakPos, 3)); jejakG.setAttribute('color', new THREE.BufferAttribute(jejakCol, 3)); jejakG.setIndex(jejakIdx);
  const jejak = new THREE.Mesh(jejakG, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide})); jejak.frustumCulled = false; scene.add(jejak);
  const hist = [], warnaJejak = new THREE.Color();
  // penanda titik jatuh di meja lawan, dan cincin di titik pantul
  const cincin = (a, b) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 32), new THREE.MeshBasicMaterial({transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false})); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m; };
  const marker = cincin(.05, .075), pantul = [0, 1, 2].map(() => ({m: cincin(.03, .045), t: 1}));
  // partikel pukulan
  const NP = 72, partPos = new Float32Array(NP * 3), partCol = new Float32Array(NP * 3), parts = Array.from({length: NP}, () => ({v: V3(), life: 0, c: new THREE.Color()}));
  const partG = new THREE.BufferGeometry(); partG.setAttribute('position', new THREE.BufferAttribute(partPos, 3)); partG.setAttribute('color', new THREE.BufferAttribute(partCol, 3));
  const titik = canvasTex(32, 32, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const partikel = new THREE.Points(partG, new THREE.PointsMaterial({size: .045, map: titik, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})); partikel.frustumCulled = false; scene.add(partikel);

  // ---------- bat ----------
  const bats = {h: buatBat(), g: buatBat()}; scene.add(bats.h, bats.g);
  redam(scene);

  // ---------- tokoh ----------
  // Tiap sisi: tokoh utuh (dilihat lawan dan kamera TV) + sepasang lengan untuk sudut pandang orang pertama. Dimuat asinkron; sebelum siap, sisi itu kosong.
  const tokoh = {h: null, g: null}, lookId = {};
  async function setLook(k, id, rupa) { // rupa (opsional): {tokoh: badan yang dipakai, seragam: {kaus, celana, kulit, rambut}} untuk lawan yang berbagi badan
    let dasar = rupa && rupa.tokoh || id;
    if (!SERAGAM[dasar]) dasar = id = k === 'h' ? 'pemain' : 'tamu';
    if (lookId[k] === id) return;
    lookId[k] = id;
    const srg = {...SERAGAM[dasar], ...(rupa && rupa.seragam)};
    try {
      const [t, a] = await Promise.all([muatTokoh(dasar, srg), muatTokoh(dasar, {...srg, lengan: 'LR'})]);
      if (lookId[k] !== id) { t.buang(); a.buang(); return; } // sudah diganti lagi selagi memuat
      if (tokoh[k]) { tokoh[k].t.buang(); tokoh[k].a.buang(); }
      for (const o of [t, a]) { redam(o.g); o.g.visible = false; scene.add(o.g); }
      for (const m of Object.values(a.meshes)) m.castShadow = false;
      a.g.scale.setScalar(BIG); // lengan orang pertama digambar BIG kali, sama dengan bat dan bola: proporsinya pas dan jangkauannya cukup
      tokoh[k] = {t, a, G: new Gerak(t, {skala: SKALA_TP, sdf: jarakBat}), GA: new Gerak(a, {skala: 1, sdf: jarakBat})}; // lengan orang pertama dan batnya sama-sama BIG kali
    } catch (e) { console.warn('Tokoh gagal dimuat: ' + id, e); if (lookId[k] === id) lookId[k] = null; }
  }
  setLook('h', 'pemain'); setLook('g', 'tamu');

  // ---------- tingkat grafis ----------
  let cfg = GRAFIS.sedang, composer = null, quality = '', resized = false;
  meja.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  async function setQuality(q) {
    if (!GRAFIS[q] || q === quality) return;
    quality = q; cfg = GRAFIS[q];
    renderer.setPixelRatio(Math.min(devicePixelRatio, cfg.pr));
    renderer.shadowMap.enabled = !!cfg.shadow; arena.key.castShadow = !!cfg.shadow;
    if (cfg.shadow && arena.key.shadow.mapSize.x !== cfg.shadow) { arena.key.shadow.mapSize.set(cfg.shadow, cfg.shadow); if (arena.key.shadow.map) { arena.key.shadow.map.dispose(); arena.key.shadow.map = null; } }
    arena.tingkat(cfg);
    scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    // pasca-proses (ultra): MSAA + ambient occlusion + bloom halus, hanya untuk satu tampilan penuh. Modulnya dari CDN; gagal = tampil tanpa.
    if (cfg.post && !composer) try {
      const [{EffectComposer}, {RenderPass}, {GTAOPass}, {UnrealBloomPass}, {OutputPass}] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/GTAOPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js')]);
      const sz = renderer.getSize(new THREE.Vector2());
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(sz.x, sz.y, {type: THREE.HalfFloatType, samples: 4}));
      composer.addPass(new RenderPass(scene, cam));
      const gtao = new GTAOPass(scene, cam, sz.x, sz.y); gtao.updateGtaoMaterial({radius: .3, distanceExponent: 1.5, thickness: 1, scale: 1.1, samples: 16}); gtao.blendIntensity = .85;
      composer.addPass(gtao);
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(sz.x, sz.y), .22, .5, .95));
      composer.addPass(new OutputPass());
    } catch (e) { console.warn('Pasca-proses gagal dimuat', e); composer = null; quality = ''; }
    resized = false;
  }

  // ---------- keadaan tampilan ----------
  let shake = 0, cheer = 0, waktu = 0, hitsLalu = -1, vyLalu = 0, iPantul = 0, tServis = 0;
  const lepas = {h: {t: 9, pos: V3()}, g: {t: 9, pos: V3()}}; // tangan bebas orang pertama setelah melempar bola servis: waktu sejak lepas dan tempat melepasnya
  const bh = {h: false, g: false}, balik = {h: 0, g: 0}; // forehand/backhand per sisi (disimpan di sini supaya tayangan ulang juga benar) dan putaran bat yang dihaluskan
  const ayun = {h: {u: 9, daya: 0, top: 0}, g: {u: 9, daya: 0, top: 0}}; // ayunan lawan komputer: waktu sejak pukulan terakhir
  const P = {gp: V3(), bu: V3(), bn: V3(), kam: V3(), look: V3(), sh: V3(), sh2: V3(), bola: V3(), a: V3(), b: V3(), c: V3(), tgt: V3()}, Qb = new THREE.Quaternion(), camPos = V3();
  const AY = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0);
  const QB = {h: {tp: new THREE.Quaternion(), fp: new THREE.Quaternion()}, g: {tp: new THREE.Quaternion(), fp: new THREE.Quaternion()}}; // arah bat per sisi: di tangan tokoh utuh dan di orang pertama

  // Arah muka bilah. Yang ditentukan di sini hanya ke mana karet forehand (= telapak tangan) menghadap; ke mana ujung bilah menunjuk
  // ditentukan oleh lengan (gerak.js), jadi bat selalu dipegang dengan sikap yang bisa dilakukan manusia.
  // t: 0 = forehand (telapak menghadap net) .. 1 = backhand (punggung tangan menghadap net). Di antaranya bilah berputar mengelilingi sumbu tegak
  // lewat posisi jabat tangan (telapak menghadap ke dalam), seperti pemain memutar lengan bawahnya. c: bilah menutup; y: muka berputar ke dalam.
  function muka(s, hs, t, c, y, out) {
    const th = y + t * Math.PI, cc = Math.cos(c), ch = Math.cos(th), sh = Math.sin(th);
    return out.set(-s * hs * sh * cc, -Math.sin(c) * Math.cos(t * Math.PI), -s * ch * cc).normalize();
  }
  const _x = V3(), _e1 = V3(), _mb = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  // orientasi bat dari arah bilah bu (gagang -> ujung) dan arah muka bn; bu kosong = tegak (tokoh belum dimuat)
  function arahBat(bu, bn, out) {
    if (!bu) bu = _e1.copy(UP).addScaledVector(bn, -bn.y).normalize();
    return out.setFromRotationMatrix(_mb.makeBasis(_x.crossVectors(bu, bn), bu, bn));
  }
  // Ayunan untuk bat yang digerakkan komputer: fase -1 (ancang-ancang penuh) .. 0 (kontak) .. +1 (lanjutan ayunan).
  // Tepat saat kontak geserannya nol, jadi posisi bat yang terlihat sama dengan posisi yang dinilai fisika.
  // [luar, atas, maju, c, y] untuk ancang-ancang dan lanjutan, forehand dan backhand; dorong = pukulan backspin (ayun ke depan-bawah, bilah membuka).
  // Putaran badan, pindah berat badan, dan arah ujung bilah selama ayunan dihitung gerak.js dari fase yang sama.
  const AYUN = {
    fh: {anc: [.22, -.17, -.34, .2, -.5], lanjut: [-.36, .32, .14, .45, .7], dorong: [-.1, -.1, .26, -.5, .2]},
    bh: {anc: [-.14, -.1, -.2, .2, -.3], lanjut: [.26, .18, .2, .25, .4], dorong: [.1, -.08, .24, -.45, .1]}
  };
  // tepi bawah layar orang pertama: normal bidangnya (menunjuk ke dalam layar), per sisi. Bahu pemain ada di bawah bidang ini
  const bawahLayar = s => { const dy = LOOK_Y - EYE_Y, dz = s * (LOOK_Z - EYE_Z), n = Math.hypot(dy, dz), h = FOV * Math.PI / 360; return new THREE.Vector3(0, -dz * s / n * Math.cos(h) + dy / n * Math.sin(h), s * dy / n * Math.cos(h) + dz / n * Math.sin(h)); };
  const BAWAH = {h: bawahLayar(1), g: bawahLayar(-1)}; // bingkai kamera (bidik di physics.js) tidak pernah memindahkan tepi bawah ini
  const KAM0 = {tv: Math.tan(FOV * Math.PI / 360), cy: 0}; // bingkai kamera pemain bila pemanggil tidak memberi
  // ekspresi tiap sisi (lihat emosi.js): jenis yang sedang dimainkan, waktunya, bobot (dipudarkan saat harus berhenti), saluran geraknya, tempat badan saat mulai,
  // lonjakan kecil saat lawan memukul (split step), jeda sampai gerak iseng berikutnya, dan poin beruntun (+ menang, - kalah)
  const AMAN0 = {x0: 0, y0: 0, x1: 1, y1: 1}, AMAN_UP = {x0: 0, y0: .3, x1: 1, y1: .82}; // upacara: judul di atas, nama dan tombol di bawah
  const emoBaru = () => ({jenis: '', t: 0, w: 0, o: saluran(), jx: 0, jz: 0, hop: 9, iseng: 2 + Math.random() * 4, runtun: 0, jeda: 0});
  const emo = {h: emoBaru(), g: emoBaru()};
  let faseLalu = '', tepiLalu = 0, tTepi = 9;
  const mulaiEmo = (k, jenis) => { const M = emo[k], T = tokoh[k]; M.jenis = jenis; M.t = 0; M.w = 1; if (T && T.G.st) { M.jx = T.G.st.x; M.jz = T.G.st.z; } };
  const gaya = [0, 0, 0, 0, 0]; let tKontak = 9; // detik dari/ke kontak, diisi faseAyun
  function faseAyun(k, D, b) {
    const s = k === 'h' ? 1 : -1, A = ayun[k];
    let tau = -1;
    if (D.ph === 'play' && D.last && D.last !== k && D.vz * s > .5) tau = (b.z - D.bz) / D.vz; // bola datang: waktu ke kontak
    else if (D.ph === 'serve' && D.srv === k && D.toss) { // servis: waktu sampai bola lemparan turun ke tinggi bat (bat menunggu sedikit di bawah tinggi kontak)
      const h = D.by - b.y - .05, q = D.vy * D.vy + 2 * G * h;
      tau = q > 0 ? (D.vy + Math.sqrt(q)) / G * (D.ts || 1) : 0;
      if (tau >= .55) { tKontak = tau; return -.25; } // bola masih naik: bat sudah sedikit ditarik
    }
    if (tau > 0 && tau < .55) { tKontak = tau; return tau > .17 ? -halus((.55 - tau) / .38) : -((tau / .17) ** 1.4); }
    const u = tKontak = A.u;
    return u < .14 ? 1 - (1 - u / .14) ** 2 : u < .3 ? 1 : u < .62 ? 1 - halus((u - .3) / .32) : 0;
  }

  // ---------- konfeti ----------
  // Kertas kecil berputar yang jatuh pelan dan bergoyang, lalu tergeletak di lantai (atau di meja) sampai memudar. Satu InstancedMesh.
  const NK = 900, konf = Array.from({length: NK}, () => ({p: V3(), v: V3(), ax: V3(), a: 0, w: 0, f: 0, ph: 0, hidup: 0, diam: false}));
  const konfM = new THREE.InstancedMesh(new THREE.PlaneGeometry(.034, .022), new THREE.MeshStandardMaterial({roughness: .55, metalness: .25, side: THREE.DoubleSide}), NK);
  konfM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); konfM.frustumCulled = false; konfM.count = 0; scene.add(konfM);
  const WARNA_KONF = [0xffd23f, 0xff4d6d, 0x3ec1ff, 0x5ee173, 0xffffff, 0xff9a3c, 0xb388ff], _o = new THREE.Object3D(), _qk = new THREE.Quaternion(), _ck = new THREE.Color();
  for (let i = 0; i < NK; i++) konfM.setColorAt(i, _ck.setHex(WARNA_KONF[i % WARNA_KONF.length]));
  let iKonf = 0, konfTunda = 0, konfAda = 0;
  function taburKonfeti(n, cx, cz, lx, lz) { // n potong di atas kotak (cx ± lx, cz ± lz)
    for (let j = 0; j < n; j++) {
      const q = konf[iKonf++ % NK];
      q.p.set(cx + (Math.random() * 2 - 1) * lx, 2.4 + Math.random() * 2.6, cz + (Math.random() * 2 - 1) * lz);
      q.v.set((Math.random() - .5) * .6, -Math.random() * .5, (Math.random() - .5) * .6);
      q.ax.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); q.a = Math.random() * 6; q.w = 6 + Math.random() * 10;
      q.f = 1.5 + Math.random() * 2.5; q.ph = Math.random() * 6; q.hidup = 9 + Math.random() * 4; q.diam = false;
    }
    konfAda = Math.min(NK, konfAda + n);
  }
  function geserKonfeti(dt) {
    if (konfAda <= 0) return;
    let maks = 0;
    for (let i = 0; i < NK; i++) {
      const q = konf[i];
      if (q.hidup <= 0) { _o.scale.setScalar(0); _o.position.set(0, -9, 0); _o.updateMatrix(); konfM.setMatrixAt(i, _o.matrix); continue; }
      q.hidup -= dt; maks = i + 1;
      if (!q.diam) {
        q.v.y += (-.75 - q.v.y) * ease(dt, 2.5); // hambatan udara: jatuh pelan
        q.v.x += Math.sin(waktu * q.f + q.ph) * 1.2 * dt; q.v.z += Math.cos(waktu * q.f * .8 + q.ph) * 1.2 * dt; q.v.x *= 1 - dt * .8; q.v.z *= 1 - dt * .8;
        q.p.addScaledVector(q.v, dt); q.a += q.w * dt;
        const meja = Math.abs(q.p.x) < TW / 2 && Math.abs(q.p.z) < TL / 2 && q.p.y > TY - .05, alas = (meja ? TY : 0) + .004 + (podium.visible ? tinggiPodium(q.p.x, q.p.z) : 0);
        if (q.p.y < alas) { q.p.y = alas; q.diam = true; q.ax.set(1, 0, 0); q.a = -Math.PI / 2 + (Math.random() - .5) * .3; }
      }
      _o.position.copy(q.p); _o.quaternion.setFromAxisAngle(q.ax, q.a); if (q.diam) _o.quaternion.premultiply(_qk.setFromAxisAngle(AY, q.ph));
      _o.scale.setScalar(clamp(q.hidup / 1.5)); _o.updateMatrix(); konfM.setMatrixAt(i, _o.matrix);
    }
    konfM.count = maks; konfM.instanceMatrix.needsUpdate = true; if (!maks) konfAda = 0;
  }

  // ---------- kembang api: ledakan berwarna di atas, pancuran percik di sisi podium ----------
  const NA = 1400, apiPos = new Float32Array(NA * 3), apiCol = new Float32Array(NA * 3), api_ = Array.from({length: NA}, () => ({p: V3(), v: V3(), c: new THREE.Color(), hidup: 0, max: 1, hambat: 1}));
  const apiG = new THREE.BufferGeometry(); apiG.setAttribute('position', new THREE.BufferAttribute(apiPos, 3)); apiG.setAttribute('color', new THREE.BufferAttribute(apiCol, 3));
  const apiP = new THREE.Points(apiG, new THREE.PointsMaterial({size: .11, map: titik, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}));
  apiP.frustumCulled = false; scene.add(apiP);
  let iApi = 0, apiAda = false;
  const WARNA_API = [0xffd23f, 0xff4d6d, 0x3ec1ff, 0x7cff8a, 0xffffff, 0xff8a3c, 0xc08bff];
  function percik(x, y, z, vx, vy, vz, warna, hidup, hambat = 1) {
    const q = api_[iApi++ % NA]; q.p.set(x, y, z); q.v.set(vx, vy, vz); q.c.setHex(warna); q.hidup = q.max = hidup; q.hambat = hambat; apiAda = true;
  }
  function ledak(x, y, z, n = 110) { // satu ledakan: bola percik yang mengembang, dua warna
    const c1 = WARNA_API[Math.floor(Math.random() * WARNA_API.length)], c2 = Math.random() < .5 ? 0xffffff : WARNA_API[Math.floor(Math.random() * WARNA_API.length)], v = 2.6 + Math.random() * 1.4;
    for (let j = 0; j < n; j++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 2 * Math.PI, r = Math.sqrt(1 - u * u), k = v * (.85 + Math.random() * .3);
      percik(x, y, z, r * Math.cos(a) * k, u * k + .3, r * Math.sin(a) * k, j % 3 ? c1 : c2, 1.1 + Math.random() * .8, 2.2);
    }
  }
  function geserApi(dt) {
    if (!apiAda) return;
    let ada = false;
    for (let i = 0; i < NA; i++) {
      const q = api_[i];
      if (q.hidup > 0) {
        ada = true; q.hidup -= dt; q.v.multiplyScalar(Math.exp(-q.hambat * dt)); q.v.y -= 2.4 * dt; q.p.addScaledVector(q.v, dt);
        const f = clamp(q.hidup / q.max), kd = f * f * (.75 + .25 * Math.sin(waktu * 40 + i)); // memudar dan berkelip
        apiPos[i * 3] = q.p.x; apiPos[i * 3 + 1] = q.p.y; apiPos[i * 3 + 2] = q.p.z; apiCol[i * 3] = q.c.r * kd; apiCol[i * 3 + 1] = q.c.g * kd; apiCol[i * 3 + 2] = q.c.b * kd;
      } else { apiPos[i * 3 + 1] = -9; apiCol[i * 3] = apiCol[i * 3 + 1] = apiCol[i * 3 + 2] = 0; }
    }
    apiG.attributes.position.needsUpdate = apiG.attributes.color.needsUpdate = true; apiAda = ada;
  }

  // ---------- podium ----------
  // Tiga balok (2 - 1 - 3 dari kiri penonton) di tengah lapangan; meja, bola, dan kedua pemain disembunyikan selama upacara.
  // Tokoh podium dimuat sendiri (tanpa lengan orang pertama), dipose Gerak.pose seperti pemain di ujung meja (s = 1), lalu
  // seluruh rangkanya diputar 180° dan dipindah ke atas baloknya: menghadap penonton dan kamera. Medali tergantung di dada; juara mengangkat piala.
  const POD = [{x: 0, h: .52, z: 0}, {x: -1.02, h: .36, z: .06}, {x: 1.02, h: .24, z: .1}], LEBAR_POD = .96, DALAM_POD = .8;
  const podium = new THREE.Group(); podium.visible = false; scene.add(podium);
  const tinggiPodium = (x, z) => { if (Math.abs(z) > DALAM_POD / 2 + .1) return 0; for (const b of POD) if (Math.abs(x - b.x) < LEBAR_POD / 2) return b.h; return 0; };
  const WARNA_MEDALI = [0xe3b341, 0xc9ced6, 0xc0773d];
  const mukaPod = POD.map((b, i) => canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1d2433'); gr.addColorStop(1, '#0d1119'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#' + WARNA_MEDALI[i].toString(16).padStart(6, '0'); g.fillRect(0, 0, w, 14);
    g.font = `800 ${150 - i * 10}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), w / 2, h * .56);
  }));
  const bahanPod = new THREE.MeshStandardMaterial({color: 0x161c28, roughness: .5, metalness: .2}), atasPod = new THREE.MeshStandardMaterial({color: 0xc9ced8, roughness: .7});
  POD.forEach((b, i) => {
    const mf = new THREE.MeshStandardMaterial({map: mukaPod[i], roughness: .45, emissiveMap: mukaPod[i], emissive: 0xffffff, emissiveIntensity: .25});
    const m = new THREE.Mesh(new THREE.BoxGeometry(LEBAR_POD, b.h, DALAM_POD), [bahanPod, bahanPod, atasPod, bahanPod, mf, bahanPod]);
    m.position.set(b.x, b.h / 2, b.z); podium.add(m); // tanpa bayangan: peta bayangan lampu utama terlalu kasar untuk bidang sekecil ini
    const lis = new THREE.Mesh(new THREE.BoxGeometry(LEBAR_POD + .02, .02, DALAM_POD + .02), new THREE.MeshStandardMaterial({color: WARNA_MEDALI[i], metalness: .9, roughness: .3}));
    lis.position.set(b.x, b.h - .01, b.z); podium.add(lis);
  });
  // karpet dan lampu sorot
  const karpet = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), new THREE.MeshStandardMaterial({color: 0x7a1020, roughness: .9})); karpet.rotation.x = -Math.PI / 2; karpet.position.set(0, .012, .6); karpet.receiveShadow = true; podium.add(karpet);
  const sorot = [-1, 0, 1].map(i => { const l = new THREE.SpotLight(0xfff4e0, 0, 14, .36, .55, 1.2); l.position.set(i * 1.6, 7.5, 3.2); l.target.position.set(POD[[1, 0, 2][i + 1]].x, 1, 0); podium.add(l, l.target); return l; });
  // piala: cawan bubut emas dengan dua pegangan di atas kaki bertingkat
  const emas = new THREE.MeshStandardMaterial({color: 0xf0c048, metalness: 1, roughness: .22});
  const piala = new THREE.Group();
  const profil = [[0, 0], [.07, 0], [.07, .03], [.05, .035], [.045, .06], [.02, .07], [.016, .12], [.03, .135], [.07, .16], [.085, .21], [.088, .27], [.08, .27], [.075, .215], [.06, .17], [0, .15]].map(([x, y]) => new THREE.Vector2(x, y));
  piala.add(new THREE.Mesh(new THREE.LatheGeometry(profil, 40), emas));
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(.045, .008, 8, 20, Math.PI * 1.2), emas); h.position.set(sx * .085, .215, 0); h.rotation.z = sx > 0 ? -Math.PI * .6 : Math.PI * .6 + Math.PI * .0; if (sx < 0) h.rotation.y = Math.PI; piala.add(h); }
  const alasPiala = new THREE.Mesh(new THREE.BoxGeometry(.13, .04, .13), new THREE.MeshStandardMaterial({color: 0x1b1b1f, roughness: .4})); alasPiala.position.y = -.02; piala.add(alasPiala);
  piala.visible = false; scene.add(piala);
  // medali: koin dengan pita yang tergantung dari leher (V)
  const medali = WARNA_MEDALI.map((c, i) => {
    const g = new THREE.Group(), bahan = new THREE.MeshStandardMaterial({color: c, metalness: .75, roughness: .3, emissive: c, emissiveIntensity: .22});
    const koin = new THREE.Mesh(new THREE.CylinderGeometry(.036, .036, .006, 28), bahan); koin.rotation.x = Math.PI / 2; koin.position.set(0, 0, 0); g.add(koin);
    const pita = new THREE.MeshStandardMaterial({color: [0xd61f3c, 0x1f5fd6, 0x1f9d55][i], roughness: .8, side: THREE.DoubleSide});
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(.028, .25), pita); p.position.set(sx * .048, .12, -.02); p.rotation.z = sx * -.4; p.rotation.x = -.3; g.add(p); }
    g.visible = false; scene.add(g); return g;
  });
  for (const o of [piala, ...medali]) redam(o);
  const PODTANGAN = [.4, .66, .16]; // sasaran tangan pemukul perak/perunggu: [ke samping, tinggi (m), ke depan] dari jangkar badan
  const slot = [null, null, null]; // {T: tokoh, G: Gerak, emo: {jenis, t, o}, id}
  let upac = null; // {t: waktu sejak mulai, daftar} selama upacara berjalan
  async function isiSlot(i, d) {
    if (slot[i]) { slot[i].T.buang(); slot[i] = null; }
    if (!d) return;
    let dasar = d.rupa && d.rupa.tokoh || d.id; if (!SERAGAM[dasar]) dasar = 'tamu';
    const srg = {...SERAGAM[dasar], ...(d.rupa && d.rupa.seragam)}, kunci = upac;
    try {
      const T = await muatTokoh(dasar, srg);
      if (upac !== kunci || !upac) { T.buang(); return; }
      redam(T.g); scene.add(T.g);
      slot[i] = {T, G: new Gerak(T, {skala: SKALA_TP, sdf: jarakBat}), o: saluran(), t: Math.random() * 2, hs: d.kidal ? -1 : 1};
      for (let n = 0; n < 24; n++) posePodium(i, .05); // biar badannya sudah tenang sebelum tampil
    } catch (e) { console.warn('Tokoh podium gagal dimuat', e); }
  }
  const _lk = V3(), _hp = V3(), _bnp = V3(), _wq = new THREE.Quaternion();
  function posePodium(i, dt) {
    const S = slot[i]; if (!S) return;
    const {T, G, o, hs} = S, b = POD[i]; S.t += dt;
    // gerak: juara mengangkat piala terus; perak dan perunggu bergantian melambai, berterima kasih, dan diam
    if (i === 0) nilaiEmosi('piala', S.t % EMOSI.piala.d, o, clamp(S.t / .8));
    else { const urut = i === 1 ? ['lambai', '', 'tepuk', ''] : ['', 'lambai', '', 'tepuk'], d = 2.6, k = Math.floor(S.t / d) % 4; nilaiEmosi(urut[k], S.t % d, o); }
    // tangan pemukul: piala diangkat di atas kepala, atau menggantung di samping paha
    // perak/perunggu: badan dijangkar di tengah balok dan tangan menggantung di samping paha, di luar badan (bukan di depan pinggul, lengan tertanam)
    const z0 = TL / 2 + .7, jangkar = i ? {x: 0, z: z0, w: 1} : null;
    if (i === 0) _hp.set(hs * .12, 1.95 + .03 * Math.sin(S.t * 3), TL / 2 + .62); else _hp.set(hs * PODTANGAN[0], PODTANGAN[1], z0 - PODTANGAN[2]);
    muka(1, hs, 0, .2, .55, _bnp);
    T.g.worldToLocal(_lk.copy(camPos));
    G.pose({s: 1, hs, pusat: _hp, bn: _bnp, jarak: GENGGAM - .072 + .072 * SKALA_TP, geser: 0, bh: false, balik: 0, ayun: 0, e: {x: 0, y: 0}, look: _lk, play: false, dt, bola: null, emo: o, tegak: 1, jangkar});
    // putar 180° dan pindahkan ke atas balok
    T.g.rotation.set(0, Math.PI, 0); T.g.position.set(b.x + G.st.x, b.h, b.z + G.st.z); T.g.updateMatrixWorld(true);
    const R = G.R, hn = hs === 1 ? 'R' : 'L', Sd = G.sisi[hn];
    _wq.setFromRotationMatrix(T.g.matrixWorld);
    const M = medali[i]; M.visible = true; // medali: di depan dada, ikut putaran dada
    M.quaternion.copy(_wq).multiply(R.Q[G.i.tb[4]]); M.position.copy(R.X[G.i.tb[4]]).add(P.a.set(0, -.1 * G.u, .175 * G.u).applyQuaternion(R.Q[G.i.tb[4]])); T.g.localToWorld(M.position);
    if (i === 0) { piala.visible = true; piala.position.copy(R.X[Sd.b.pt]); T.g.localToWorld(piala.position); piala.position.y += .05; piala.rotation.set(0, S.t * .3, 0); }
  }
  function upacara(daftar) {
    upac = daftar ? {t: 0, daftar, n: 0} : null;
    for (let i = 0; i < 3; i++) isiSlot(i, daftar && daftar[i]);
    if (!daftar) { for (const m of medali) m.visible = false; piala.visible = false; }
    else { konfTunda += 700; ledakTunda += 6; }
  }
  let ledakTunda = 0, tLedak = 0, tLedakLalu = 0, rayaT = 0;

  const api = {
    setQuality,
    get tokoh() { return tokoh; }, // untuk uji otomatis
    get podium() { return {slot, medali, piala}; },
    setLook, // setLook(sisi, id tokoh): pemain, tamu, cepat, mesin, rina, bayu, dimas, sari, juara
    get quality() { return quality; },
    burst(p, color, n = 16, speed = 1.6) {
      let k = 0;
      for (const q of parts) {
        if (q.life > 0) continue;
        q.p = [p.x, p.y, p.z]; q.c.setHex(color); q.life = q.max = .3 + Math.random() * .3;
        q.v.set(Math.random() - .5, Math.random() * .8, Math.random() - .5).normalize().multiplyScalar(speed * (.4 + Math.random()));
        if (++k >= n) break;
      }
    },
    kick(a) { shake = Math.max(shake, a); },
    cheer(a) { cheer = Math.max(cheer, a); },
    emosi(k, jenis) { mulaiEmo(k, jenis); }, emo, // paksa satu ekspresi (uji otomatis)
    clearTrail() { hist.length = 0; },
    tema(c) { arena.tema(c); }, // warna dan tulisan papan LED sesuai kompetisi (null = bawaan)
    konfeti(n) { konfTunda += n; if (n >= 400) ledakTunda += 4; }, // ditabur di frame berikutnya, di atas pemenang (atau podium); kemenangan besar ditambah kembang api
    // daftar: [emas, perak, perunggu], tiap butir {id, pemain?, rupa?, kidal?} atau null; null = upacara selesai
    upacara,
    // F: {D: bola dan fase, bats: {h, g}, views: [{side: 'h'|'g'|'tv', x, y, w, h}], hands: {h, g}, eyes: {h, g}: geseran kepala {x, y} m,
    //     inGame, dt, reduced, anim: {h, g}: true = bat sisi itu digerakkan komputer (diberi animasi ayunan)}
    draw(F) {
      const {D, dt} = F, W = cv.clientWidth, H = cv.clientHeight, sz = renderer.getSize(new THREE.Vector2());
      if (sz.x !== W || sz.y !== H || !resized) {
        renderer.setSize(W, H, false); resized = true;
        if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H); }
      }
      waktu += dt;
      const pdt = Math.min(dt, .05), live = F.inGame && (D.ph === 'serve' || D.ph === 'play');
      arena.skor(D);

      // ---------- bola ----------
      // awal servis: bola (dan tangan bebas yang memegangnya) naik dari bawah ke tempat servis, tidak muncul tiba-tiba
      tServis = live && D.ph === 'serve' && !D.toss ? tServis + dt : 0;
      const by = D.by + BR * (BIG - 1) - (tServis > 0 && !D.hold ? .34 * (1 - halus(clamp(tServis / .34))) : 0); // bola tergambar lebih besar tetap duduk di meja
      ball.visible = live; ball.position.set(D.bx, by, D.bz);
      if (D.ph === 'play') { // putaran terlihat: topspin/backspin mengelilingi sumbu mendatar tegak lurus arah terbang, sidespin mengelilingi sumbu tegak
        const vh = Math.hypot(D.vx, D.vz);
        if (vh > .1) ball.rotateOnWorldAxis(P.a.set(D.vz / vh, 0, -D.vx / vh), (D.w * 34 + vh * 1.5) * pdt);
        if (D.ws) ball.rotateOnWorldAxis(AY, D.ws * 30 * pdt);
      }
      ball.material.emissive.setHex(D.wl > .25 ? 0xff3d00 : D.wl < -.25 ? 0x2a7fff : 0xff7a00);
      const onTable = Math.abs(D.bx) < TW / 2 && Math.abs(D.bz) < TL / 2, lantai = onTable ? TY : 0;
      bayangBola.visible = live && !cfg.shadow; bayangBola.position.set(D.bx, lantai + .004, D.bz);
      bayangBola.material.opacity = clamp(1 - (D.by - lantai) / 1.5); bayangBola.scale.setScalar(1 + (D.by - lantai) * .8);
      if (D.ph === 'play') { hist.unshift([D.bx, by, D.bz]); if (hist.length > NJ) hist.length = NJ; } else hist.length = 0;
      warnaJejak.setHex(D.wl > .25 ? 0xff5a2a : D.wl < -.25 ? 0x4c9dff : 0xffc27a);
      // pantulan di meja: cincin yang melebar
      if (D.ph === 'play' && vyLalu < 0 && D.vy > 0 && onTable && D.by < TY + .15 && !F.reduced) { const c = pantul[iPantul++ % pantul.length]; c.t = 0; c.m.position.set(D.bx, TY + .003, D.bz); }
      vyLalu = D.ph === 'play' ? D.vy ?? 0 : 0;
      for (const c of pantul) { c.t += dt * 3.2; c.m.visible = c.t < 1; if (c.m.visible) { c.m.scale.setScalar(1 + c.t * 2.2); c.m.material.opacity = .55 * (1 - c.t); } }
      marker.visible = live && D.ph === 'play' && D.bn === 0 && !!D.last;
      if (marker.visible) { marker.position.set(D.tx, TY + .004, D.tz); marker.material.color.setHex(COLOR[D.last]); marker.scale.setScalar(1 + .15 * Math.sin(waktu * 11)); }

      // partikel
      for (let i = 0; i < NP; i++) {
        const q = parts[i];
        if (q.life > 0) { q.life -= dt; q.v.y -= 6 * dt; q.p[0] += q.v.x * dt; q.p[1] += q.v.y * dt; q.p[2] += q.v.z * dt; }
        const f = q.life > 0 ? clamp(q.life / q.max) : 0;
        partPos.set(q.life > 0 ? q.p : [0, -9, 0], i * 3); partCol[i * 3] = q.c.r * f; partCol[i * 3 + 1] = q.c.g * f; partCol[i * 3 + 2] = q.c.b * f;
      }
      partG.attributes.position.needsUpdate = partG.attributes.color.needsUpdate = true;
      cheer = Math.max(0, cheer - dt); arena.update(dt, waktu, cheer);
      // ---------- selebrasi dan upacara ----------
      const podiumOn = !!(F.upacara && upac);
      podium.visible = podiumOn; meja.visible = !podiumOn;
      if (!podiumOn) { for (const m of medali) m.visible = false; piala.visible = false; }
      rayaT = F.rayakan ? rayaT + dt : 0;
      const Tr = F.rayakan && tokoh[F.rayakan.sisi], fokus = podiumOn ? P.tgt.set(0, 0, .3) : Tr && Tr.G.st ? P.tgt.set(Tr.G.st.x, 0, Tr.G.st.z) : P.tgt.set(0, 0, 0);
      if (konfTunda > 0) { const n = Math.min(konfTunda, Math.ceil(900 * dt) + 40); konfTunda -= n; taburKonfeti(n, fokus.x, fokus.z, podiumOn ? 2.4 : 1.9, podiumOn ? 1.4 : 1.9); }
      if (podiumOn) {
        upac.t += dt;
        if (upac.t < 7 && !F.reduced) for (const sx of [-1, 1]) for (let j = Math.round(dt * 160); j > 0; j--) // pancuran percik di kedua sisi podium
          percik(sx * 1.85, .06, .25, (Math.random() - .5) * .5, 3.6 + Math.random() * 1.4, (Math.random() - .5) * .5, Math.random() < .3 ? 0xffffff : 0xffc24a, .7 + Math.random() * .4, .8);
        if (upac.t > 2 && upac.t > tLedak) { ledakTunda++; tLedak = upac.t + 1.6 + Math.random() * 1.8; } // ledakan berkala sepanjang upacara
        for (let i = 0; i < 3; i++) posePodium(i, pdt);
        for (const l of sorot) l.intensity = 90 * halus(clamp(upac.t / 1.2));
      } else tLedak = 0;
      if (ledakTunda > 0 && waktu > tLedakLalu + .32 && !F.reduced) {
        ledakTunda--; tLedakLalu = waktu;
        ledak(fokus.x + (Math.random() - .5) * 5, 3.4 + Math.random() * 1.6, (podiumOn ? -4.2 : fokus.z) + (Math.random() - .5) * 2.4);
      }
      geserKonfeti(dt); geserApi(dt);
      shake *= Math.exp(-14 * dt);

      const K = F.kam || KAM0; // bingkai kamera pemain (lihat bidik di physics.js)
      // ---------- bat dan tokoh ----------
      if (D.hits !== undefined && D.hits !== hitsLalu) {
        if (D.hits > hitsLalu && D.last && hitsLalu >= 0) {
          const A = ayun[D.last]; A.u = 0; A.daya = clamp(Math.hypot(D.vx, D.vz) / 7, .35, 1); A.top = D.wl || 0;
          emo[D.last === 'h' ? 'g' : 'h'].hop = 0; // lawannya melonjak kecil lalu mendarat siap bergerak (split step)
        }
        hitsLalu = D.hits;
      }
      // ---------- ekspresi ----------
      if (D.edges !== undefined && D.edges !== tepiLalu) { tepiLalu = D.edges; tTepi = 0; } tTepi += dt;
      const fase = F.inGame ? D.ph : 'menu';
      if (fase !== faseLalu) {
        if ((fase === 'point' && D.why !== 'let' || fase === 'over') && D.mode !== 'latihan') for (const k of ['h', 'g']) {
          const M = emo[k], mng = fase === 'over' ? (D.sl > D.sr) === (k === 'h') : D.pw === k;
          if (fase === 'point') M.runtun = mng ? Math.max(1, M.runtun + 1) : Math.min(-1, M.runtun - 1);
          mulaiEmo(k, pilihEmosi({menang: mng, why: D.why, rally: D.rally || 0, smash: D.shot === 'smash', untung: !!D.cord || tTepi < 1.2, penentu: Math.max(D.sl, D.sr) >= D.win - 1,
            runtun: Math.abs(M.runtun), akhir: fase === 'over', sifat: F.sifat && F.sifat[k]}));
        }
        if (fase === 'serve' && faseLalu !== 'point') emo.h.runtun = emo.g.runtun = 0; // pertandingan baru
        faseLalu = fase;
      }
      for (const k of ['h', 'g']) {
        const M = emo[k], o = M.o, servis = fase === 'serve' && D.srv === k, s = k === 'h' ? 1 : -1;
        const henti = fase === 'play' || servis; // reli mulai, atau harus memegang bola servis: ekspresi dipudarkan
        M.w += ((henti ? 0 : 1) - M.w) * ease(dt, 14); M.t += dt;
        if (M.jenis && (!nilaiEmosi(M.jenis, M.t, o, M.w) || henti && M.w < .02)) { M.jenis = ''; M.jeda = .5 + Math.random(); }
        if (!M.jenis) {
          nilaiEmosi('', 0, o);
          M.jeda -= dt; M.iseng -= dt;
          if (fase === 'over' && M.jeda < 0) mulaiEmo(k, pilihEmosi({menang: (D.sl > D.sr) === (k === 'h'), akhir: true, sifat: F.sifat && F.sifat[k]})); // usai: selebrasi atau kecewa berulang
          else if (M.iseng < 0 && !henti && fase !== 'over' && !F.reduced) { mulaiEmo(k, pilihIseng()); M.iseng = 2.5 + Math.random() * 5; } // gerak iseng di antara poin dan di menu
        }
        // gerak kaki saat reli: lonjakan kecil ketika lawan memukul; bola tinggi = berjinjit sampai melompat selagi ancang-ancang
        M.hop += dt;
        if (M.hop < .3 && fase === 'play') { const u = M.hop / .3; o.lompat += .03 * Math.sin(Math.PI * u); o.hip -= .018 * Math.sin(Math.PI * u) ** 2; }
      }
      for (const k of ['h', 'g']) {
        const s = k === 'h' ? 1 : -1, b = F.bats[k], m = bats[k], e = F.eyes[k], hs = F.hands[k] === 'L' ? -1 : 1, T = tokoh[k], A = ayun[k];
        A.u += dt;
        bh[k] = backhand(k, b.x, F.hands[k], bh[k]);
        balik[k] += ((bh[k] ? 1 : 0) - balik[k]) * ease(pdt, 14);
        const roll = s * hs * b.r, tutup = s * b.p; // roll ke arah luar, bilah menutup
        // ayunan (hanya bat yang digerakkan komputer)
        gaya.fill(0); let fs = 0;
        if (F.anim && F.anim[k]) {
          fs = faseAyun(k, D, b);
          const G = AYUN[bh[k] ? 'bh' : 'fh'], dorong = fs > 0 && A.top < -.25;
          const src = fs < 0 ? G.anc : dorong ? G.dorong : G.lanjut, kuat = Math.abs(fs) * (fs < 0 ? .85 : .55 + .5 * A.daya);
          for (let i = 0; i < 5; i++) gaya[i] = src[i] * kuat;
          gaya[2] += .16 * Math.exp(-((tKontak / .08) ** 2)); // fisika menilai kena saat bola masih ~20 cm di depan bat: di sekitar kontak bat tampil maju menyambut bola
          if (fs > 0 && !dorong) gaya[1] += .1 * fs * Math.max(0, A.top); // topspin: lanjutan lebih tinggi
          fs *= fs < 0 ? .85 : .55 + .5 * A.daya;
        }
        m.position.set(b.x + s * hs * gaya[0], b.y + gaya[1], b.z - s * gaya[2]);
        const M = emo[k], eo = M.o;
        if (fs < 0 && D.ph === 'play') eo.lompat += -fs * .1 * clamp((b.y - 1.14) / .22); // bola tinggi: melompat menyambutnya
        if (eo.wBat > 0 && F.anim && F.anim[k]) m.position.lerp(P.a.set(M.jx + s * hs * eo.Bat[0], eo.Bat[1], M.jz - s * eo.Bat[2]), eo.wBat); // ekspresi dengan bat (hanya tokoh komputer)
        const tb = halus(balik[k]), hn = hs === 1 ? 'R' : 'L';
        m.visible = F.inGame || !!T;
        const servis = live && D.ph === 'serve' && D.srv === k, pegang = servis && !D.toss;
        if (live) P.look.set(D.bx, by, D.bz); else P.look.set(0, 1.45, -s * 2.2); // di luar reli: menatap lawan
        // tokoh utuh: muka bilah sedikit menutup dan berputar ke dalam (forehand) atau ke luar (backhand); ujung bilah ikut lengan.
        // Roll pemain memutar bilah di genggaman: sedikit saja di tokoh utuh
        const tbT = T ? T.G.balikBadan(m.position, s, hs, tb, pdt) : tb; // putaran tangan tokoh utuh mengikuti letak badannya
        muka(s, hs, tbT, clamp(lerp(.2, .12, tbT) + tutup + gaya[3], -1.1, 1.1), lerp(.55, -.35, tbT) + gaya[4], P.bn);
        if (T) {
          T.G.pose({s, hs, pusat: m.position, bn: P.bn, jarak: GENGGAM - .072 + .072 * SKALA_TP, geser: .4 * roll * s * hs * P.bn.z, bh: bh[k], balik: tbT, ayun: fs, e, look: P.look,
            play: D.ph === 'play', dt: pdt, bola: servis ? {pos: P.bola.set(D.bx, by, D.bz), r: BR * BIG, pegang, lempar: !pegang} : null, emo: eo,
            jangkar: eo.wBat > 0 && F.anim && F.anim[k] ? {x: M.jx, z: M.jz, w: eo.wBat} : null});
          bayangKaki[k].position.set(T.G.st.x, .012, T.G.st.z);
        }
        arahBat(T && T.G.bu[hn], P.bn, QB[k].tp);
        // orang pertama: lengan digambar BIG kali (sama dengan bat dan bola), jadi semua titik dibagi BIG sebelum dipose. Bahu ada di bawah kamera
        muka(s, hs, tb, clamp(tutup, -1.1, 1.1), lerp(.15, -.1, tb), P.bn);
        // tangan bebas orang pertama: memegang bola, lalu setelah melempar ikut naik sebentar dan turun keluar layar (tidak hilang seketika)
        const lp = lepas[k]; let bebas = pegang, kepal = false;
        if (pegang) { lp.t = 0; lp.pos.set(D.bx, by, D.bz); P.b.copy(lp.pos); }
        else if (!live) lp.t = 9;
        else if (lp.t < .6) {
          lp.t += pdt; bebas = lp.t < .6;
          const turun = halus(clamp((lp.t - .14) / .44));
          P.b.copy(lp.pos); P.b.y += .12 * halus(clamp(lp.t / .12)) - .6 * turun; P.b.x -= s * hs * .14 * turun;
        }
        const EM = EMOSI[M.jenis];
        if (!bebas && EM && EM.fp && M.w > .5) { // selebrasi sendiri: kepalan tangan bebas naik ke sudut bawah layar, lalu turun lagi
          const a = halus(clamp(M.t / .2)) * (1 - halus(clamp((M.t - (EM.d - .3)) / .3)));
          bebas = kepal = a > .02; P.b.set(-s * hs * .42, .62 + .36 * a + .03 * Math.sin(M.t * 14) * clamp(1.4 - M.t), s * 1.75);
        }
        if (T) T.GA.poseLengan({s, hs, pusat: P.gp.copy(m.position).divideScalar(BIG), bn: P.bn, jarak: GENGGAM, geser: .7 * roll * s * hs * P.bn.z, balik: tb,
          kam: P.kam.set(s * e.x, EYE_Y + e.y, s * EYE_Z).divideScalar(BIG), bawah: BAWAH[k], dt: pdt, bebas: bebas ? {pos: P.b.divideScalar(BIG), r: BR, kepal} : null});
        arahBat(T && T.GA.bu[hn], P.bn, QB[k].fp);
        if (!T) continue;
        T.a.meshes['kulit.' + (hs === 1 ? 'L' : 'R')].visible = bebas;
      }

      // ---------- kamera dan gambar ----------
      const post = cfg.post && composer && F.views.length === 1; // pasca-proses hanya di Ultra
      renderer.setScissorTest(!post);
      for (const v of F.views) {
        const x = v.x * W, y = v.y * H, w = v.w * W, h = v.h * H;
        if (!post) { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); }
        cam.aspect = w / h;
        const pamer = !F.inGame, tv = v.side === 'tv' || pamer, s = v.side === 'h' ? 1 : -1;
        let gx = 0, gy = 0;
        if (pamer && !podiumOn && !F.rayakan) { // menu: kamera mengitari meja pelan-pelan. Meja dan kedua pemain dipaskan ke bagian layar yang tidak tertutup menu (F.aman, pecahan layar):
          // jarak dan sudut lensa dipilih supaya muat di sana, lalu lensa digeser supaya pusat pandang jatuh di tengah bagian itu
          const A = F.aman || AMAN0, fw = Math.max(.2, A.x1 - A.x0), fh = Math.max(.2, A.y1 - A.y0), sempit = fw * w / h, d = 5.6;
          // bagian bebas yang sempit (layar tegak): kamera tidak mengitari, hanya berayun di belakang ujung meja, supaya meja memanjang menjauhi kamera dan muat
          const tegak = clamp((1.15 - sempit) / .3), a = (waktu * .07 + .9) * (1 - tegak) + tegak * .42 * Math.sin(waktu * .09), r = 2.3 - .85 * tegak;
          cam.fov = clamp(2 * Math.atan(Math.max(r / d / sempit, 1.25 / d / fh)) * 180 / Math.PI, 20, 95);
          cam.position.set(Math.sin(a) * d, 2.1 + .3 * Math.sin(waktu * .11), Math.cos(a) * d); cam.lookAt(0, .95, 0);
          gx = A.x0 + A.x1 - 1; gy = 1 - A.y0 - A.y1;
        } else if (F.kamera) { // kamera bebas (uji otomatis)
          cam.fov = F.kamera.fov || 30; cam.position.set(...F.kamera.p); cam.lookAt(...F.kamera.l);
        } else if (podiumOn || F.rayakan) {
          // upacara: kamera maju pelan dari jauh ke depan podium dan sedikit berayun. Selebrasi: kamera siaran mengitari pemenang dari arah meja.
          // Bagian layar yang tertutup panel (F.aman) diatasi seperti kamera menu: sudut lensa dipaskan, lensa digeser ke tengah bagian bebas
          const A = podiumOn ? AMAN_UP : F.aman || AMAN0, fw = Math.max(.2, A.x1 - A.x0), fh = Math.max(.2, A.y1 - A.y0), sempit = fw * w / h;
          let r, tinggiSetengah, lebarSetengah;
          if (podiumOn) {
            const u = halus(clamp(upac.t / 3.5)), a = .16 * Math.sin(upac.t * .23);
            r = lerp(10, 7, u); tinggiSetengah = 1.4; lebarSetengah = 2;
            cam.position.set(Math.sin(a) * r, lerp(2.8, 1.9, u), .3 + Math.cos(a) * r); cam.lookAt(0, 1.45, .3);
          } else {
            const ss = F.rayakan.sisi === 'h' ? 1 : -1, ph = -.85 * Math.cos(rayaT * .2), u = halus(clamp(rayaT / 2.4));
            r = lerp(3.8, 2.6, u); tinggiSetengah = 1.05; lebarSetengah = .75;
            cam.position.set(fokus.x + Math.sin(ph) * r, lerp(1.9, 1.5, u), fokus.z - ss * Math.cos(ph) * r); cam.lookAt(fokus.x, 1.15, fokus.z);
          }
          cam.fov = clamp(2 * Math.atan(Math.max(tinggiSetengah / r / fh, lebarSetengah / r / sempit)) * 180 / Math.PI, 18, 80);
          gx = A.x0 + A.x1 - 1; gy = 1 - A.y0 - A.y1;
        } else if (tv) { // tayangan ulang: kamera siaran dari samping, mengikuti bola sedikit
          cam.fov = 40; cam.position.set(3.9 + .15 * Math.sin(waktu * .5), 2.0, 1.3); cam.lookAt(D.bx * .15, .95, D.bz * .3);
        } else {
          const e = F.eyes[v.side], ex = s * e.x; // kamera orang pertama ikut kepala pemain (digeser, tidak diputar: pemetaan tangan tetap berlaku)
          cam.fov = Math.atan(K.tv) * 360 / Math.PI; cam.position.set(ex + (Math.random() - .5) * shake, EYE_Y + e.y + (Math.random() - .5) * shake, s * EYE_Z);
          cam.lookAt(ex, LOOK_Y + e.y, s * LOOK_Z);
        }
        cam.updateProjectionMatrix(); cam.updateMatrixWorld(); camPos.setFromMatrixPosition(cam.matrixWorld);
        if (gx || gy) { cam.projectionMatrix.elements[8] = -gx; cam.projectionMatrix.elements[9] = -gy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
        if (!tv && !F.kamera && K.cy) { // lensa geser: bingkai naik (layar tegak) atau turun (layar lebar yang diperbesar); sumbu pandang dan tepi bawah tetap
          cam.projectionMatrix.elements[9] = K.cy / K.tv; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        }
        // jejak bola: pita selebar bola yang menghadap kamera ini
        jejak.visible = hist.length > 2 && !F.reduced;
        if (jejak.visible) for (let i = 0; i < NJ; i++) {
          const p = hist[Math.min(i, hist.length - 1)], q = hist[Math.min(i + 1, hist.length - 1)], f = i < hist.length - 1 ? (1 - i / (hist.length - 1)) ** 1.5 : 0;
          P.a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); P.b.set(p[0], p[1], p[2]).sub(camPos); P.c.crossVectors(P.a, P.b);
          if (P.c.lengthSq() < 1e-12) P.c.set(0, 1, 0); P.c.normalize().multiplyScalar(BR * BIG * .7 * (.25 + .75 * f));
          jejakPos.set([p[0] + P.c.x, p[1] + P.c.y, p[2] + P.c.z, p[0] - P.c.x, p[1] - P.c.y, p[2] - P.c.z], i * 6);
          const c = f * .28; jejakCol.set([warnaJejak.r * c, warnaJejak.g * c, warnaJejak.b * c, warnaJejak.r * c, warnaJejak.g * c, warnaJejak.b * c], i * 6);
        }
        if (jejak.visible) jejakG.attributes.position.needsUpdate = jejakG.attributes.color.needsUpdate = true;
        for (const k of ['h', 'g']) {
          const mine = !tv && !F.kamera && k === v.side, T = tokoh[k];
          bats[k].quaternion.copy(mine ? QB[k].fp : QB[k].tp); bats[k].scale.setScalar(mine ? BIG : SKALA_TP);
          if (T) { T.t.g.visible = !mine && !podiumOn; T.a.g.visible = mine && !podiumOn; }
          bats[k].visible = bats[k].visible && !podiumOn;
          bayangKaki[k].visible = !!T && !mine && !cfg.shadow && !podiumOn;
        }
        // bola tembus pandang: di sudut pandang pemain, bola yang tertutup bat atau lengan sendiri tetap terlihat samar
        hantu.visible = live && !tv && !F.kamera && D.bz * s > .2; if (hantu.visible) hantu.position.copy(ball.position);
        if (post) { renderer.setViewport(0, 0, W, H); composer.render(dt); } else renderer.render(scene, cam);
      }
    }
  };
  setQuality('sedang');
  return api;
}
