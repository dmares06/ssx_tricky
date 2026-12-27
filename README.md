# Frostline (working title)

An original arcade trick-snowboarding game: three.js, custom arcade physics, everything generated in code.
Currently in **Stage 2 (vertical slice)**: skinned human riders with spring-driven animation, four selectable riders,
six grabs, combos, signature tricks, five AI rivals, live standings, medals and synthesised audio.

## Play
Static site, no build step: serve the repo root and open `index.html`.

    python3 -m http.server 8123   # then http://localhost:8123

Keyboard: ←/→ carve · hold Space to crouch, release to jump (at a lip = PERFECT, on GO = launch boost) ·
air: ←/→ spin, ↑/↓ flip, J K L U I O grabs (hold to tweak) · Shift boost · E signature trick (needs a full meter) ·
R respawn · M mute · Enter restart. Touch: drag on the left half; buttons on the right.

## Tuning feel
- `src/physics.js` → `TUNING` (gravity, air float, jump power, landing windows, boost).
- `src/camera.js` → `CAM` (distance, FOV kick, air pull-back).
- `src/tricks.js` → `SCORING` (points, tweak, repeat decay, combo).
- `src/ai.js` → `RIVALS` (personalities) · `src/riders.js` → `RIDERS` (looks + stats).
- `src/track.js` → `COURSE_1` (the course is data: segments + features).

## Layout
`src/main.js` loop + flow · `physics.js` riding model · `track.js` spline track generator ·
`rider.js` skinned procedural rider + animation · `riders.js` rider data · `ai.js` rivals · `audio.js` Tone.js synth audio · `sky.js` sky/sun/far ranges · `scenery.js` forest + course dressing · `tricks.js` naming/scoring · `camera.js` · `hud.js` · `input.js` · `particles.js`.
`vendor/` holds the three.js module build and its post-processing passes (MIT).

Quality: add `?q=0|1|2` to force a level (0 = no shadows, 1 = shadows, 2 = shadows + bloom). Without it the game picks one and steps down automatically if the frame rate sags.

## Tests (need Playwright + a local server on :8123)
    node tools/sim.mjs [--boost] [-v]     # headless physics run, no browser
    node tools/playtest.mjs desktop|mobile  # scripted run with screenshots into shots/
    node tools/breaktest.mjs              # abuse tests
    node tools/race.mjs [--good]          # headless race vs the AI, for balance
    node tools/spots.mjs 8123 after desktop 2   # five fixed screenshot spots
    node tools/fps.mjs desktop|mobile     # frame rate per quality level
