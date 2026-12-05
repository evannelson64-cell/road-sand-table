// Quest controller mapping and the driving "brain" that combines wheel,
// pedals, gear, signals and help state. Pure logic, no DOM or Three.js.

import { Pedals } from './pedals.js';
import { SteeringWheel } from './steering.js';

// xr-standard gamepad layout as exposed by the Quest browser.
export const XR_BUTTON = Object.freeze({
  trigger: 0,
  squeeze: 1,
  thumbstick: 3,
  primary: 4, // A on the right, X on the left
  secondary: 5, // B on the right, Y on the left
});

/** What every control does, shown on the in-headset controller overlays. */
export const CONTROL_LABELS = Object.freeze({
  right: [
    { control: 'squeeze', name: 'GRIP', action: 'Hold the wheel (grip both)' },
    { control: 'trigger', name: 'TRIGGER', action: 'Gas (harder = faster)' },
    { control: 'primary', name: 'A', action: 'Drive / Reverse' },
    { control: 'secondary', name: 'B', action: 'Handbrake (hold)' },
    { control: 'thumbstick', name: 'STICK', action: 'Right signal (click); steer hands-off' },
  ],
  left: [
    { control: 'squeeze', name: 'GRIP', action: 'Hold the wheel (grip both)' },
    { control: 'trigger', name: 'TRIGGER', action: 'Brake (harder = stronger)' },
    { control: 'thumbstick', name: 'STICK', action: 'Left signal (click)' },
    { control: 'primary', name: 'X', action: 'Show / hide help' },
    { control: 'secondary', name: 'Y', action: 'Re-seat and recenter' },
  ],
});

const EMPTY_CONTROLLER = Object.freeze({
  connected: false,
  squeeze: 0,
  trigger: 0,
  primary: false,
  secondary: false,
  thumbstick: false,
  stickX: 0,
  stickY: 0,
});

function readController(source) {
  const pad = source?.gamepad;
  if (!pad) {
    return EMPTY_CONTROLLER;
  }
  const buttons = pad.buttons ?? [];
  const axes = pad.axes ?? [];
  return {
    connected: true,
    squeeze: buttons[XR_BUTTON.squeeze]?.value ?? 0,
    trigger: buttons[XR_BUTTON.trigger]?.value ?? 0,
    primary: Boolean(buttons[XR_BUTTON.primary]?.pressed),
    secondary: Boolean(buttons[XR_BUTTON.secondary]?.pressed),
    thumbstick: Boolean(buttons[XR_BUTTON.thumbstick]?.pressed),
    stickX: axes[2] ?? 0,
    stickY: axes[3] ?? 0,
  };
}

/** Collapse WebXR input sources into { left, right } button state. */
export function readControllers(inputSources) {
  const result = { left: EMPTY_CONTROLLER, right: EMPTY_CONTROLLER };
  for (const source of inputSources ?? []) {
    if (source.hand || (source.handedness !== 'left' && source.handedness !== 'right')) {
      continue;
    }
    result[source.handedness] = readController(source);
  }
  return result;
}

const GEAR_CHANGE_MAX_SPEED = 1.2;
const SIGNAL_CANCEL_TURN = 0.5; // rad of wheel before the signal can self-cancel
const SIGNAL_CANCEL_STRAIGHT = 0.12;
const STICK_DEADZONE = 0.12;

export class DriveControls {
  constructor(wheelOptions, options = {}) {
    this.wheel = new SteeringWheel(wheelOptions.geometry, wheelOptions.tuning);
    this.pedals = new Pedals(options.pedals);
    this.swapPedals = Boolean(options.swapPedals);
    this.reverse = false;
    this.helpVisible = true;
    this.signal = { left: false, right: false };
    this.signalTurned = false;
    this.previous = {};
  }

  rising(key, active) {
    const was = this.previous[key] === true;
    this.previous[key] = active;
    return active && !was;
  }

  /**
   * @param dt seconds
   * @param frame { controllers: {left,right}, hands: {left?,right?}, speed }
   */
  update(dt, { controllers, hands, speed = 0 }) {
    const left = controllers?.left ?? EMPTY_CONTROLLER;
    const right = controllers?.right ?? EMPTY_CONTROLLER;
    const events = [];
    let recenter = false;

    // Pedals are the triggers: right = gas, left = brake.
    const gasHand = this.swapPedals ? left : right;
    const brakeHand = this.swapPedals ? right : left;
    const pedals = this.pedals.update(dt, { gas: gasHand.trigger, brake: brakeHand.trigger });

    const rawStick = Math.abs(right.stickX) > STICK_DEADZONE ? -right.stickX : 0;
    const stick = Math.sign(rawStick) * Math.pow(Math.abs(rawStick), 1.5);
    // The wheel is gripped with the lower squeeze buttons, one per hand.
    const grips = { left: left.squeeze, right: right.squeeze };
    const wheel = this.wheel.update(dt, hands, speed, stick, grips);
    events.push(...wheel.events);

    if (this.rising('gear', right.primary)) {
      if (Math.abs(speed) <= GEAR_CHANGE_MAX_SPEED) {
        this.reverse = !this.reverse;
        events.push({ type: 'gear', reverse: this.reverse });
      } else {
        events.push({ type: 'gear-blocked' });
      }
    }
    if (this.rising('help', left.primary)) {
      this.helpVisible = !this.helpVisible;
      events.push({ type: 'help', visible: this.helpVisible });
    }
    if (this.rising('recenter', left.secondary)) {
      recenter = true;
      events.push({ type: 'recenter' });
    }

    // Signals are thumbstick clicks, since the triggers are the pedals.
    if (this.rising('signalLeft', left.thumbstick)) {
      this.setSignal('left', !this.signal.left);
    }
    if (this.rising('signalRight', right.thumbstick)) {
      this.setSignal('right', !this.signal.right);
    }
    this.autoCancelSignal(wheel.angle);

    return {
      steer: wheel.steer,
      wheelAngle: wheel.angle,
      throttle: pedals.throttle,
      brake: pedals.brake,
      handbrake: right.secondary,
      reverse: this.reverse,
      signal: { ...this.signal },
      held: wheel.held,
      ghost: wheel.ghost,
      grips,
      helpVisible: this.helpVisible,
      recenter,
      events,
    };
  }

  setSignal(side, on) {
    this.signal.left = side === 'left' ? on : false;
    this.signal.right = side === 'right' ? on : false;
    this.signalTurned = false;
  }

  // Like a real stalk: the signal cancels once the wheel has been turned
  // through the corner and comes back toward straight.
  autoCancelSignal(angle) {
    if (!this.signal.left && !this.signal.right) {
      return;
    }
    const direction = this.signal.left ? 1 : -1;
    if (angle * direction > SIGNAL_CANCEL_TURN) {
      this.signalTurned = true;
    } else if (this.signalTurned && Math.abs(angle) < SIGNAL_CANCEL_STRAIGHT) {
      this.setSignal('left', false);
    }
  }
}
