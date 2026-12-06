# Musvamos Pingpong

Table tennis in the browser. Your hand is the paddle: the laptop camera reads your palm through MediaPipe Pose and drives a 3D paddle. It also plays with a mouse or a touch screen.

Play now: https://taufiqmus.github.io/telapak/

The game is in English by default. Bahasa Indonesia is available under Settings → Display & sound → Language.

## Modes

| Mode | What it is |
|---|---|
| Quick match | One match against the computer: Easy, Medium or Hard |
| World Tour | Six knockout tournaments of 8 players (you + 7 opponents): Neighborhood Cup, City Championship, National Championship, Asian Championship, World Championship, Masters Finals. Quarterfinal, semifinal, final, and a **bronze medal match** for the two losing semifinalists. Any medal unlocks the next tournament |
| League | Three divisions of six players, five weeks per season (everyone plays everyone once). The table sorts by wins, then point difference, then points scored. Top three take the podium, top two are promoted |
| Gauntlet | Every opponent in order from the easiest, short games to 5 points. One loss ends the run. Bronze at 5 wins, silver at 10, gold at 15, and the Legend title for beating all 21 |
| Practice | A ball machine keeps feeding you. Left score = balls in, right = misses |
| Tutorial | Five steps: move the paddle, hit, return three balls, topspin, power shot |
| Two players, one camera | Two people in front of one laptop, split screen |
| Create room / Join | Two laptops over WebRTC (PeerJS) |

There are 21 opponents, from local club players to the Masters: 12 Indonesian players and 9 from India, Japan, Brazil, Ghana, Korea, the Philippines, Malaysia, China and Singapore. Each has a playing style (lobber, chopper, topspin looper, short game, counter-hitter, ...) and a weakness you see after you have played them once. Their strength order is checked with headless match simulations (`test/sim.js`).

## Celebrations and the podium

- **After every match** the broadcast camera orbits the winner while they celebrate. You also get a big title (Victory!, Champion!, Bronze medal!, ...), a fanfare and confetti, with fireworks on top for big wins. The orbit keeps running behind the results screen. Space or a click skips ahead.
- **Podium ceremony**: when a tournament, league season or gauntlet ends with a medal for you, the table is cleared and the top three stand on a three-step podium. Each wears a medal, and the champion lifts a trophy while silver and bronze wave and thank the crowd. Spotlights, spark fountains, fireworks over the stands, confetti and a victory anthem go with it. The LED boards and scoreboards carry the name and colors of the competition you are playing.

## Technique

- **Direction**: paddle position and palm tilt set where the ball goes.
- **Forehand and backhand**: paddle on your hitting-hand side = forehand, across your body = backhand. "Hand" in Settings picks the hitting side.
- **Power** comes from swing speed. **Smash**: a very fast swing (over 3.2 m/s) on a high ball.
- **Spin**: swing upward = topspin (dips, kicks low, red trail); swing downward = backspin (blue trail); sideways = sidespin.
- **Lob**: paddle far back, swing up. **Drop shot**: very soft touch close to the table.
- **Serve**: the ball is always tossed. With the camera, hold the ball in your free hand and lift it quickly (at least 16 cm). With mouse or touch, click or tap. Hit it on the way down (Arcade also allows on the way up).
- **Hit assist** (Settings): Arcade (easiest), Full, Normal (about 1 in 18 shots fails) and Realistic (about 1 in 9). Errors are not random: off-center contact, over-hitting, too wide an angle, or not countering the opponent's spin. The point message tells you which.
- **Ball physics**: air drag, Magnus force, frictional bounces, net cords (a serve that clips the net and lands is a let) and edge balls.
- **Head-tracked view** (on by default): leaning left, right or down moves the first-person camera.
- **Full calibration** (Pause menu or L): 7 guided paddle positions map your own reach to the whole table.
- **Graphics**: Low, Medium, High, Ultra (adds ambient occlusion, bloom and MSAA). They all use the same arena and characters.

## Running locally

ES modules do not load from `file://`, so serve the folder:

```sh
npm run dev        # http://127.0.0.1:8080
npm test           # physics, scoring, competitions, expressions, storage
```

The camera only works on `localhost` or HTTPS.

## Code layout

| File | Contents |
|---|---|
| `js/physics.js` | Ball physics, spin, scoring rules, hand-to-paddle mapping. Pure, tested in `test/` |
| `js/pose.js` | Camera, MediaPipe Pose, One Euro filter, per-player calibration |
| `js/cpu.js` | Computer opponent and the 21 opponent profiles (`LAWAN`) |
| `js/karier.js` | World Tour: draws, brackets, bronze match, medals, podium, simulated matches between opponents. Pure, tested |
| `js/liga.js` | League (round-robin fixtures, table) and Gauntlet. Pure, tested |
| `js/i18n.js` | All text in English and Bahasa Indonesia; `t(key, vars)`, `data-i` attributes in `index.html` |
| `js/emosi.js` | Character expressions: reaction choice (rules + weighted draw + temperament) and motion curves, including the podium gestures. Pure, tested |
| `js/scene.js` | Three.js: arena, equipment, characters, effects, cameras (first person, broadcast, menu, celebration orbit, podium), confetti, fireworks, podium ceremony |
| `js/arena.js` | Hall: court, LED boards and scoreboards with competition themes, stands with crowd, light rig |
| `js/alat.js` | Table, net, ball and paddle at real size |
| `js/tokoh.js` | Skinned human characters and their skeleton |
| `js/gerak.js` | Per-frame body motion from the paddle position: arm IK and grip, footwork, torso turn, gaze, serve, expressions, upright podium stance |
| `js/genggam.js` | Paddle grip: fingers close until they touch the paddle |
| `js/net.js` | PeerJS room |
| `js/main.js` | Menus, modes, competitions, main loop, guest netcode, tutorial, stats, celebration and ceremony flow |
| `js/audio.js` | Synthesized sound: hits, bounces, crowd, hall reverb, fanfares, defeat sting, podium anthem |
| `js/store.js` | Stats, achievements, competition progress (localStorage) |
| `sw.js` | Service worker: works offline after the first load |

Code comments and identifiers are in Indonesian.

## 3D characters

Nine full human bodies (face, hair, clothes, shoes, 72-bone skeleton) built from CC0 MakeHuman data by `tools/tokoh/buat.py`. Opponents without their own body reuse one with a different kit and colors. There are no animation clips. `js/gerak.js` solves the pose every frame from where the paddle is: anatomical joint limits, a computed shakehand grip, footwork, split steps, and expression channels layered on top. Sources and licences are listed in `assets/tokoh/README.md`.

```sh
git clone https://github.com/makehumancommunity/mpfb2
git clone https://github.com/makehuman-js/makehuman-data
python3 tools/tokoh/buat.py --mpfb mpfb2 --data makehuman-data
```

To add an opponent who uses an existing body, add an entry to `LAWAN` (`js/cpu.js`) with `tokoh` and `seragam`, and add its texts (`o.<id>.g`, `o.<id>.w`) to both languages in `js/i18n.js`.

## Two-laptop duel

The host runs physics and scoring. The guest predicts the ball and judges its own hits; the host validates them, favoring the hitter so lag never makes the guest "miss through" the ball.

## Tuning the hitbox from real play

Every hit and near miss is logged (ball-to-paddle distance) on the player's laptop. Type `musvamosLog()` in the browser console to export it for tuning `HIT` and the timing window in `js/physics.js`.

## Automated testing

`?debug` in the URL exposes `window.__musvamos` (game state, view, and hooks such as `uji.bukaUpacara`) for browser test scripts.

## Release

GitHub Pages serves the `main` branch. When the file list in `sw.js` changes, bump `CACHE`. Saved progress keeps its old `telapak-*` localStorage keys, so existing players keep their stats and trophies.
