// Step-by-step coaching shown on the dashboard. Pure state machine: feed it
// what the driver is doing and it says which instruction to show.

export const TUTORIAL_STEPS = Object.freeze([
  {
    id: 'grab',
    title: 'Hands on the wheel',
    text: 'Hold both controllers near the wheel rim. No button needed: the wheel grabs automatically.',
  },
  {
    id: 'steer',
    title: 'Steer',
    text: 'Turn the wheel left, then right. Reaching past the rim is fine; only the angle counts.',
  },
  {
    id: 'gas',
    title: 'Gas',
    text: 'Squeeze the RIGHT grip gently to pull away. Squeeze harder to go faster.',
  },
  {
    id: 'brake',
    title: 'Brake',
    text: 'Squeeze the LEFT grip to slow down and stop. A harder squeeze brakes harder.',
  },
  {
    id: 'done',
    title: 'You are driving',
    text: 'Right trigger / left trigger: signals. A: drive or reverse. X: show or hide help.',
  },
]);

const GRAB_HOLD_SECONDS = 0.5;
const STEER_ANGLE = 0.5; // rad each way
const GAS_SPEED = 3; // m/s
const STOP_SPEED = 0.6;
const DONE_VISIBLE_SECONDS = 8;

export class Tutorial {
  constructor() {
    this.index = 0;
    this.timer = 0;
    this.sawLeft = false;
    this.sawRight = false;
    this.reachedSpeed = false;
    this.finished = false;
  }

  get step() {
    return TUTORIAL_STEPS[this.index];
  }

  /** Progress through the lesson, 0..1. */
  get progress() {
    return this.index / (TUTORIAL_STEPS.length - 1);
  }

  /** Whether the dashboard card should still be drawn. */
  get visible() {
    return !this.finished;
  }

  advance() {
    if (this.index < TUTORIAL_STEPS.length - 1) {
      this.index += 1;
      this.timer = 0;
    }
  }

  skip() {
    this.index = TUTORIAL_STEPS.length - 1;
    this.finished = true;
  }

  update(dt, { held, wheelAngle, speed }) {
    if (this.finished) {
      return this.step;
    }
    this.timer += dt;
    const absSpeed = Math.abs(speed);

    switch (this.step.id) {
      case 'grab':
        if (held.left || held.right) {
          if (this.timer >= GRAB_HOLD_SECONDS) this.advance();
        } else {
          this.timer = 0;
        }
        break;
      case 'steer':
        if (wheelAngle > STEER_ANGLE) this.sawLeft = true;
        if (wheelAngle < -STEER_ANGLE) this.sawRight = true;
        if (this.sawLeft && this.sawRight) this.advance();
        break;
      case 'gas':
        if (absSpeed > GAS_SPEED) {
          this.reachedSpeed = true;
          this.advance();
        }
        break;
      case 'brake':
        if (absSpeed < STOP_SPEED) this.advance();
        break;
      case 'done':
        if (this.timer >= DONE_VISIBLE_SECONDS) this.finished = true;
        break;
      default:
        break;
    }
    return this.step;
  }
}
