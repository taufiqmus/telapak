import test from 'node:test';
import assert from 'node:assert/strict';
import {EMOSI, ISENG, saluran, nilaiEmosi, pilihEmosi, pilihIseng} from '../js/emosi.js';
import {LAWAN} from '../js/cpu.js';
import {seeded} from './sim.js';

const hitung = (c, n = 600, seed = 7) => { const r = seeded(seed), h = {}; for (let i = 0; i < n; i++) { const j = pilihEmosi(c, r); h[j] = (h[j] || 0) + 1; } return h; };
const MENANG = ['kepal', 'tinju', 'angkat', 'raung', 'lompat', 'angguk', 'maaf', 'juara', ''], KALAH = ['lesu', 'geleng', 'tengadah', 'kesal', 'pegangKepala', 'pinggang', 'salut', 'tunduk', ''];

test('ekspresi: aturan menentukan kelompoknya, undian memberi variasi', () => {
  for (const why of ['miss', 'out', 'net', 'serve', 'wide', 'own', 'toss']) for (const penentu of [false, true]) for (const untung of [false, true]) for (const rally of [1, 12]) {
    const c = {why, penentu, untung, rally, smash: rally > 10, runtun: 1, sifat: {heboh: .5, sabar: .5}};
    const m = hitung({...c, menang: true}, 200), k = hitung({...c, menang: false}, 200);
    for (const j of Object.keys(m)) assert.ok(MENANG.includes(j) && (j === '' || EMOSI[j]), 'menang: ' + j);
    for (const j of Object.keys(k)) assert.ok(KALAH.includes(j) && (j === '' || EMOSI[j]), 'kalah: ' + j);
    assert.ok(Object.keys(m).length >= 2 && Object.keys(k).length >= 2, 'selalu sama: ' + why);
  }
  // bola untung: yang menang paling sering minta maaf, tidak pernah meraung
  const u = hitung({menang: true, why: 'miss', untung: true, rally: 3, runtun: 1});
  assert.ok(u.maaf > 300 && !u.raung, JSON.stringify(u));
  // smash di poin penentu: selebrasi besar, tidak pernah diam
  const b = hitung({menang: true, why: 'miss', smash: true, rally: 5, penentu: true, runtun: 1, sifat: {heboh: .9, sabar: .3}});
  assert.ok(!b[''] && (b.tinju + b.raung + b.angkat + (b.lompat || 0)) > 450, JSON.stringify(b));
  // lawan salah sendiri di poin biasa: kalem
  const s = hitung({menang: true, why: 'out', rally: 2, runtun: 1});
  assert.ok(!s.raung && !s.lompat && (s.angguk + s['']) > 300, JSON.stringify(s));
  // pertandingan usai
  assert.deepEqual(Object.keys(hitung({menang: true, akhir: true})).sort(), ['angkat', 'juara', 'lompat', 'tinju']);
  assert.ok(!Object.keys(hitung({menang: false, akhir: true})).some(j => MENANG.includes(j)));
});

test('ekspresi: watak mengubah peluang', () => {
  const c = {menang: true, why: 'miss', smash: true, rally: 9, runtun: 1};
  const heboh = hitung({...c, sifat: {heboh: 1, sabar: .2}}), kalem = hitung({...c, sifat: {heboh: .2, sabar: .9}});
  assert.ok(heboh.raung > 2 * (kalem.raung || 0) && !kalem.lompat, JSON.stringify([heboh, kalem]));
  const k = {menang: false, why: 'out', rally: 3, runtun: 1};
  assert.ok(hitung({...k, sifat: {heboh: .5, sabar: .1}}).kesal > 2 * hitung({...k, sifat: {heboh: .5, sabar: .9}}).kesal);
  for (const o of LAWAN) assert.ok(o.sifat && o.sifat.heboh >= 0 && o.sifat.heboh <= 1 && o.sifat.sabar >= 0 && o.sifat.sabar <= 1, o.id);
});

test('ekspresi: kurva geraknya berhingga, mulus, dan kembali ke sikap dasar', () => {
  const o = saluran(), p = saluran(), ANGKA = Object.keys(o).filter(k => typeof o[k] === 'number');
  assert.ok(ISENG.length >= 5 && ISENG.includes(pilihIseng(seeded(3))));
  for (const [n, E] of Object.entries(EMOSI)) {
    assert.ok(E.d > .8 && E.d < 3.5, n);
    assert.ok(nilaiEmosi(n, 0, p));
    if (E.ulang) { // berkala (upacara): ujungnya bertemu awalnya, jadi bisa diulang tanpa sentakan
      const q = saluran(); nilaiEmosi(n, E.d - 1e-6, q); for (const k of ANGKA) assert.ok(Math.abs(p[k] - q[k]) < 1e-3, `${n}.${k} tidak berkala`);
    } else for (const k of ANGKA) assert.ok(Math.abs(p[k]) < 1e-9, `${n}.${k} tidak mulai dari nol`);
    let gerak = 0;
    for (let t = 1 / 60; t < E.d; t += 1 / 60) {
      assert.ok(nilaiEmosi(n, t, o));
      for (const k of ANGKA) {
        assert.ok(Number.isFinite(o[k]), `${n}.${k}`);
        assert.ok(Math.abs(o[k] - p[k]) < (k === 'lompat' ? .03 : .3), `${n}.${k} melompat di t=${t.toFixed(2)}: ${p[k]} -> ${o[k]}`);
        gerak += Math.abs(o[k] - p[k]); p[k] = o[k];
      }
      assert.ok(o.wB >= 0 && o.wB <= 1 && o.wBat >= 0 && o.wBat <= 1 && o.lompat >= 0 && o.rahang >= 0 && o.rahang <= 1 && o.sipit >= 0 && o.sipit <= 1, n);
    }
    assert.ok(gerak > .05, n + ' tidak bergerak');
    if (!E.ulang) for (const k of ANGKA) assert.ok(Math.abs(o[k]) < .05, `${n}.${k} tidak kembali ke nol: ${o[k]}`);
    assert.equal(nilaiEmosi(n, E.d, o), false); for (const k of ANGKA) assert.equal(o[k], 0);
  }
  assert.ok(nilaiEmosi('tinju', .5, o, .5)); assert.ok(nilaiEmosi('tinju', .5, p)); assert.ok(Math.abs(o.wB - .5 * p.wB) < 1e-9);
});
