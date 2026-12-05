# Handoff: VR driving redesign (road-sand-table)

Read this and `CLAUDE.md` first. Do not re-explore the repo. Budget is tight (about $10 total, about $1.25 spent so far).

## Goal
Make the VR driving in `quest-drive.html` more realistic and Quest 2 friendly:
hands-on-wheel steering, grip pedals, controller overlays, built-in instructions,
a better car interior, then better map data and textures. Medium poly, not low poly.

## Done (uncommitted, in the working tree)
- `CLAUDE.md`, `.claude/settings.json` (deny rules for big data/vendor files).
- `src/drive/steering.js`: wheel angle is the hand's polar angle around the wheel axis, so stretching past the rim does not change the angle. Auto-grab by proximity (grip is a pedal), easy grab, hard release, 540 degree lock, self-centering, thumbstick fallback, ghost hand on the rim.
- `src/drive/pedals.js`: right grip = gas, left grip = brake, with deadzone, curves and slew limits. Brake cuts gas.
- `src/drive/controls.js`: Quest button mapping, labels, gear (A, only when nearly stopped), signals (triggers, self-cancel), handbrake (B), help toggle (X), re-seat (Y).
- `src/drive/tutorial.js`: grab, steer, gas, brake, done.
- `src/drive/vrOverlay.js`: controller help cards, coach card, ghost hands, signal lights, haptics.
- `quest-drive.html`: wired in. The cabin is anchored to the real seat using `getOffsetReferenceSpace`, with fallback to the old head-locked cabin. Gear-aware pedal physics (keyboard path unchanged). `xrInfo().drive` exposes state for tests.
- Tests: 26 new unit tests (64 total pass via `npm test`). Existing desktop smoke test `tests/smoke/quest-drive.spec.js` passes. Shared stubs moved to `tests/smoke/helpers/questDriveStub.js`.
- New VR emulator test `tests/smoke/quest-drive-xr.spec.js`: **FAILED at its last assertion only** (6 min run). Passed: seat anchoring, both hands grab, 0.8 rad turn, stretched-hand turn, gas, brake cutting the throttle. Failed: after 50 more frames with the left grip squeezed, speed was still 6.23 m/s (expected < 0.5) at line 103. Cause not investigated: either braking is not slowing the car enough in `updateCar`, or the test's frame-count timing under the 2 fps emulator is off. Next step: print `speed` before and after the brake phase, or use `window.__questDrive.drive()` style stepping, instead of guessing. The emulator renders in software (about 2 fps), so keep frame waits small. Run: `npx playwright test tests/smoke/quest-drive-xr.spec.js --timeout=540000`.

## Not verified
- Nothing has run on a real Quest. Positions of the signal lights (-0.34, 1.045, -0.7), the coach card (-0.34, 0.99, -0.93) and the ghost hand orientation were guessed and need a visual check.
- `XRControllerModelFactory` fetches controller models from a CDN at runtime.

## Car model (not done)
- Sketchfab downloads need the user's login. Licenses must be checked on each page.
- Honda e (CC BY 4.0, FBX): 2.2M triangles, far too heavy.
- Skoda classic: 45k triangles, separate steering wheel and "HQ interior mesh". License not confirmed.
- Plan: user downloads a `.glb` (target at most 60-80k triangles for the interior, textures at most 2048) into `assets/car/`. Then write a loader that finds nodes by name (steering wheel, mirror, gauges) and falls back to the procedural cockpit. Do not generate car geometry in code.

## Next steps (one per session, `/clear` between)
1. Check the XR test result. If it fails twice, stop and report the exact error.
2. Visually check overlay placement (one desktop screenshot).
3. Commit on a branch and open a PR (nothing pushed yet).
4. Car model loader once a `.glb` exists.
5. Realism ideas: better tire physics, rules engine, AI gap acceptance, KTX2 textures, CC0 PBR textures (Poly Haven, ambientCG), better map data (OSM lanes and maxspeed tags, Overture buildings, USGS lidar).

## Cost rules
Use Haiku for small edits and commands, Sonnet for physics and debugging. No Opus. Avoid web searches unless needed. Do not poll background tasks.
