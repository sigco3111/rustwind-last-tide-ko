> Original edition documentation. Original media links open upstream.

<h1 align="center">RUSTWIND</h1>
<p align="center"><b>The sea is coming back.</b><br>A motorcycle chase across the floor of a drained ocean. Runs in the browser.</p>
<p align="center">Made with <b>Claude Opus 5.6</b> and the <b><a href="https://blyth.ai">Blyth AI</a> MCP</b></p>


**[Play it in the browser](https://yusufkuscu.github.io/rustwind-last-tide/)** · **[Watch the trailer](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/rustwind-trailer.mp4)** (42 s, with sound)

One night the moon came too close and pulled the sea off its floor. Now it is letting go, and you are still down there.
You are a courier in a brass diving helmet with the last living jellyfish in a tank on your back. Behind you is a wall of
water the height of a cathedral. Ride.

## Run it

Needs Node.js 20.19 or newer.

```bash
git clone https://github.com/Yusufkuscu/rustwind-last-tide.git
cd rustwind-last-tide
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. It uses relative paths, so it works from any folder on any static host.

## The game

![Title screen](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/title.jpg)

| Road | Depth | What is there |
|---|---|---|
| **The Coral Shelf** | 40 m | Coral, whale bones, tide pools, a harbour built from hulls |
| **Standing Waves** | 900 m | The sea froze while it was leaving. Low grip, aurora |
| **Black Smokers** | 2,600 m | Volcanic chimneys, tube worms, falling fire |
| **The Midnight Zone** | 10,200 m | No light except what lives there, and your wheel tracks |

All four roads are open from the start. Each has three medals, a bounty rider and its own leviathan.

| Machine | |
|---|---|
| **Pilotfish** | Does everything, complains about nothing |
| **Manta** | Light and nervous. Opens its wings in the air and glides |
| **Hermit** | Carries its house. Wins every shove |
| **Swordfish** | A torpedo with handlebars. Fastest in a straight line |
| **Eel** | Shocks whoever leans on it, uses little air |

**Weapons:** Harpoon (hook one of the Drowned and throw it, or hook a bell and slingshot yourself), Conch, Urchin Gun,
Depth Charges, Shoal Rockets, Eel Lance. Harpoon, Conch and Shoal Rockets are yours from the start. **Bolt-ons**, two at a time: Razor Fins, Twin Jets, Scale Plates, Second Lung,
Siren Bell, Ink Jets. Pearls found on the road pay for all of it.

**Tide surf:** let the wall of water get close and ride its front edge for speed and points. Too close and it takes you.

Steer with one hand; everything else sits under the other one. The screen shows the keys for the hand that is free.

| Action | Steering with W A S D | Steering with the arrows | Mouse | Gamepad |
|---|---|---|---|---|
| Fire | J | F | Left click | X |
| Kick | K | Q | | B |
| Harpoon | L | E | Right click | LB |
| Rockets and other heavy weapons | I | R | | Y |
| Let it shine | U | G | | D-pad up |
| Ink Jets | O | C | | D-pad down |
| Next weapon | H | Tab | Wheel | D-pad right |
| Boost | Shift | Shift | | RB |
| Drift; flip in the air | Space | Space | | A |
| Look back, camera, mute, pause | X, V, M, Esc | X, V, M, Esc | | View: camera, Menu: pause |

Throttle and brake are W and S, up and down, or RT and LT. With several heavy weapons on board, the game picks the one that suits the moment.

Keys can be changed in the settings, next to sound, picture quality, camera height, camera shake, speed blur and difficulty.

| | |
|---|---|
| ![The Coral Shelf](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/1-coral-shelf.jpg) | ![Standing Waves](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/2-standing-waves.jpg) |
| ![Black Smokers](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/3-black-smokers.jpg) | ![The Midnight Zone](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/4-midnight-zone.jpg) |

![Four of the machines](https://github.com/Yusufkuscu/rustwind-last-tide/blob/c428612777378de9e1f37f26cfc75225f6644949/media/machines.jpg)

## How it was made

RUSTWIND was built with Claude Opus 5.6 and the [Blyth AI](https://blyth.ai) MCP. Claude wrote the code and the Blender scripts; Blyth AI made the sound effects and the narrator and supplied the music.

| Part | Made with |
|---|---|
| Code, shaders, design, text | **Claude Opus 5.6** in Claude Code, directed by the project owner. JavaScript, [three.js](https://threejs.org) r187, Vite 8 |
| 3D models | **Blender 5.3**, from Python scripts written by Claude Opus 5.6. 77 models, about 878,000 triangles. No downloaded models and no AI 3D generator |
| Textures, sky, water, weather, particles | Computed in shaders and code at run time |
| 10 sound effects | **Blyth AI MCP**, model `elevenlabs-sound-effects-v3` |
| 5 narrator lines | **Blyth AI MCP**, model `elevenlabs-tts-eleven-v3` |
| 3 music tracks | From **Blyth AI**'s music library, picked by the project owner |
| Engine, wind, water, weapon and menu sounds | Synthesised live with the Web Audio API |
| Trailer | Recorded from the game frame by frame, cut to the music with ffmpeg |

The effects and narrator lines, first drafts included, used 338 Blyth credits. The file-by-file list is in [CREDITS.md](CREDITS.md), the visual rules in [ART.md](ART.md).

### Rebuild the models

```bash
npm run models
```

This runs Blender without a window and writes every `.glb` file plus `blender/rustwind.blend`, which you can open and look around in.
The path in `package.json` is for macOS; on other systems run `blender -b --factory-startup -P blender/build_assets.py`.
Add `-- hermit walker` to rebuild only those models.

### Where things are

| | |
|---|---|
| `src/game.js`, `src/combat.js` | Riding, enemies, leviathans, weapons |
| `src/world.js`, `src/seabed.js`, `src/route.js` | Terrain, the tide, sea life, the shape of the road |
| `src/maps.js`, `src/garage.js` | The four roads; machines, weapons, bolt-ons and their numbers |
| `src/fx/post.js`, `src/fx.js`, `src/weather.js` | Picture effects, particles, weather |
| `src/lod.js`, `src/perf.js` | Level of detail and culling, warm-up, the safety net for slow machines |
| `src/audio.js` | Mixer and synthesised sound |
| `blender/` | `bikes.py`, `drowned.py`, `seabed.py`, `reused.py`; shared tools in `kit.py` |

For testing, open `/?auto` and the game rides by itself.

## License

Code, Blender scripts and 3D models: [MIT](LICENSE). The audio and the Blyth AI name and logo are **not** covered by it: see [CREDITS.md](CREDITS.md).
