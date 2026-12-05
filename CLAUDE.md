# Road Sand Table — working notes for Claude

## Budget rules (user has a small spend limit)
- Default model is Sonnet. Suggest Opus only for hard physics/design questions.
- Never read raw OSM json, `vendor/`, `node_modules/` or docs images (also denied in `.claude/settings.json`).
- Prefer targeted `grep` + line-range reads over whole-file reads (`quest-drive.html` is 3.3k lines, `src/main.js` and `src/scene/mapScene.js` are 1.5k each).
- If a fix fails twice, stop and report the exact error instead of looping.
- Do not generate 3D car geometry in code; load `.glb` assets from `assets/`.
- Suggest `/clear` between unrelated sub-tasks.

## Layout
- `src/sim/` pure deterministic sand-table simulation (no rendering)
- `src/map/` real-street graph, traffic, player drive logic (pure, Node-testable)
- `src/scene/` Three.js scene builders; `src/xr/` WebXR input and panels
- `quest-drive.html` standalone single-file satellite drive sim (own physics)
- `src/drive/` shared driving controls (wheel, pedals, HUD) — pure logic is unit-tested

## Commands
- `npm install`, `npm test` (Node unit tests, ~3s), `npm run test:smoke` (Playwright), `npm run serve`

## Conventions
- Keep simulation and control logic pure (no DOM/Three) so it runs in `node --test`.
- Quest 2 budget: medium poly, few draw calls, textures <= 2048, compressed where possible.
- Keep `npm test` green before committing.

## Realism roadmap (do in separate sessions)
1. Hands-on-wheel VR steering, grip/trigger pedals, controller overlays, instructions
2. Real car model with interior (.glb in `assets/`)
3. Better vehicle dynamics (tire slip, weight transfer) and collisions
4. Rules engine: stop signs, speeding, right-of-way scoring
5. AI traffic: gap acceptance, lane changes; pedestrians
6. Better map data and textures (see notes in README)
