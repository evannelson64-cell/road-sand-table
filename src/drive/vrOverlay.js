// Three.js presentation for the VR driving controls: controller help cards,
// ghost hands on the wheel rim, the dashboard coach card, signal lights and
// haptics. All canvases are redrawn only when their state actually changes.

import * as THREE from 'three';
import { CONTROL_LABELS } from './controls.js';

const FONT = '-apple-system, Segoe UI, Roboto, sans-serif';

function makeCanvasMaterial(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  });
  return { canvas, texture, material, context: canvas.getContext('2d') };
}

function roundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  if (typeof context.roundRect === 'function') {
    context.roundRect(x, y, width, height, radius);
  } else {
    context.rect(x, y, width, height);
  }
}

function isActive(control, pad) {
  switch (control) {
    case 'squeeze': return pad.squeeze > 0.05;
    case 'trigger': return pad.trigger > 0.1;
    case 'thumbstick': return pad.thumbstick || Math.abs(pad.stickX) > 0.12;
    default: return Boolean(pad[control]);
  }
}

/** A billboarded card above a controller listing what each control does. */
export function createControllerCard(side) {
  const rows = CONTROL_LABELS[side];
  const width = 560;
  const rowHeight = 64;
  const height = 70 + rows.length * rowHeight + 16;
  const surface = makeCanvasMaterial(width, height);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.2 * (height / width)),
    surface.material,
  );
  mesh.renderOrder = 20;
  mesh.position.set(0, 0.13, -0.02);
  let lastKey = '';

  function draw(pad, gearReverse) {
    const key = [
      rows.map((row) => (row.control === 'squeeze'
        ? Math.round(pad.squeeze * 20)
        : isActive(row.control, pad) ? 1 : 0)).join(','),
      gearReverse ? 'R' : 'D',
    ].join('|');
    if (key === lastKey) return;
    lastKey = key;

    const c = surface.context;
    c.clearRect(0, 0, width, height);
    c.fillStyle = 'rgba(10, 16, 20, 0.88)';
    roundedRect(c, 0, 0, width, height, 28);
    c.fill();

    c.fillStyle = '#8fb8a5';
    c.font = `700 30px ${FONT}`;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillText(side === 'left' ? 'LEFT HAND' : 'RIGHT HAND', 24, 36);

    rows.forEach((row, index) => {
      const y = 70 + index * rowHeight;
      const active = isActive(row.control, pad);

      c.fillStyle = active ? 'rgba(127, 208, 166, 0.95)' : 'rgba(255, 255, 255, 0.1)';
      roundedRect(c, 16, y, width - 32, rowHeight - 8, 14);
      c.fill();

      if (row.control === 'squeeze') {
        c.fillStyle = 'rgba(127, 208, 166, 0.95)';
        roundedRect(c, 16, y, Math.max(0, (width - 32) * pad.squeeze), rowHeight - 8, 14);
        c.fill();
      }

      c.fillStyle = active ? '#0d1a14' : '#9fd0b8';
      c.font = `800 26px ${FONT}`;
      c.fillText(row.name, 30, y + (rowHeight - 8) / 2);
      c.fillStyle = active ? '#0d1a14' : '#eef5f1';
      c.font = `600 26px ${FONT}`;
      let action = row.action;
      if (side === 'right' && row.control === 'primary') {
        action = gearReverse ? 'Gear: REVERSE (A: Drive)' : 'Gear: DRIVE (A: Reverse)';
      }
      c.fillText(action, 150, y + (rowHeight - 8) / 2);
    });
    surface.texture.needsUpdate = true;
  }

  return { mesh, draw };
}

/** The instruction card floating above the dashboard. */
export function createCoachCard() {
  const width = 720;
  const height = 260;
  const surface = makeCanvasMaterial(width, height);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 * (height / width)), surface.material);
  mesh.renderOrder = 20;
  let lastKey = '';

  function wrap(context, text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (context.measureText(test).width > maxWidth && line) {
        context.fillText(line, x, y);
        line = word;
        y += lineHeight;
      } else {
        line = test;
      }
    }
    context.fillText(line, x, y);
  }

  function draw(step, progress) {
    const key = `${step.id}|${Math.round(progress * 20)}`;
    if (key === lastKey) return;
    lastKey = key;
    const c = surface.context;
    c.clearRect(0, 0, width, height);
    c.fillStyle = 'rgba(10, 16, 20, 0.9)';
    roundedRect(c, 0, 0, width, height, 30);
    c.fill();
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillStyle = '#7fd0a6';
    c.font = `800 44px ${FONT}`;
    c.fillText(step.title, 34, 74);
    c.fillStyle = '#eef5f1';
    c.font = `600 33px ${FONT}`;
    wrap(c, step.text, 34, 128, width - 68, 44);
    c.fillStyle = 'rgba(255, 255, 255, 0.14)';
    roundedRect(c, 34, height - 38, width - 68, 12, 6);
    c.fill();
    c.fillStyle = '#7fd0a6';
    roundedRect(c, 34, height - 38, Math.max(12, (width - 68) * progress), 12, 6);
    c.fill();
    surface.texture.needsUpdate = true;
  }

  return { mesh, draw };
}

/**
 * A simple virtual hand: a palm plus four fingers that curl as the lower
 * grip is squeezed (see setGhostGrip). Shown at the controller, and on the
 * rim while the hand is holding the wheel.
 */
export function createGhostHand() {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ color: '#d7dde0' });
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.09), material);
  group.add(palm);
  group.userData.fingers = [];
  for (let i = 0; i < 4; i += 1) {
    // Each finger pivots at the knuckle line so it can curl toward the palm.
    const pivot = new THREE.Group();
    pivot.position.set(-0.024 + i * 0.016, -0.005, -0.045);
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.02, 0.05), material);
    finger.position.set(0, 0, -0.025);
    pivot.add(finger);
    group.add(pivot);
    group.userData.fingers.push(pivot);
  }
  group.visible = false;
  return group;
}

/** Curl the fingers of a ghost hand. amount: 0 = open, 1 = fully closed. */
export function setGhostGrip(hand, amount) {
  const curl = Math.max(0, Math.min(1, amount)) * 1.3;
  for (const pivot of hand.userData.fingers ?? []) {
    pivot.rotation.x = curl;
  }
}

/** Two arrow lights on the dash that blink with the turn signals. */
export function createSignalLights(position) {
  const group = new THREE.Group();
  group.position.copy(position);
  const make = (direction) => {
    const shape = new THREE.Shape();
    shape.moveTo(0.014 * direction, 0);
    shape.lineTo(-0.008 * direction, 0.012);
    shape.lineTo(-0.008 * direction, -0.012);
    shape.closePath();
    const material = new THREE.MeshBasicMaterial({ color: '#2b3a2f', toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    mesh.position.x = 0.045 * direction;
    group.add(mesh);
    return material;
  };
  const left = make(-1);
  const right = make(1);
  const off = new THREE.Color('#2b3a2f');
  const on = new THREE.Color('#58ff8a');

  function update(signal, timeSeconds) {
    const blink = Math.floor(timeSeconds * 2.6) % 2 === 0;
    left.color.copy(signal.left && blink ? on : off);
    right.color.copy(signal.right && blink ? on : off);
  }
  return { group, update };
}

/** Short controller vibration. Silently does nothing without an actuator. */
export function pulse(source, intensity = 0.4, durationMs = 40) {
  const pad = source?.gamepad;
  if (!pad) return;
  const actuator = pad.hapticActuators?.[0];
  if (actuator?.pulse) {
    actuator.pulse(intensity, durationMs);
    return;
  }
  pad.vibrationActuator?.playEffect?.('dual-rumble', {
    duration: durationMs,
    strongMagnitude: intensity,
    weakMagnitude: intensity,
  }).catch?.(() => {});
}
