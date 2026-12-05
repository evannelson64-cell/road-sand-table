import { test, expect } from 'playwright-webxr';
import { wheelBasis } from '../../src/drive/steering.js';
import { stubNetwork } from './helpers/questDriveStub.js';

test.use({ xrDeviceName: 'metaQuest2', xrStereoEnabled: false });
test.describe.configure({ timeout: 540_000 });

// Must match the cockpit constants in quest-drive.html.
const EYE = [-0.34, 1.2, -0.04];
const WHEEL_CENTER = [-0.34, 0.88, -0.66];
const WHEEL_TILT = -0.4;

const frames = (xr, count) => xr.waitForFrames(count, { timeout: 180_000 });

async function drive(page) {
  return page.evaluate(() => window.__questDrive.xrInfo().drive);
}

// Physical grip position for a hand at polar angle theta around the wheel.
function gripFor(head, theta, radius = 0.168, depth = 0) {
  const { right, up, normal } = wheelBasis(WHEEL_TILT);
  const offset = [
    WHEEL_CENTER[0] - EYE[0],
    WHEEL_CENTER[1] - EYE[1],
    WHEEL_CENTER[2] - EYE[2],
  ];
  const c = Math.cos(theta) * radius;
  const s = Math.sin(theta) * radius;
  return [
    head[0] + offset[0] + right.x * c + up.x * s + normal.x * depth,
    head[1] + offset[1] + right.y * c + up.y * s + normal.y * depth,
    head[2] + offset[2] + right.z * c + up.z * s + normal.z * depth,
  ];
}

async function placeHands(xr, head, theta, radius, depth) {
  await xr.setGripPose('right', { position: gripFor(head, theta, radius, depth) });
  await xr.setGripPose('left', { position: gripFor(head, theta + Math.PI, radius, depth) });
  await frames(xr, 2);
}

test('squeeze both grips to steer, triggers are gas and brake', async ({ page, xr }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  await stubNetwork(page);
  await page.goto('/quest-drive.html?r=300');
  await page.waitForFunction(() => window.__questDrive?.getState().ready === true, null, { timeout: 120_000 });
  await page.waitForFunction(() => window.__questDriveXrSupported === true, null, { timeout: 30_000 });

  await xr.enterVR({ button: 'button:has-text("Enter VR")', timeout: 120_000 });
  await frames(xr, 30);

  let current = await drive(page);
  expect(current, 'drive state exists in VR').not.toBeNull();
  expect(current.seated, 'cabin is anchored to the player seat').toBe(true);

  // Calibration puts the head at the cabin eye point, so hands are placed
  // relative to the cabin wheel via the (unchanged) physical head pose.
  const head = (await xr.headPose()).position;

  // Hands far from the wheel hold nothing.
  expect(current.held).toEqual({ left: false, right: false });

  // Squeezing the lower grips alone (hands still off the rim) does not grab.
  await xr.hold('left', 'squeeze', { value: 1 });
  await xr.hold('right', 'squeeze', { value: 1 });
  await frames(xr, 4);
  current = await drive(page);
  expect(current.held).toEqual({ left: false, right: false });

  // Hands on the rim with both grips squeezed: both hands grab.
  await placeHands(xr, head, 0, 0.168, 0);
  current = await drive(page);
  expect(current.held).toEqual({ left: true, right: true });
  expect(Math.abs(current.wheelAngle)).toBeLessThan(0.05);

  // Turn the wheel 0.8 rad counter-clockwise (left) in small steps.
  for (let step = 1; step <= 16; step += 1) {
    await placeHands(xr, head, (0.8 * step) / 16, 0.168, 0);
  }
  current = await drive(page);
  expect(current.wheelAngle).toBeGreaterThan(0.7);
  expect(current.wheelAngle).toBeLessThan(0.9);

  // Stretch both hands well past the rim and off the plane and keep turning:
  // the angle still follows the hands.
  for (let step = 1; step <= 10; step += 1) {
    await placeHands(xr, head, 0.8 + (0.4 * step) / 10, 0.38, 0.15);
  }
  current = await drive(page);
  expect(current.held.right).toBe(true);
  expect(current.wheelAngle).toBeGreaterThan(1.1);
  expect(current.wheelAngle).toBeLessThan(1.3);

  // Right trigger is gas (the grips stay squeezed on the wheel).
  await xr.hold('right', 'trigger', { value: 1 });
  await frames(xr, 40);
  current = await drive(page);
  expect(current.throttle).toBeGreaterThan(0.8);
  expect(current.speed).toBeGreaterThan(1);

  // Left trigger is brake, and cuts the gas even though the right trigger is still pressed.
  await xr.hold('left', 'trigger', { value: 1 });
  await frames(xr, 12);
  current = await drive(page);
  console.log('brake start', JSON.stringify({ speed: current.speed, brake: current.brake, throttle: current.throttle }));
  expect(current.brake).toBeGreaterThan(0.8);
  expect(current.throttle).toBe(0);
  for (let i = 0; i < 5; i += 1) {
    await frames(xr, 10);
    current = await drive(page);
    console.log('brake', (i + 1) * 10, JSON.stringify({ speed: current.speed, brake: current.brake }));
  }
  expect(Math.abs(current.speed)).toBeLessThan(0.5);

  expect(errors, 'no uncaught page errors').toHaveLength(0);
});
