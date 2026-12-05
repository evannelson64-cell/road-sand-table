// Analog pedals from the controller triggers (right = gas, left = brake).
// Pure maths.
//
// A light press gives gentle gas, a hard press gives full gas. Brake bites
// faster than gas rises, and braking cuts the throttle outright so pressing
// both triggers can never fight itself.

export const PEDAL_DEFAULTS = Object.freeze({
  deadzone: 0.05,
  throttleGamma: 1.6,
  brakeGamma: 1.2,
  throttleRise: 2.4, // per second
  throttleFall: 5,
  brakeRise: 7,
  brakeFall: 9,
  brakeCutsThrottle: 0.12,
});

const clamp01 = (value) => Math.max(0, Math.min(1, value));

function shape(raw, deadzone, gamma) {
  const scaled = clamp01((raw - deadzone) / (1 - deadzone));
  return Math.pow(scaled, gamma);
}

function slew(current, target, rise, fall, dt) {
  const step = (target > current ? rise : fall) * dt;
  return current + Math.max(-step, Math.min(step, target - current));
}

export class Pedals {
  constructor(options = {}) {
    this.options = { ...PEDAL_DEFAULTS, ...options };
    this.throttle = 0;
    this.brake = 0;
  }

  update(dt, { gas = 0, brake = 0 } = {}) {
    const o = this.options;
    const brakeTarget = shape(brake, o.deadzone, o.brakeGamma);
    let throttleTarget = shape(gas, o.deadzone, o.throttleGamma);
    if (brakeTarget > o.brakeCutsThrottle) {
      throttleTarget = 0;
    }

    this.brake = slew(this.brake, brakeTarget, o.brakeRise, o.brakeFall, dt);
    this.throttle = slew(this.throttle, throttleTarget, o.throttleRise, o.throttleFall, dt);
    if (this.brake > o.brakeCutsThrottle) {
      this.throttle = 0;
    }
    return { throttle: this.throttle, brake: this.brake };
  }

  reset() {
    this.throttle = 0;
    this.brake = 0;
  }
}
