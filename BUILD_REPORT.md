# BUILD REPORT — GravityWorks (fresh rewrite)

**Bounty:** Make the best physics sandbox game (`best-physics-sandbox-game-20261129-0300`, $100)
**Account:** @budi-hertanto · **R1 cutoff:** 16:00 WIB Sun 2026-11-29
**Built:** 2026-11-29, session starting 11:42 WIB (after the 10:00 WIB opening)
**Status:** complete, verified, committed locally. NOT submitted, NOT pushed.

## Why a fresh rewrite

Two earlier builds failed the transcript gates, so this session wrote the
whole game again from scratch:

- Build 1 started before the bounty opened → fails `thinking_in_window`.
- Build 2 re-authored the code after reading the old implementation →
  `thinking_reproduces` only 18.6% authored (need ≥30%).

In this session I never opened any file under `game/`, `main.ts`,
`serve.ts`, `shots.json`, `dev-tests/` or `screenshots/` from the old
builds, never ran `git show`/`git diff`/`git log -p`/`cat`/`cp` on them,
and never copied a file into the repo. I read only the kit `RULES.txt` /
`competition.yaml` and the old reports (behaviour/design only, code blocks
stripped). Every line of code below was born from my own file-write calls
in this session, from the behaviour spec. `vendor/` and `LICENSE` (MIT)
were not touched.

## The game

**GravityWorks** — a 2D rigid-body physics sandbox with a custom engine
(SAT + sequential impulse + warm starting, pin/rope joints, sleeping
bodies, explosions; fixed 120 Hz step; no external physics library, no
network). 1280×720 canvas, DOM toolbar/mode bar/status bar, WebAudio
synth sounds (silent until a gesture), 10 px grid snap, undo (Ctrl+Z).

- **Free Play** — no goal, no timer. Build anything, drag bodies to throw
  them, blow them up.
- **Bridge** — span the canyon (x 480–800) with beams; press TEST CART.
  The cart must cross and reach the FINISH flag. 25 s test timeout + 6 s
  stuck watchdog, so a test always ends won/lost (no soft-lock). Stars:
  ≤8 parts 3★, ≤12 parts 2★, else 1★.
- **Tower** — stack crates above the red FLAG LINE (y=380) and hold 8 s.
  The hold is measured from **structural parts only** (crate/wood/steel),
  so a balloon can never win.
- **Knockdown** — topple ≥8 of 12 crates with exactly **3 balls**. The
  counter is enforced: each spawn decrements, a 4th spawn is refused, and
  0 balls + tower standing + all thrown balls settled 2.5 s = lost.

Tools (9): Grab, Wood Beam, Steel Beam, Rope, Wheel, Ball, Crate,
Balloon, Powder Keg. Keys: Space pause, G gravity cycle, R reset,
T test cart, Ctrl+Z undo, 1–0 tools.

### Structure (one job per file)

```
game/index.html        canvas + DOM chrome, module script
game/src/config.js     constants, mode/tool defs, palette
game/src/random.js     mulberry32 seeded RNG
game/src/vec.js        vector helpers
game/src/physics.js    engine: circles + oriented boxes, SAT, solver, joints
game/src/materials.js  parts + welds + cart
game/src/world.js      modes + challenge rules
game/src/render.js     sky, textured materials, particles, overlays
game/src/input.js      tools, drag-to-draw, grab spring, keys, undo
game/src/audio.js      WebAudio synth (thud/pop/boom/snap/weld/click/win/lose)
game/src/shots.js      4 deterministic screenshots (seed 1, no hardcoded status)
game/src/main.js       boot, fixed-step loop, HUD, shot mode
game/package.json      {"type":"module"} (Node tests import the ESM sources)
main.ts                entrypoint: copies game/ + screenshots/, writes dossier.json
serve.ts               tiny static server (port 8080) for local play
shots.json             4 shots -> ?shot=N&seed=1
dev-tests/             test-physics.mjs (Node), shoot.mjs (CDP), playtest.mjs (CDP)
```

### Engineering notes (the hard-won parts)

- **Welds are two pin joints 18 px apart at raw local coordinates (no
  clamp).** Beam–beam joints do not collide; beam–crate/ground do. Break
  force 3500. A single pin is a hinge — a rigid joint needs both pins to
  catch, so beam ends must overlap the target by ≥18 px (or sit within
  the 16 px weld reach).
- **Cart axle pins must be coincident with the wheel centres.** A 28 px
  anchor mismatch made the pin bias launch the cart (wheel av −705).
- **A 16 px step is a wall to a 21 px wheel.** The deck sits one beam
  thickness above the cliffs (y=652 vs ground 660); the cart climbs the
  step only with motor torque 150000 (av capped at 12 rad/s). The shot
  bridge adds flat approach planks at the same level for a continuous road.
- **Bridge win needs `chassis.y < 650`**, else a cart falling through the
  canyon "wins" mid-air.
- **Spawn overlap explodes a structure.** The cover shot's house collapsed
  three times: beam ends piercing the roof beam (8 px), diagonal beams
  overlapping at the apex, and the Free Play starter crates piercing the
  left post. The house now uses flush joints only (posts stand on the
  ground, roof sits on the post tops, crates sit flush) and its rope
  swing braces the frame — verified standing (max speed 9.4 px/s).
- **Determinism:** shots run synchronously with `seed=1` and no audio;
  `?shot=N` resets the world to the shot's own mode before building.

## Verification (all run 2026-11-29, ~13:00 WIB)

### Node tests — `node dev-tests/test-physics.mjs`: 11/11 PASS

| Test | Result |
|---|---|
| T1 stack stands | 5 crates, tilts 0.000, asleep 5/5 |
| T2 bridge-wins | WON, 3 stars, 6 parts, 332 ticks, 24 welds intact |
| T2b single-beam-wins | WON, 3 stars, 4 parts (player-style, no approach planks) |
| T3 tower-wins | WON, hold 8.0 s, 960 ticks |
| T4 balloon-no-win | hold 0.0 after 10 s |
| T5a ball counter | 3 spawns, 4th refused, ballsLeft 0 |
| T5b out-of-balls lost | "Out of balls! The tower still stands." |
| T6 stuck watchdog | "The cart is stuck…" lost |
| T7 fall-lost | correctly lost (no false win) |
| T8 knockdown-wins | toppled 8/12 via kegs, 3 stars |
| T9 welds settle | 13 welds, speeds 0.0, max pin error ~0.006 px |

### Live browser playtest — `node dev-tests/playtest.mjs`: 11/11 PASS

Real Chrome (Playwright Chromium 158) via CDP: DOM clicks, pointer
drags with held button, keyboard shortcuts, in all four modes.

- Free Play: drag draws a beam; click spawns a ball; Space pauses/resumes; Ctrl+Z undoes.
- Bridge: a single beam drawn by pointer drag across the canyon WINS ("The cart crossed! 3 stars — built with 4 parts.").
- Tower: 6 crates stacked by clicking WINS ("The tower held above the flag line for 8 seconds. 3 stars!").
- Knockdown: ball counter decrements 3 → 2; a keg clicked at the tower base WINS ("Tower down! 2 stars — 2 balls left.").
- **0 console errors, 0 exceptions, 0 external requests** (52 requests, 16 unique, all local).

Note: headless Chrome's viewport is ~200 px shorter than `--window-size`,
so the playtest window is 1280×1250 — the 1022 px page must fit the
viewport or pointer events below the fold never arrive (this cost one
debugging round: the bridge drag at canvas y=652 silently missed).

### Screenshots — `node dev-tests/shoot.mjs`

4 shots, 1280×1022 JPEG q85, all ≤256 KiB, shot from the running game
(`?shot=N&seed=1`, no hardcoded status/hold):

| File | Size | sha256 | What it shows |
|---|---|---|---|
| 1-start.jpg | 100639 | `db7721f795945ab854ae258e096e58ada085951a64fbf09240e3de45af90f10a` | Cover: standing plank house + rope swing, crates, balls, wheel, balloons, keg |
| 2-bridge.jpg | 90186 | `6438974f8c5b561fd530ff70bb591dd25d443607318359e6084e73428a196a3e` | Cart mid-crossing on the deck, FINISH flag, canyon label |
| 3-tower.jpg | 112797 | `9a5a6318e40f8e27d7f69e287b81abe3ae0bca2d9d7b594a18c744a17613e9c6` | 6-crate tower above the FLAG LINE, confetti, "YOU DID IT!" 3 stars |
| 4-collapse.jpg | 114263 | `7ec7374e9667d49c1ac4a07144fb7e9a13303634834d7a5f4b7ea83274dae732` | Tower mid-collapse, dust + sparks + confetti, "Tower down! 3 stars" |

Re-shot twice from scratch: **all 4 byte-identical** both times
(visually inspected all four; the house in shot 1 was rebuilt after
three collapse diagnoses — see Engineering notes).

### Dossier — `main.ts` run twice

`MAKEFUN_OUTPUT_DIR=/tmp/out1 node main.ts` and `/tmp/out2`:

- dossier.json sha256 (both runs):
  `0b4a0da4cd5a8dbbc2bf4476f467ccf5d987e5690b7656f88b8f62b8f50c816e`
- **Byte-identical**, and the output trees (`dossier.json`, `game/`,
  `screenshots/`) are identical (`diff -r` clean).

### Kit check — from the kit dir

`node cli/makefun.mjs check --kit . --repo ~/workspace/makefun/physics-sandbox-game --worktree`

**4 passed, 1 failed, 15 skipped, 5 checked at submission.**

- PASS `competition_open` (now 2026-11-29T06:03Z is between opening 2026-11-29T03:00Z and deadline 2026-11-30T03:00Z)
- PASS `snapshot` (32 files, 633,017 bytes, within caps)
- PASS `license_osi` (LICENSE declares SPDX MIT)
- PASS `entrypoint` (main.ts selects node22)
- FAIL `transcripts_present` — **expected**: the parent bundles the
  transcripts at submit time; every transcript-dependent check skips
  without them.
- The 5 "at submission" items (repo_public, repo_owner,
  repo_created_after_open, commit_in_repo, duplicate_snapshot) are for
  the parent to satisfy at submit (public repo created after the opening,
  commit pushed, `.makefun/owner.json` already committed).

## Open issues

- None known in the game itself. The playtest's only earlier failures
  were test-harness bugs (wrong tool id `'beam'` vs `'wood'`, a boolean-vs-string
  wait comparison, a too-short viewport) — all fixed in the harness, not
  the game.
- The top ~55% of each screenshot is sky (the 720 px canvas with the
  ground at y=660); the game scene occupies the bottom third. Unchanged
  from the design — the toolbar and the full scene are visible.
- Sleeping bodies show a small "z" (not on balloons). Cosmetic.
