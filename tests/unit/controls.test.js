import test from 'node:test';
import assert from 'node:assert/strict';
import { DriveControls, readControllers, CONTROL_LABELS } from '../../src/drive/controls.js';
import { Tutorial } from '../../src/drive/tutorial.js';

const DT = 1 / 72;
const GEOMETRY = { center: { x: 0, y: 1, z: -0.6 }, tilt: 0 };

const pad = (overrides = {}) => ({
  connected: true,
  squeeze: 0,
  trigger: 0,
  primary: false,
  secondary: false,
  thumbstick: false,
  stickX: 0,
  stickY: 0,
  ...overrides,
});

function makeControls() {
  return new DriveControls({ geometry: GEOMETRY });
}

function step(controls, left = {}, right = {}, speed = 0) {
  return controls.update(DT, {
    controllers: { left: pad(left), right: pad(right) },
    hands: {},
    speed,
  });
}

test('readControllers maps xr-standard buttons and ignores tracked hands', () => {
  const make = (handedness, overrides = {}) => ({
    handedness,
    gamepad: {
      axes: [0, 0, overrides.x ?? 0, 0],
      buttons: [
        { value: overrides.trigger ?? 0 },
        { value: overrides.squeeze ?? 0 },
        {},
        { pressed: false },
        { pressed: Boolean(overrides.a) },
        { pressed: false },
      ],
    },
  });
  const result = readControllers([
    make('left', { squeeze: 0.7 }),
    make('right', { trigger: 1, a: true, x: 0.4 }),
    { handedness: 'left', hand: {} },
  ]);
  assert.equal(result.left.squeeze, 0.7);
  assert.equal(result.right.trigger, 1);
  assert.equal(result.right.primary, true);
  assert.equal(result.right.stickX, 0.4);
});

test('every label names a control and an action', () => {
  for (const side of ['left', 'right']) {
    for (const entry of CONTROL_LABELS[side]) {
      assert.ok(entry.control && entry.name && entry.action);
    }
  }
});

test('gear only changes when nearly stopped', () => {
  const controls = makeControls();
  let out = step(controls, {}, { primary: true }, 0);
  assert.equal(out.reverse, true);
  step(controls, {}, { primary: false }, 0);
  out = step(controls, {}, { primary: true }, 15);
  assert.equal(out.reverse, true);
  assert.ok(out.events.some((event) => event.type === 'gear-blocked'));
});

test('held buttons only trigger once per press', () => {
  const controls = makeControls();
  step(controls, { primary: true });
  const out = step(controls, { primary: true });
  assert.equal(out.helpVisible, false);
  assert.equal(out.events.length, 0);
});

test('signals are exclusive and toggle off', () => {
  const controls = makeControls();
  let out = step(controls, { thumbstick: true });
  assert.deepEqual(out.signal, { left: true, right: false });
  step(controls, { thumbstick: false });
  out = step(controls, { thumbstick: false }, { thumbstick: true });
  assert.deepEqual(out.signal, { left: false, right: true });
  step(controls, {}, { thumbstick: false });
  out = step(controls, {}, { thumbstick: true });
  assert.deepEqual(out.signal, { left: false, right: false });
});

test('signal self-cancels after the wheel turns through and returns', () => {
  const controls = makeControls();
  step(controls, { thumbstick: true });
  controls.autoCancelSignal(0.8);
  assert.equal(controls.signal.left, true);
  controls.autoCancelSignal(0.05);
  assert.equal(controls.signal.left, false);
});

test('left trigger brakes, right trigger accelerates, handbrake follows B', () => {
  const controls = makeControls();
  let out;
  for (let i = 0; i < 150; i += 1) out = step(controls, { trigger: 1 }, { trigger: 0, secondary: true });
  assert.ok(out.brake > 0.9);
  assert.equal(out.throttle, 0);
  assert.equal(out.handbrake, true);
});

test('tutorial advances through grab, steer, gas, brake', () => {
  const tutorial = new Tutorial();
  const idle = { held: { left: false, right: false }, wheelAngle: 0, speed: 0 };
  tutorial.update(DT, idle);
  assert.equal(tutorial.step.id, 'grab');

  for (let i = 0; i < 60; i += 1) tutorial.update(DT, { ...idle, held: { left: true, right: true } });
  assert.equal(tutorial.step.id, 'steer');

  tutorial.update(DT, { ...idle, wheelAngle: 0.8 });
  assert.equal(tutorial.step.id, 'steer');
  tutorial.update(DT, { ...idle, wheelAngle: -0.8 });
  assert.equal(tutorial.step.id, 'gas');

  tutorial.update(DT, { ...idle, speed: 5 });
  assert.equal(tutorial.step.id, 'brake');
  tutorial.update(DT, { ...idle, speed: 4 });
  assert.equal(tutorial.step.id, 'brake');
  tutorial.update(DT, { ...idle, speed: 0.1 });
  assert.equal(tutorial.step.id, 'done');

  for (let i = 0; i < 72 * 9; i += 1) tutorial.update(DT, idle);
  assert.equal(tutorial.visible, false);
});
