# Quake II in the browser, inside the Emupedia shell

Yamagi Quake II 8.60, compiled to WebAssembly with Emscripten as Qwasm2 (Gregory Maynard-Hoare, see the README of the repository), with the game bar of the Emupedia shell (EmuShell) around
its canvas: the settings panel with the master volume and mute, Music and Sound FX, Fullscreen, Capture mouse, the FPS counter and Forget data. The branch is `wasm-port`; GitHub Pages serves its `docs/`.

## Layout

| Path | What it is |
|---|---|
| `src/`, `Makefile` | The engine, as Qwasm2 has it. The Makefile's `shell` target links it as a module for this page (`quake2.js`, `quake2.wasm`) beside the three modules it loads when it starts, without the OpenGL 1.x renderer (which needs GL4ES). `src/backends/wasm/shell.c` is what the page asks of the engine: a console line (`Wasm_Command`), a cvar (`Wasm_CvarValue`, `Wasm_CvarString`) the key bindings (`Wasm_KeyBindings`), and the engine writing `config.cfg` and the browser keeping it (`Wasm_SaveConfiguration`: the engine does so only as it shuts down, which a closed tab does not reach). A line typed in is run at once. |
| `wasm/build.mjs`, `wasm/emsdk.mjs` | Builds the engine with the Emscripten SDK and GNU make. |
| `wasm/web/` | The page: `index.html`, `host.js` (loads the game files, starts the engine, puts the shell around it), `data.js` (the game files and their download), `shell-config.js` (what the page tells the shell, and How to play), `draw-size.js` (the size the engine draws at: when it is asked for), `engine-keys.js` and `key-names.js` (Redefine keys, on the engine's own bindings). |
| `wasm/shell` | The Emupedia shell, a git submodule. |
| `wasm/pack-web.mjs` | Writes `docs/`: the page, the engine and its modules in `docs/quake2/`, and the files of the shell that `canvas-shell.js` imports in `docs/shell/`. `wasm/docs/published-files.md` says where every file came from. |
| `wasm/serve.mjs` | A local server for `docs/` and the game files, at the paths they have on emupedia.net. |
| `wasm/test/` | Tests of the page's own code, which need no browser and no game files. |
| `wasm/tools/page-check.mjs` | Opens the packed site in a Chrome of its own (no window on the screen, no sound, no mouse) with the real game files. |
| `wasm/shell.html`, `wasm/baseq2/` | Qwasm2's own page and the settings files that the engine carries in itself: `config.cfg`, `wasm.cfg` (the first start) and `keys.cfg` (the keys of this port, which `wasm.cfg` runs, and Redefine keys runs after `default.cfg` for the game's defaults). |

## Build

The Emscripten SDK (`EMSDK`: the folder `emsdk` installed into) and GNU make (`MAKE`, where it is not on the PATH: on Windows MSYS2's `usr/bin/make.exe`):

```sh
git submodule update --init
EMSDK=<emsdk folder> [MAKE=<make>] node wasm/build.mjs     # release/quake2.js and the modules beside it
node wasm/pack-web.mjs                                       # docs/
node --test "wasm/test/*.test.mjs"
CHROME=<chrome> node wasm/tools/page-check.mjs --data=<folder>   # about 3.5 minutes (two parts at once); every line has the time of day, the seconds since its part began and how long the step took, and each part ends with its slowest steps and how much of it was fixed sleeps
```

The site was built with emsdk 6.0.12. The upstream build (`emmake make GL4ES_PATH=...`, the standalone `index.html` of `wasm/shell.html`) still works as the README of the repository says.

## Game data

None belongs here. The page loads `DATA_BASE` of `web/data.js`, which needs `pak0.pak` to `pak3.pak` (pak0 and pak1 are the game's one pak0.pak in two parts, then the 3.20 update). The sizes in `web/data.js`
must equal the files: change both together, or the page rejects the download. The page downloads them once and keeps them in the browser's Cache Storage;
the engine's own saved games, `config.cfg` and demos are kept by the engine in an IndexedDB database named `/qwasm2` (IDBFS, `src/backends/wasm/initfs.c`).

## What the game bar has, and what it has not yet

**Video.** Scale (1x, 0.5x, 0.33x, 0.25x, each label with the resolution it gives for the window as it is now) and Aspect ratio (Stretch to fill, 4:3, 16:10, 16:9, 21:9, with Widescreen filler). The engine draws at device resolution, at the size of the
window, and takes a size in a restart of its renderer (`r_mode -1` with `r_customwidth` and `r_customheight`, then `vid_restart`: a moment of black, the level's pictures loaded again), so `web/draw-size.js` starts it at the size of the window
(Full needs no restart), asks for a size only when it has stayed the same for 300 ms and is not the one the engine has, follows the window (and the device pixel ratio) until the shell asks, and the shell asks from then on. The menu, console and
status bar scales are -1 (the engine's own choice, in `wasm/baseq2/wasm.cfg`): a fixed 1 left them tiny at a large screen's resolution.

**Sound.** Master volume and mute, Music (`ogg_volume`) and Sound FX (`s_volume`), which follow the game's own Sound menu and are kept in its `config.cfg`.

**Controls.** Redefine keyboard keys and Redefine mouse buttons on the engine's own bindings (`web/engine-keys.js`: the actions are those of the game's own Keys screen and of its `default.cfg`, written as the engine writes them, `use Blaster`),
read with `Wasm_KeyBindings` and written with `bind` and `unbind`, each followed by the engine writing `config.cfg` and the browser keeping it, so they are there after a reload. The game's defaults are `default.cfg` and then `keys.cfg`.
Capture mouse (and Capture mouse on click and Raw input). The keys of the game's own menus (F2 to F5, F10) and the screenshot key are not in the list: they work, and cannot be changed here.
**How to play** is drawn from those bindings: the mouse, WASD and the arrows as clusters, then the keys by group, Esc and the console key.

**The rest.** Fullscreen, User Interface, About, Ask before closing, Forget data (the saved games and settings, and what the shell remembered; the downloaded files stay). The engine starts on the WebGL 2 renderer, or the software one where there is no
WebGL 2; `?+set&vid_renderer&soft` and the like are given to it as the desktop game takes its command line.

**Not yet:** Frame rate, Brightness and Gamma, Mouse controls (sensitivity, invert) and Saved Data (listing, exporting and importing the saved games), Gamepad and Touch controls, and a screenshot (the engine writes it into the browser's storage and does not hand it to the page, as it does a recorded demo).

## Publishing

1. Push `wasm-port`.
2. On GitHub: Settings, Pages, Deploy from a branch, `wasm-port`, folder `/docs`.

To move to another version of the shell: `git -C wasm/shell checkout <commit>`, `node wasm/pack-web.mjs`, and commit `wasm/shell` and `docs/`.
