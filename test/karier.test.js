import test from 'node:test';
import assert from 'node:assert/strict';
import {KEJUARAAN, KAMU, undi, catat, lawanKini, babakKini, simulasi, muatKarier, karierBaru, podium, selesai} from '../js/karier.js';
import {LAWAN, lawan} from '../js/cpu.js';
import {seeded} from './sim.js';

test('kejuaraan: peserta dikenal, makin berat, dan kamu di paruh mudah', () => {
  let rata = -1;
  KEJUARAAN.forEach((K, k) => {
    assert.equal(K.peserta.length, 7);
    for (const id of K.peserta) assert.ok(lawan(id), id);
    const r = K.peserta.reduce((s, id) => s + lawan(id).kuat, 0) / 7; assert.ok(r > rata, K.id); rata = r;
    const t = undi(k, seeded(k + 5)), b = t.babak[0];
    assert.equal(b[0], KAMU); assert.deepEqual(b.slice(1).sort(), K.peserta.slice().sort());
    assert.deepEqual(b.slice(1, 4).sort(), K.peserta.slice(0, 3).sort()); // tiga terlemah separuh bagan denganmu
  });
  assert.deepEqual(LAWAN.map(o => o.kuat), LAWAN.map(o => o.kuat).sort((a, b) => a - b)); // daftar lawan urut dari yang termudah
});

test('bagan: menang tiga kali jadi juara (emas), podium lengkap', () => {
  const rng = seeded(11), t = undi(0, rng);
  for (let r = 0; r < 3; r++) {
    assert.equal(babakKini(t), r); const o = lawanKini(t); assert.ok(o);
    catat(t, true, r === 2 ? [2, 1] : [7, 4], 7, rng);
    assert.equal(t.babak[r + 1].length, 4 >> r); assert.ok(t.babak[r + 1].includes(KAMU));
    for (const [a, b] of t.skor[r]) assert.ok(a !== b);
  }
  assert.ok(t.juara && !t.gugur && selesai(t)); assert.equal(t.medali, 'g'); assert.equal(lawanKini(t), null); assert.deepEqual(t.babak[3], [KAMU]);
  const p = podium(t); assert.equal(p[0], KAMU); assert.equal(new Set(p).size, 3); assert.ok(t.babak[1].includes(p[2]) && !t.babak[2].includes(p[2]));
});

test('bagan: kalah di semifinal = berebut perunggu; kalah di final = perak; kalah di perempat final = tanpa medali', () => {
  const rng = seeded(12);
  const u = undi(1, rng); catat(u, true, [7, 5], 7, rng); const o = lawanKini(u); catat(u, false, [3, 7], 7, rng);
  assert.ok(!selesai(u)); assert.equal(babakKini(u), 3); assert.equal(u.babak.length, 4); assert.ok(u.babak[2].includes(o.id));
  const br = lawanKini(u); assert.ok(br && br.id !== o.id && u.babak[1].includes(br.id) && !u.babak[2].includes(br.id), 'lawan perunggu = pecundang semifinal lain');
  assert.equal(podium(u), null);
  catat(u, true, [7, 6], 7, rng);
  assert.ok(u.gugur && !u.juara && selesai(u)); assert.equal(u.medali, 'b'); assert.equal(lawanKini(u), null);
  assert.equal(podium(u)[2], KAMU); assert.deepEqual(u.perunggu.skor, [7, 6]);
  const kalahPerunggu = undi(1, seeded(3)); catat(kalahPerunggu, true, [7, 5], 7, rng); catat(kalahPerunggu, false, [3, 7], 7, rng); catat(kalahPerunggu, false, [4, 7], 7, rng);
  assert.equal(kalahPerunggu.medali, null); assert.ok(!podium(kalahPerunggu).includes(KAMU));

  const f = undi(2, rng); catat(f, true, [7, 1], 7, rng); catat(f, true, [7, 2], 7, rng); catat(f, false, [1, 2], 7, rng);
  assert.ok(f.gugur && !f.juara); assert.equal(f.medali, 's'); assert.equal(podium(f)[1], KAMU); assert.ok(f.perunggu && f.perunggu.menang);

  const q = undi(3, rng); catat(q, false, [2, 7], 7, rng);
  assert.ok(q.gugur); assert.equal(q.medali, null); assert.equal(q.babak.length, 4); assert.equal(q.skor.length, 3); assert.ok(podium(q) && !podium(q).includes(KAMU));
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

test('karier lama dipindahkan: tangga yang sudah tamat = juara Piala Kampung; data tiga turnamen diperpanjang', () => {
  assert.deepEqual(muatKarier({karier: 2, stats: {}}), karierBaru());
  const k = muatKarier({karier: 5, stats: {juara: true}}); assert.equal(k.buka, 1); assert.deepEqual(k.piala, [1, 0, 0, 0, 0, 0]);
  const rusak = muatKarier({kj: {buka: 9, piala: [2], t: [{babak: [['x']]}, null], kenal: {rina: 1}}});
  assert.equal(rusak.buka, KEJUARAAN.length - 1); assert.deepEqual(rusak.piala, [2, 0, 0, 0, 0, 0]); assert.deepEqual(rusak.perunggu, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(rusak.t, KEJUARAAN.map(() => null)); assert.equal(rusak.kenal.rina, 1);
});
