# Quake II in the browser, inside the Emupedia shell

Yamagi Quake II 8.60, compiled to WebAssembly with Emscripten as Qwasm2 (Gregory Maynard-Hoare, see the README of the repository), with the game bar of the Emupedia shell (EmuShell) around
its canvas: the settings panel with the master volume and mute, Music and Sound FX, Fullscreen, Capture mouse, the FPS counter and Forget data. The branch is `wasm-port`; GitHub Pages serves its `docs/`.

## Layout

| Path | What it is |
|---|---|
| `src/`, `Makefile` | The engine, as Qwasm2 has it. The Makefile's `shell` target links it as a module for this page (`quake2.js`, `quake2.wasm`) beside the three modules it loads when it starts, without the OpenGL 1.x renderer (which needs GL4ES). `src/backends/wasm/shell.c` is what the page asks of the engine: a console line (`Wasm_Command`), a cvar (`Wasm_CvarValue`, `Wasm_CvarString`) and the key bindings (`Wasm_KeyBindings`). |
| `wasm/build.mjs`, `wasm/emsdk.mjs` | Builds the engine with the Emscripten SDK and GNU make. |
| `wasm/web/` | The page: `index.html`, `host.js` (loads the game files, starts the engine, puts the shell around it), `data.js` (the game files and their download), `shell-config.js` (what the page tells the shell). |
| `wasm/shell` | The Emupedia shell, a git submodule. |
| `wasm/pack-web.mjs` | Writes `docs/`: the page, the engine and its modules in `docs/quake2/`, and the files of the shell that `canvas-shell.js` imports in `docs/shell/`. `wasm/docs/published-files.md` says where every file came from. |
| `wasm/serve.mjs` | A local server for `docs/` and the game files, at the paths they have on emupedia.net. |
| `wasm/test/` | Tests of the page's own code, which need no browser and no game files. |
| `wasm/tools/page-check.mjs` | Opens the packed site in a Chrome of its own (no window on the screen, no sound, no mouse) with the real game files. |
| `wasm/shell.html`, `wasm/baseq2/` | Qwasm2's own page and the two settings files (`config.cfg`, `wasm.cfg`) that the engine carries in itself. |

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

Has: the stage, Fullscreen, Capture mouse (and Capture mouse on click and Raw input in Controls), master volume and mute with Music (`ogg_volume`) and Sound FX (`s_volume`) that follow the game's own Sound menu,
User Interface, About, Ask before closing, Forget data (the saved games and settings, and what the shell remembered; the downloaded files stay). Starts on the WebGL 2 renderer, or the software one where there is no WebGL 2;
`?+set&vid_renderer&soft` and the like are given to the engine as the desktop game takes its command line.

Not yet: Scale and Aspect ratio (the engine draws at its `r_mode`, 1366x768, and the browser stretches it), Redefine keys, How to play, Saved Data (listing and exporting the saved games), Gamepad and Touch controls.

## Publishing

1. Push `wasm-port`.
2. On GitHub: Settings, Pages, Deploy from a branch, `wasm-port`, folder `/docs`.

To move to another version of the shell: `git -C wasm/shell checkout <commit>`, `node wasm/pack-web.mjs`, and commit `wasm/shell` and `docs/`.
