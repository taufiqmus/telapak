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
  const AMAN0 = {x0: 0, y0: 0, x1: 1, y1: 1};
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

  const api = {
    setQuality,
    get tokoh() { return tokoh; }, // untuk uji otomatis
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
            play: D.ph === 'play', dt: pdt, bola: servis ? {pos: P.bola.set(D.bx, by, D.bz), r: BR * BIG, pegang, lempar: !pegang} : null, emo: eo});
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
        if (pamer) { // menu: kamera mengitari meja pelan-pelan. Meja dan kedua pemain dipaskan ke bagian layar yang tidak tertutup menu (F.aman, pecahan layar):
          // jarak dan sudut lensa dipilih supaya muat di sana, lalu lensa digeser supaya pusat pandang jatuh di tengah bagian itu
          const A = F.aman || AMAN0, fw = Math.max(.2, A.x1 - A.x0), fh = Math.max(.2, A.y1 - A.y0), sempit = fw * w / h, d = 5.6;
          // bagian bebas yang sempit (layar tegak): kamera tidak mengitari, hanya berayun di belakang ujung meja, supaya meja memanjang menjauhi kamera dan muat
          const tegak = clamp((1.15 - sempit) / .3), a = (waktu * .07 + .9) * (1 - tegak) + tegak * .42 * Math.sin(waktu * .09), r = 2.3 - .85 * tegak;
          cam.fov = clamp(2 * Math.atan(Math.max(r / d / sempit, 1.25 / d / fh)) * 180 / Math.PI, 20, 95);
          cam.position.set(Math.sin(a) * d, 2.1 + .3 * Math.sin(waktu * .11), Math.cos(a) * d); cam.lookAt(0, .95, 0);
          gx = A.x0 + A.x1 - 1; gy = 1 - A.y0 - A.y1;
        } else if (F.kamera) { // kamera bebas (uji otomatis)
          cam.fov = F.kamera.fov || 30; cam.position.set(...F.kamera.p); cam.lookAt(...F.kamera.l);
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
          if (T) { T.t.g.visible = !mine; T.a.g.visible = mine; }
          bayangKaki[k].visible = !!T && !mine && !cfg.shadow;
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
