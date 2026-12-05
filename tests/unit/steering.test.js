import test from 'node:test';
import assert from 'node:assert/strict';
import { SteeringWheel, wrapAngle } from '../../src/drive/steering.js';

const CENTER = { x: -0.34, y: 0.88, z: -0.66 };
const TILT = -0.4;
const DT = 1 / 72;
const GRIPPED = { left: 1, right: 1 };

function makeWheel(options) {
  return new SteeringWheel({ center: CENTER, tilt: TILT }, options);
}

// A hand at polar angle `theta`, `radius` from the axis and `depth` along the axis.
function handAt(wheel, theta, radius = 0.168, depth = 0) {
  const { right, up, normal } = wheel.basis;
  const c = Math.cos(theta) * radius;
  const s = Math.sin(theta) * radius;
  return {
    x: CENTER.x + right.x * c + up.x * s + normal.x * depth,
    y: CENTER.y + right.y * c + up.y * s + normal.y * depth,
    z: CENTER.z + right.z * c + up.z * s + normal.z * depth,
  };
}

// Two hands at 9 and 3 o'clock, both gripping, turning together to `theta`.
function bothHands(wheel, theta, radius = 0.168, depth = 0) {
  return {
    left: handAt(wheel, theta + Math.PI, radius, depth),
    right: handAt(wheel, theta, radius, depth),
  };
}

function sweep(wheel, from, to, steps, extra = {}) {
  let state;
  for (let i = 0; i <= steps; i += 1) {
    const theta = from + ((to - from) * i) / steps;
    state = wheel.update(DT, bothHands(wheel, theta, extra.radius, extra.depth), 0, 0, GRIPPED);
  }
  return state;
}

test('grabbing at any clock position does not jump the wheel', () => {
  const wheel = makeWheel();
  const state = wheel.update(DT, { right: handAt(wheel, 2.1) }, 0, 0, { right: 1 });
  assert.equal(state.held.right, true);
  assert.ok(Math.abs(state.angle) < 1e-9);
});

test('a hand near the rim that is not gripped does not grab', () => {
  const wheel = makeWheel();
  const state = wheel.update(DT, { right: handAt(wheel, 0) }, 0, 0, { right: 0.1 });
  assert.equal(state.held.right, false);
});

test('letting go of the grip releases the hand, even on the rim', () => {
  const wheel = makeWheel();
  wheel.update(DT, { right: handAt(wheel, 0) }, 0, 0, { right: 1 });
  const state = wheel.update(DT, { right: handAt(wheel, 0) }, 0, 0, { right: 0 });
  assert.equal(state.held.right, false);
  assert.ok(state.events.some((event) => event.type === 'release'));
});

test('a quarter turn with both hands turns the wheel a quarter turn', () => {
  const wheel = makeWheel();
  const state = sweep(wheel, 0.3, 0.3 + Math.PI / 2, 40);
  assert.ok(Math.abs(state.angle - Math.PI / 2) < 1e-6);
});

test('the wheel turns only with both hands on it', () => {
  const wheel = makeWheel();
  let state;
  for (let i = 1; i <= 40; i += 1) {
    state = wheel.update(DT, { right: handAt(wheel, (i / 40) * 1.0) }, 0, 0, { right: 1 });
  }
  assert.equal(state.held.right, true);
  assert.equal(state.held.left, false);
  assert.ok(Math.abs(state.angle) < 1e-9);
});

test('stretching the hands past the rim and off the plane still measures the same angle', () => {
  const near = makeWheel();
  const stretched = makeWheel();
  const a = sweep(near, 0, 1.0, 30);
  // Grab both near the rim, then reach 42 cm out and 20 cm off plane while turning.
  stretched.update(DT, bothHands(stretched, 0), 0, 0, GRIPPED);
  let b;
  for (let i = 1; i <= 30; i += 1) {
    b = stretched.update(DT, bothHands(stretched, i / 30, 0.42, 0.2), 0, 0, GRIPPED);
  }
  assert.equal(b.held.right, true);
  assert.equal(b.held.left, true);
  assert.ok(Math.abs(a.angle - b.angle) < 1e-6);
});

test('releases only when the hand is far away', () => {
  const wheel = makeWheel();
  wheel.update(DT, { right: handAt(wheel, 0) }, 0, 0, { right: 1 });
  let state = wheel.update(DT, { right: handAt(wheel, 0, 0.168, 0.3) }, 0, 0, { right: 1 });
  assert.equal(state.held.right, true);
  state = wheel.update(DT, { right: handAt(wheel, 0, 0.168, 0.6) }, 0, 0, { right: 1 });
  assert.equal(state.held.right, false);
  assert.ok(state.events.some((event) => event.type === 'release'));
});

test('a hand that is simply far away never grabs', () => {
  const wheel = makeWheel();
  const state = wheel.update(DT, { left: handAt(wheel, 0, 0.168, 0.5) }, 0, 0, GRIPPED);
  assert.equal(state.held.left, false);
});

test('supports more than half a turn of lock and wraps hand angle across pi', () => {
  const wheel = makeWheel();
  const state = sweep(wheel, 0, Math.PI * 1.4, 200);
  assert.ok(Math.abs(state.angle - Math.PI * 1.4) < 1e-6);
});

test('wheel stops at lock and does not exceed it', () => {
  const wheel = makeWheel();
  const state = sweep(wheel, 0, Math.PI * 6, 600);
  assert.ok(Math.abs(state.angle - wheel.halfLock) < 1e-9);
  assert.ok(Math.abs(state.steer - 1) < 1e-3);
});

test('two hands average, so one hand sliding does not double the turn', () => {
  const wheel = makeWheel();
  let state;
  for (let i = 0; i <= 30; i += 1) {
    const turn = (i / 30) * 0.6;
    state = wheel.update(DT, {
      left: handAt(wheel, Math.PI + turn),
      right: handAt(wheel, turn + 0.4),
    }, 0, 0, GRIPPED);
  }
  // The right hand starts 0.4 rad further round than the left, but each hand
  // moves 0.6 rad, so the averaged turn is 0.6 rad and not a double turn.
  assert.ok(Math.abs(state.angle - 0.6) < 1e-6);
});

test('hands off, the wheel self-centres faster at speed', () => {
  const slow = makeWheel();
  const fast = makeWheel();
  sweep(slow, 0, 1.5, 40);
  sweep(fast, 0, 1.5, 40);
  for (let i = 0; i < 20; i += 1) {
    slow.update(DT, {}, 0);
    fast.update(DT, {}, 25);
  }
  assert.ok(Math.abs(fast.angle) < Math.abs(slow.angle));
  for (let i = 0; i < 400; i += 1) slow.update(DT, {}, 0);
  assert.ok(Math.abs(slow.angle) < 1e-9);
});

test('thumbstick fallback steers only when no hand is on the wheel', () => {
  const wheel = makeWheel();
  for (let i = 0; i < 100; i += 1) wheel.update(DT, {}, 0, 0.5);
  assert.ok(Math.abs(wheel.angle - 0.5 * wheel.halfLock) < 1e-6);

  const held = makeWheel();
  held.update(DT, { right: handAt(held, 0) }, 0, 1, { right: 1 });
  assert.ok(Math.abs(held.angle) < 1e-9);
});

test('ghost hand sits on the rim at the measured angle', () => {
  const wheel = makeWheel();
  const state = wheel.update(DT, { right: handAt(wheel, 1.2, 0.25, 0.05) }, 0, 0, { right: 1 });
  assert.equal(state.held.right, true);
  const ghost = state.ghost.right;
  const measured = wheel.measure(ghost);
  assert.ok(Math.abs(measured.rho - wheel.options.rimRadius) < 1e-9);
  assert.ok(Math.abs(wrapAngle(measured.theta - 1.2)) < 1e-9);
});
