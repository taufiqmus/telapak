import test from 'node:test';
import assert from 'node:assert/strict';
import {lawan, quick} from '../js/cpu.js';
import {match} from './sim.js';

// Komputer harus bisa dikalahkan dan makin sulit sepanjang karier, dan ikut membuat kesalahan sendiri.
test('komputer: makin sulit sepanjang karier, tetap bisa dikalahkan, dan membuat kesalahan', () => {
  const pilih = ['rina', 'tono', 'bayu', 'juara', 'bima'].map(lawan);
  const share = pilih.map(p => match(p, {points: 160, skill: .6, err: .6, seed: 3}));
  const s = share.map(m => m.share);
  for (let i = 1; i < s.length; i++) assert.ok(s[i - 1] < s[i], 'urutan ' + s.map(v => v.toFixed(2)).join(' '));
  assert.ok(s[0] < .35, 'lawan pertama terlalu kuat ' + s[0]);
  assert.ok(s[4] < .96, 'juara nasional tidak terkalahkan ' + s[4]);
  const own = share.reduce((t, m) => t + (m.why['cpu-out'] || 0) + (m.why['cpu-net'] || 0) + (m.why['cpu-wide'] || 0), 0);
  assert.ok(own > 20, 'komputer hampir tidak pernah salah pukul: ' + own);
});

test('tanding cepat: level sulit lebih kuat dari mudah', () => {
  const a = match(quick(1.2), {points: 150, seed: 5}).share, b = match(quick(4), {points: 150, seed: 5}).share;
  assert.ok(a < b - .2, `mudah ${a.toFixed(2)} sulit ${b.toFixed(2)}`);
});

test('aimBat: bat di kedalaman lain tetap menutupi bola di garis pandang', async () => {
  const {aimBat} = await import('../js/cpu.js');
  const {newState, reach} = await import('../js/physics.js');
  for (const side of ['h', 'g']) for (const [x, y, z] of [[.6, 1.1, 1.05], [-.5, .9, 1.4], [0, 1.2, 1.2]]) {
    const k = side === 'h' ? 1 : -1, I = {x, y, z: k * z}, b = aimBat(I, k * 1.5, side);
    const S = newState(); Object.assign(S, {bx: x, by: y, bz: k * z, [side + 'x']: b.x, [side + 'y']: b.y, [side + 'z']: b.z});
    assert.ok(reach(S, side).d < 1e-9);
  }
});
