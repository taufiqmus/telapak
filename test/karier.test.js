import test from 'node:test';
import assert from 'node:assert/strict';
import {KEJUARAAN, KAMU, undi, catat, lawanKini, babakKini, simulasi, muatKarier, karierBaru} from '../js/karier.js';
import {LAWAN, lawan} from '../js/cpu.js';
import {seeded} from './sim.js';

test('kejuaraan: peserta dikenal, makin berat, dan kamu di paruh mudah', () => {
  let rata = -1;
  KEJUARAAN.forEach((K, k) => {
    assert.equal(K.peserta.length, 7);
    for (const id of K.peserta) assert.ok(lawan(id), id);
    const r = K.peserta.reduce((s, id) => s + lawan(id).kuat, 0) / 7; assert.ok(r > rata, K.nama); rata = r;
    const t = undi(k, seeded(k + 5)), b = t.babak[0];
    assert.equal(b[0], KAMU); assert.deepEqual(b.slice(1).sort(), K.peserta.slice().sort());
    assert.deepEqual(b.slice(1, 4).sort(), K.peserta.slice(0, 3).sort()); // tiga terlemah separuh bagan denganmu
  });
  assert.deepEqual(LAWAN.map(o => o.kuat), LAWAN.map(o => o.kuat).sort((a, b) => a - b)); // daftar lawan urut dari yang termudah
});

test('bagan: menang tiga kali jadi juara, kalah berarti gugur dan bagan tetap selesai', () => {
  const rng = seeded(11), t = undi(0, rng);
  for (let r = 0; r < 3; r++) {
    assert.equal(babakKini(t), r); const o = lawanKini(t); assert.ok(o);
    catat(t, true, r === 2 ? [2, 1] : [7, 4], 7, rng);
    assert.equal(t.babak[r + 1].length, 4 >> r); assert.ok(t.babak[r + 1].includes(KAMU));
    for (const [a, b] of t.skor[r]) assert.ok(a !== b);
  }
  assert.ok(t.juara && !t.gugur); assert.equal(lawanKini(t), null); assert.deepEqual(t.babak[3], [KAMU]);

  const u = undi(1, rng); catat(u, true, [7, 5], 7, rng); const o = lawanKini(u); catat(u, false, [3, 7], 7, rng);
  assert.ok(u.gugur && !u.juara); assert.equal(lawanKini(u), null);
  assert.equal(u.babak.length, 4); assert.equal(u.babak[3].length, 1); assert.ok(u.babak[2].includes(o.id)); assert.equal(u.skor.length, 3);
});

test('simulasi: yang lebih kuat lebih sering menang, skornya sah', () => {
  const rng = seeded(4); let a = 0;
  for (let i = 0; i < 400; i++) {
    const h = simulasi('bima', 'rina', 11, rng), [x, y] = h.skor; if (h.menang === 'bima') a++;
    assert.ok(Math.max(x, y) >= 11 && Math.abs(x - y) >= 2 && (Math.max(x, y) === 11 || Math.abs(x - y) === 2), x + '-' + y);
    assert.equal(h.menang === 'bima', x > y);
  }
  assert.ok(a > 380, 'bima ' + a);
  let b = 0; for (let i = 0; i < 400; i++) if (simulasi('bayu', 'dimas', 11, rng).menang === 'bayu') b++;
  assert.ok(b > 120 && b < 280, 'bayu ' + b);
});

test('karier lama dipindahkan: tangga yang sudah tamat = juara Piala Kampung', () => {
  assert.deepEqual(muatKarier({karier: 2, stats: {}}), karierBaru());
  const k = muatKarier({karier: 5, stats: {juara: true}}); assert.equal(k.buka, 1); assert.deepEqual(k.piala, [1, 0, 0]);
  const rusak = muatKarier({kj: {buka: 9, piala: [2], t: [{babak: [['x']]}, null], kenal: {rina: 1}}});
  assert.equal(rusak.buka, 2); assert.deepEqual(rusak.piala, [2, 0, 0]); assert.deepEqual(rusak.t, [null, null, null]); assert.equal(rusak.kenal.rina, 1);
});
