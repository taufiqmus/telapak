import test from 'node:test';
import assert from 'node:assert/strict';
import {DIVISI, N_LIGA, jadwal, musimBaru, lawanLiga, catatLiga, klasemen, peringkatKu, muatLiga, ligaBaru,
  URUT_TANTANGAN, POIN_TANTANGAN, medaliTantangan, tantanganBaru, muatTantangan, lawanTantangan, catatTantangan} from '../js/liga.js';
import {KAMU} from '../js/karier.js';
import {lawan, LAWAN} from '../js/cpu.js';
import {seeded} from './sim.js';

test('liga: jadwal setengah kompetisi, tiap pasangan bertemu sekali', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'], R = jadwal(ids), temu = new Set();
  assert.equal(R.length, 5);
  for (const p of R) { assert.equal(p.length, 3); assert.equal(new Set(p.flat()).size, 6); for (const [x, y] of p) temu.add([x, y].sort().join()); }
  assert.equal(temu.size, 15);
  for (const D of DIVISI) for (const id of D.calon) assert.ok(lawan(id), id);
});

test('liga: satu musim penuh, klasemen sah, dan peringkat mengikuti hasil', () => {
  for (const [menangTerus, harap] of [[true, 1], [false, 6]]) {
    const rng = seeded(menangTerus ? 7 : 8), m = musimBaru(1, rng);
    assert.equal(m.peserta.length, N_LIGA); assert.equal(m.peserta[0], KAMU);
    for (let w = 0; w < N_LIGA - 1; w++) {
      const o = lawanLiga(m); assert.ok(o && m.peserta.includes(o.id));
      catatLiga(m, menangTerus, menangTerus ? [11, 6] : [6, 11], 11, rng);
    }
    assert.ok(m.selesai); assert.equal(lawanLiga(m), null);
    const K = klasemen(m);
    assert.equal(K.reduce((s, r) => s + r.menang, 0), 15); assert.equal(K.reduce((s, r) => s + r.selisih, 0), 0);
    for (const r of K) assert.equal(r.main, 5);
    for (let i = 1; i < K.length; i++) assert.ok(K[i - 1].menang >= K[i].menang);
    assert.equal(peringkatKu(m), harap);
  }
});

test('liga: data rusak dibuang, gelar dipertahankan', () => {
  assert.deepEqual(muatLiga({}), ligaBaru());
  const L = muatLiga({liga: {buka: 7, gelar: [2], m: {peserta: [1]}}});
  assert.equal(L.buka, DIVISI.length - 1); assert.deepEqual(L.gelar, [2, 0, 0]); assert.equal(L.m, null);
});

test('tantangan beruntun: lawan urut dari termudah, medali menurut kemenangan, kalah = selesai', () => {
  assert.equal(URUT_TANTANGAN.length, LAWAN.length); assert.ok(POIN_TANTANGAN >= 3);
  assert.deepEqual([0, 4, 5, 10, 15, URUT_TANTANGAN.length].map(medaliTantangan), [null, null, 'b', 's', 'g', 'l']);
  const T = tantanganBaru();
  assert.equal(lawanTantangan(T).id, URUT_TANTANGAN[0]);
  for (let i = 0; i < 6; i++) { const h = catatTantangan(T, true); assert.ok(!h.selesai); assert.equal(lawanTantangan(T).id, URUT_TANTANGAN[i + 1]); }
  const h = catatTantangan(T, false); assert.ok(h.selesai && h.rekor); assert.equal(h.n, 6); assert.equal(T.terbaik, 6); assert.equal(T.jalan, null);
  const T2 = tantanganBaru(); let r;
  for (let i = 0; i < URUT_TANTANGAN.length; i++) r = catatTantangan(T2, true);
  assert.ok(r.selesai); assert.equal(medaliTantangan(r.n), 'l');
  assert.deepEqual(muatTantangan({tantang: {terbaik: -3, jalan: {n: 999}}}), {terbaik: 0, jalan: null});
});
