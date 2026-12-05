import test from 'node:test';
import assert from 'node:assert/strict';
import { Pedals } from '../../src/drive/pedals.js';

function run(pedals, seconds, input) {
  let out;
  for (let i = 0; i < Math.round(seconds * 72); i += 1) out = pedals.update(1 / 72, input);
  return out;
}

test('deadzone ignores a resting grip', () => {
  const out = run(new Pedals(), 1, { gas: 0.04, brake: 0.04 });
  assert.equal(out.throttle, 0);
  assert.equal(out.brake, 0);
});

test('light squeeze is gentle and full squeeze reaches full gas', () => {
  const light = run(new Pedals(), 2, { gas: 0.4 });
  const full = run(new Pedals(), 2, { gas: 1 });
  assert.ok(light.throttle > 0.1 && light.throttle < 0.4);
  assert.ok(Math.abs(full.throttle - 1) < 1e-9);
});

test('gas ramps up rather than snapping', () => {
  const pedals = new Pedals();
  const first = pedals.update(1 / 72, { gas: 1 });
  assert.ok(first.throttle < 0.1);
});

test('brake cuts the throttle even if both grips are squeezed', () => {
  const pedals = new Pedals();
  run(pedals, 1, { gas: 1 });
  const out = run(pedals, 0.3, { gas: 1, brake: 1 });
  assert.equal(out.throttle, 0);
  assert.ok(out.brake > 0.9);
});

test('releasing the brake lets the throttle return', () => {
  const pedals = new Pedals();
  run(pedals, 0.5, { brake: 1 });
  const out = run(pedals, 1.5, { gas: 1 });
  assert.equal(out.brake, 0);
  assert.ok(out.throttle > 0.9);
});
