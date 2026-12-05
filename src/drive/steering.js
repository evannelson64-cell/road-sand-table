// Hands-on-wheel steering for VR controllers. Pure maths: no DOM, no Three.js.
//
// Philosophy
//  * The steering angle is the *polar angle* of each hand around the wheel
//    axis, measured in the wheel plane. Reaching past the rim, pulling a hand
//    toward your chest or drifting off the wheel plane changes nothing, so
//    "stretched" controllers still report the intended angle.
//  * Contact is automatic (proximity). The grips are pedals, so nothing has
//    to be squeezed to hold the wheel. Grab is easy (grabDistance) and release
//    is hard (releaseDistance) so an enthusiastic turn never drops the wheel.
//  * Angle is integrated from per-frame hand rotation, which handles more
//    than 180 degrees of lock and never jumps when you grab at 10 o'clock.
//  * With two hands, deltas are averaged; a hand near the axis (noisy angle)
//    gets little weight.
//  * Hands off: the wheel self-centres, faster at speed. A thumbstick can
//    steer as an accessibility fallback.

export const WHEEL_DEFAULTS = Object.freeze({
  lockToLock: Math.PI * 3, // 540 degrees, about 1.5 turns
  rimRadius: 0.168,
  grabDistance: 0.12,
  releaseDistance: 0.45,
  minRadius: 0.04,
  outputSmoothing: 26, // 1/s, removes controller jitter from the output only
  centerRate: 1.0, // rad/s at standstill
  centerRatePerMps: 0.2,
  stickRate: 5, // rad/s toward the stick target
});

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function wrapAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * Wheel plane basis for a wheel tilted about the X axis (Three.js
 * `rotation.x = tilt`). Angles are counter-clockwise as seen by the driver,
 * which matches `wheel.rotation.z` and a positive "steer left".
 */
export function wheelBasis(tilt) {
  const sin = Math.sin(tilt);
  const cos = Math.cos(tilt);
  return {
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: cos, z: sin },
    normal: { x: 0, y: -sin, z: cos },
  };
}

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

function createHand() {
  return { held: false, lastTheta: 0, ghost: null, theta: 0, rho: 0, rimDistance: Infinity };
}

export class SteeringWheel {
  constructor({ center, tilt = 0 }, options = {}) {
    this.options = { ...WHEEL_DEFAULTS, ...options };
    this.center = center;
    this.basis = wheelBasis(tilt);
    this.angle = 0; // radians, raw wheel angle, CCW positive
    this.steer = 0; // -1..1, smoothed output, positive = left
    this.hands = { left: createHand(), right: createHand() };
  }

  get halfLock() {
    return this.options.lockToLock / 2;
  }

  /** Polar position of a point in the wheel plane. */
  measure(point) {
    const d = {
      x: point.x - this.center.x,
      y: point.y - this.center.y,
      z: point.z - this.center.z,
    };
    const px = dot(d, this.basis.right);
    const py = dot(d, this.basis.up);
    const pz = dot(d, this.basis.normal);
    const rho = Math.hypot(px, py);
    return {
      theta: Math.atan2(py, px),
      rho,
      rimDistance: Math.hypot(rho - this.options.rimRadius, pz),
    };
  }

  rimPoint(theta) {
    const radius = this.options.rimRadius;
    const { right, up } = this.basis;
    const cos = Math.cos(theta) * radius;
    const sin = Math.sin(theta) * radius;
    return {
      x: this.center.x + right.x * cos + up.x * sin,
      y: this.center.y + right.y * cos + up.y * sin,
      z: this.center.z + right.z * cos + up.z * sin,
    };
  }

  /**
   * @param dt seconds
   * @param hands { left?: {x,y,z}, right?: {x,y,z} } in the same space as `center`
   * @param speed metres per second (for self-centring)
   * @param stick -1..1 fallback thumbstick (positive = left), used hands-off
   */
  update(dt, hands, speed = 0, stick = 0) {
    const opts = this.options;
    const events = [];
    let sumDelta = 0;
    let sumWeight = 0;

    for (const side of ['left', 'right']) {
      const hand = this.hands[side];
      const point = hands?.[side];
      if (!point) {
        hand.held = false;
        hand.ghost = null;
        continue;
      }

      const m = this.measure(point);
      hand.theta = m.theta;
      hand.rho = m.rho;
      hand.rimDistance = m.rimDistance;

      if (!hand.held && m.rimDistance <= opts.grabDistance && m.rho >= opts.minRadius) {
        hand.held = true;
        hand.lastTheta = m.theta;
        events.push({ type: 'grab', side });
      } else if (hand.held && m.rimDistance >= opts.releaseDistance) {
        hand.held = false;
        events.push({ type: 'release', side });
      }

      if (hand.held) {
        if (m.rho >= opts.minRadius) {
          const delta = wrapAngle(m.theta - hand.lastTheta);
          hand.lastTheta = m.theta;
          const weight = clamp((m.rho - opts.minRadius) / 0.08, 0.1, 1);
          sumDelta += delta * weight;
          sumWeight += weight;
        }
        hand.ghost = this.rimPoint(hand.lastTheta);
      } else {
        hand.ghost = null;
      }
    }

    const anyHeld = this.hands.left.held || this.hands.right.held;
    const half = this.halfLock;

    if (anyHeld) {
      if (sumWeight > 0) {
        this.angle = clamp(this.angle + sumDelta / sumWeight, -half, half);
      }
    } else if (Math.abs(stick) > 0.001) {
      const target = clamp(stick, -1, 1) * half;
      const step = opts.stickRate * dt;
      this.angle += clamp(target - this.angle, -step, step);
    } else {
      const step = (opts.centerRate + opts.centerRatePerMps * Math.abs(speed)) * dt;
      this.angle += clamp(-this.angle, -step, step);
    }

    const target = clamp(this.angle / half, -1, 1);
    const blend = 1 - Math.exp(-opts.outputSmoothing * dt);
    this.steer += (target - this.steer) * blend;

    return {
      angle: this.angle,
      steer: this.steer,
      held: { left: this.hands.left.held, right: this.hands.right.held },
      ghost: { left: this.hands.left.ghost, right: this.hands.right.ghost },
      events,
    };
  }

  reset() {
    this.angle = 0;
    this.steer = 0;
    this.hands.left = createHand();
    this.hands.right = createHand();
  }
}
