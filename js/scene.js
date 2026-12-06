// Tampilan 3D: merangkai arena (arena.js), meja-bola-bat (alat.js), dan tokoh manusia (tokoh.js + gerak.js), plus efek dan kamera.
// Tidak tahu apa-apa soal aturan permainan: hanya menggambar keadaan yang diberikan main.js lewat draw(F).
// Tingkat grafis bisa diganti saat main (setQuality): yang berubah resolusi, bayangan, kabut cahaya, dan pasca-proses.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import {TL, TW, TY, BR, BIG, EYE_Y, EYE_Z, LOOK_Y, LOOK_Z, FOV, clamp, backhand} from './physics.js';
import {buatMeja, buatBola, buatBat, canvasTex} from './alat.js';
import {buatArena} from './arena.js';
import {muatTokoh} from './tokoh.js';
import {Gerak} from './gerak.js';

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
  pemain: {kaus: COLOR.h, celana: 0x16213a, aksen: 0xffffff}, tamu: {kaus: COLOR.g, celana: 0x14161c, aksen: 0xffffff},
  cepat: {kaus: COLOR.g, celana: 0x14161c, aksen: 0x111111}, mesin: {kaus: 0x475569, celana: 0x1e293b, aksen: 0xf59e0b},
  rina: {kaus: 0x16a34a, celana: 0x111827, aksen: 0xffffff}, bayu: {kaus: 0xf59e0b, celana: 0x1f2937, aksen: 0x111111},
  dimas: {kaus: 0xeab308, celana: 0x0f172a, aksen: 0x2563eb}, sari: {kaus: 0xdb2777, celana: 0x1e1b4b, aksen: 0xffffff},
  juara: {kaus: 0xb91c1c, celana: 0x111111, aksen: 0xfacc15}
};
const GR = .11 * BIG; // titik genggam: jarak pusat bilah ke tengah kepalan di gagang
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
  async function setLook(k, id) {
    if (!SERAGAM[id]) id = k === 'h' ? 'pemain' : 'tamu';
    if (lookId[k] === id) return;
    lookId[k] = id;
    try {
      const [t, a] = await Promise.all([muatTokoh(id, SERAGAM[id]), muatTokoh(id, {...SERAGAM[id], lengan: 'LR'})]);
      if (lookId[k] !== id) { t.buang(); a.buang(); return; } // sudah diganti lagi selagi memuat
      if (tokoh[k]) { tokoh[k].t.buang(); tokoh[k].a.buang(); }
      for (const o of [t, a]) { redam(o.g); o.g.visible = false; scene.add(o.g); }
      for (const m of Object.values(a.meshes)) m.castShadow = false;
      a.g.scale.setScalar(BIG); // lengan orang pertama digambar BIG kali, sama dengan bat dan bola: proporsinya pas dan jangkauannya cukup
      tokoh[k] = {t, a, G: new Gerak(t), GA: new Gerak(a)};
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
  let shake = 0, cheer = 0, waktu = 0, hitsLalu = -1, vyLalu = 0, iPantul = 0;
  const bh = {h: false, g: false}, balik = {h: 0, g: 0}; // forehand/backhand per sisi (disimpan di sini supaya tayangan ulang juga benar) dan putaran bat yang dihaluskan
  const ayun = {h: {u: 9, daya: 0, top: 0}, g: {u: 9, daya: 0, top: 0}}; // ayunan lawan komputer: waktu sejak pukulan terakhir
  const P = {gp: V3(), bu: V3(), bn: V3(), look: V3(), sh: V3(), sh2: V3(), bola: V3(), a: V3(), b: V3(), c: V3(), tgt: V3()}, Qb = new THREE.Quaternion(), camPos = V3();
  const AY = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0);

  // Ayunan tampilan untuk bat yang digerakkan komputer: ancang-ancang ke belakang menjelang kontak, lalu lanjutan ayunan sesudahnya.
  // Tepat saat kontak geserannya nol, jadi posisi bat yang terlihat sama dengan posisi yang dinilai fisika.
  function geserAyun(k, D, b, hs, out) {
    const s = k === 'h' ? 1 : -1, A = ayun[k], kanan = s * hs, fh = bh[k] ? 0 : 1;
    out.set(0, 0, 0);
    if (D.ph === 'play' && D.last && D.last !== k && D.vz * s > .5) { // bola datang: waktu ke kontak
      const tau = (b.z - D.bz) / D.vz, w = tau > 0 && tau < .42 ? Math.sin(Math.PI * tau / .42) ** 1.3 : 0;
      out.x += w * kanan * (fh ? .16 : -.06); out.y -= w * (fh ? .09 : .04); out.z += w * s * (fh ? .24 : .13);
    }
    if (A.u < .5) { // lanjutan ayunan: maju, naik (lebih tinggi untuk topspin), menyilang badan
      const w = Math.sin(Math.PI * Math.min(1, A.u / .5)) * (1 - A.u / .5) * 1.6 * A.daya;
      out.x -= w * kanan * (fh ? .2 : -.16); out.y += w * (.12 + .12 * Math.max(0, A.top)); out.z -= w * s * .26;
    }
    return out;
  }

  const api = {
    setQuality,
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
      const by = D.by + BR * (BIG - 1); // bola tergambar lebih besar tetap duduk di meja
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

      // ---------- bat dan tokoh ----------
      if (D.hits !== undefined && D.hits !== hitsLalu) { if (D.hits > hitsLalu && D.last && hitsLalu >= 0) { const A = ayun[D.last]; A.u = 0; A.daya = clamp(Math.hypot(D.vx, D.vz) / 7, .35, 1); A.top = D.wl || 0; } hitsLalu = D.hits; }
      const menang = k => D.mode === 'latihan' || !F.inGame ? 0 : D.ph === 'point' && D.why !== 'let' ? (D.pw === k ? 1 : -1) : D.ph === 'over' ? ((D.sl > D.sr) === (k === 'h') ? 1 : -1) : 0;
      for (const k of ['h', 'g']) {
        const s = k === 'h' ? 1 : -1, b = F.bats[k], m = bats[k], e = F.eyes[k], hs = F.hands[k] === 'L' ? -1 : 1, T = tokoh[k], A = ayun[k];
        A.u += dt;
        bh[k] = backhand(k, b.x, F.hands[k], bh[k]);
        balik[k] += ((bh[k] ? 1 : 0) - balik[k]) * ease(pdt, 20);
        m.position.set(b.x, b.y, b.z);
        if (F.anim && F.anim[k]) m.position.add(geserAyun(k, D, b, hs, P.a));
        m.rotation.set(-b.p, 0, -b.r);
        m.userData.badan.rotation.y = (k === 'h' ? Math.PI : 0) + balik[k] * Math.PI * hs; // karet merah ke net saat forehand; backhand = bat dan tangan berputar bersama
        m.visible = F.inGame || !!T;
        // genggaman: titik di gagang, arah gagang -> bilah, dan arah telapak (= karet forehand)
        P.bu.set(0, 1, 0).applyQuaternion(m.quaternion); P.gp.copy(m.position).addScaledVector(P.bu, -GR);
        P.bn.set(0, 0, 1).applyQuaternion(Qb.copy(m.quaternion).multiply(m.userData.badan.quaternion));
        if (!T) continue;
        const servis = live && D.ph === 'serve' && D.srv === k, pegang = servis && !D.toss;
        if (live) P.look.set(D.bx, by, D.bz); else P.look.set(0, 1.45, -s * 2.2); // di luar reli: menatap lawan
        T.G.pose({s, hs, gp: P.gp, bu: P.bu, bn: P.bn, bh: bh[k], e, look: P.look, play: D.ph === 'play', dt: pdt,
          bola: servis ? {pos: P.bola.set(D.bx, by, D.bz), r: BR * BIG, pegang, lempar: !pegang} : null, menang: menang(k)});
        bayangKaki[k].position.set(T.G.st.x, .012, T.G.st.z);
        // orang pertama: bahu di bawah-depan kamera. Bat jauh = bahu ikut maju ke arah bat (badan condong), lengan tidak meregang.
        // Lengan digambar BIG kali, jadi semua titik dibagi BIG sebelum dipose.
        const ex = s * e.x, G = T.GA, pj = (G.sisi.R.la + G.sisi.R.lb) * .96 * BIG;
        P.sh.set(ex + s * hs * .36, EYE_Y - .85 + e.y, s * (EYE_Z + .3)); // cukup rendah supaya pangkal lengan selalu di bawah tepi layar
        const jauh = P.sh.distanceTo(P.gp) - pj;
        if (jauh > 0) P.sh.addScaledVector(P.a.subVectors(P.gp, P.sh).normalize(), jauh);
        let bebas = null;
        if (pegang) { P.sh2.set(D.bx - s * hs * .3, by - .3, D.bz + s * .62).divideScalar(BIG); bebas = {sh: P.sh2, pos: P.b.copy(P.bola).divideScalar(BIG), r: BR}; }
        G.poseLengan({s, hs, sh: P.sh.divideScalar(BIG), gp: P.c.copy(P.gp).divideScalar(BIG), bu: P.bu, bn: P.bn, dt: pdt, bebas});
        const fn = hs === 1 ? 'L' : 'R';
        T.a.meshes['kulit.' + fn].visible = !!bebas;
      }

      // ---------- kamera dan gambar ----------
      const post = cfg.post && composer && F.views.length === 1; // pasca-proses hanya di Ultra
      renderer.setScissorTest(!post);
      for (const v of F.views) {
        const x = v.x * W, y = v.y * H, w = v.w * W, h = v.h * H;
        if (!post) { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); }
        cam.aspect = w / h;
        const pamer = !F.inGame, tv = v.side === 'tv' || pamer, s = v.side === 'h' ? 1 : -1;
        if (pamer) { // menu: kamera mengitari meja pelan-pelan, meja digeser ke kanan layar supaya tidak tertutup panel menu
          const a = waktu * .07 + .9; cam.fov = 36; cam.position.set(Math.sin(a) * 5.6, 2.1 + .3 * Math.sin(waktu * .11), Math.cos(a) * 5.6);
          cam.lookAt(0, .95, 0); cam.updateMatrixWorld(); cam.position.addScaledVector(P.a.setFromMatrixColumn(cam.matrixWorld, 0), w > h * 1.2 ? -1.1 : 0);
        } else if (tv) { // tayangan ulang: kamera siaran dari samping, mengikuti bola sedikit
          cam.fov = 40; cam.position.set(3.9 + .15 * Math.sin(waktu * .5), 2.0, 1.3); cam.lookAt(D.bx * .15, .95, D.bz * .3);
        } else {
          const e = F.eyes[v.side], ex = s * e.x; // kamera orang pertama ikut kepala pemain (digeser, tidak diputar: pemetaan tangan tetap berlaku)
          cam.fov = FOV; cam.position.set(ex + (Math.random() - .5) * shake, EYE_Y + e.y + (Math.random() - .5) * shake, s * EYE_Z);
          cam.lookAt(ex, LOOK_Y + e.y, s * LOOK_Z);
        }
        cam.updateProjectionMatrix(); cam.updateMatrixWorld(); camPos.setFromMatrixPosition(cam.matrixWorld);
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
          const mine = !tv && k === v.side, T = tokoh[k];
          if (T) { T.t.g.visible = !mine; T.a.g.visible = mine; }
          bayangKaki[k].visible = !!T && !mine && !cfg.shadow;
        }
        if (post) { renderer.setViewport(0, 0, W, H); composer.render(dt); } else renderer.render(scene, cam);
      }
    }
  };
  setQuality('sedang');
  return api;
}
