# Frostline (working title)

An original arcade trick-snowboarding game: three.js, custom arcade physics, everything generated in code.
Currently at **Stage 1 — greybox fun test**.

## Play
Static site, no build step: serve the repo root and open `index.html`.

    python3 -m http.server 8123   # then http://localhost:8123

Keyboard: ←/→ or A/D carve · hold Space to crouch, release to jump (release at a lip = PERFECT) ·
in the air ←/→ spin, ↑/↓ flip, J/K/L grabs · Shift boost · R respawn · Enter restart.
Touch: drag on the left half to carve/spin/flip; JUMP, BOOST and grab buttons on the right.

## Tuning feel
- `src/physics.js` → `TUNING` (gravity, air float, jump power, landing windows, boost).
- `src/camera.js` → `CAM` (distance, FOV kick, air pull-back).
- `src/tricks.js` → `SCORING`.
- `src/track.js` → `COURSE_1` (the course is data: segments + features).

## Layout
`src/main.js` loop + flow · `physics.js` riding model · `track.js` spline track generator ·
`rider.js` procedural rig · `tricks.js` naming/scoring · `camera.js` · `hud.js` · `input.js` · `particles.js`.
`vendor/` holds the three.js module build (MIT).

## Tests (need Playwright + a local server on :8123)
    node tools/sim.mjs [--boost] [-v]     # headless physics run, no browser
    node tools/playtest.mjs desktop|mobile  # scripted run with screenshots into shots/
    node tools/breaktest.mjs              # abuse tests
