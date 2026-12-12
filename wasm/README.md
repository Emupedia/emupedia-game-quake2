# Quake II in the browser, inside the Emupedia shell

> [!IMPORTANT]
> ## 🤖 Slopcoded with AI, from start to finish
>
> **This whole port was made with AI, from the first line to the last.** The build script, the changes to the engine's sources that the page needs (the console, cvar and key hooks it calls, the game's
> menus following the mouse, the restarts of the renderer, the sound start and the title, all for the browser build only), the web page and its game bar settings, the saved games' export and import,
> the tools and tests, and every word of this documentation were written by an AI (Claude, through Claude Code), with a human giving the directions and trying out the results. It was **slopcoded**:
> it was not written by hand and has not had a human code review. It works in the checks it was given (they are described below), but read it with that in mind, and do not take it for the work of
> the people who made the game, Yamagi Quake II or Qwasm2.

Yamagi Quake II 8.60, compiled to WebAssembly with Emscripten as Qwasm2 (Gregory Maynard-Hoare, see the README of the repository), with the game bar of the Emupedia shell (EmuShell) around
its canvas: the settings panel with the master volume and mute, Music and Sound FX, Fullscreen, Capture mouse, the FPS counter and Forget data. The branch is `wasm-port`; GitHub Pages serves its `docs/`.

## Layout

| Path | What it is |
|---|---|
| `src/`, `Makefile` | The engine, as Qwasm2 has it. The Makefile's `shell` target links it as a module for this page (`quake2.js`, `quake2.wasm`) beside the three modules it loads when it starts, without the OpenGL 1.x renderer (which needs GL4ES). `src/backends/wasm/shell.c` is what the page asks of the engine: a console line (`Wasm_Command`), a cvar (`Wasm_CvarValue`, `Wasm_CvarString`) the key bindings (`Wasm_KeyBindings`), and the engine writing `config.cfg` and the browser keeping it (`Wasm_SaveConfiguration`: the engine does so only as it shuts down, which a closed tab does not reach). A line typed in is run at once. |
| `wasm/build.mjs`, `wasm/emsdk.mjs` | Builds the engine with the Emscripten SDK and GNU make. |
| `wasm/web/` | The page: `index.html`, `host.js` (loads the game files, starts the engine, puts the shell around it), `data.js` (the game files and their download), `shell-config.js` (what the page tells the shell, and How to play), `draw-size.js` (the size the engine draws at: when it is asked for), `engine-keys.js` and `key-names.js` (Redefine keys, on the engine's own bindings), `control-rows.js` (the game's own settings in Controls), `saved-data.js` (Saved Data, Export and Import). |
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
CHROME=<chrome> node wasm/tools/page-check.mjs --url=https://emupedia.net/emupedia-game-quake2/   # the same check on the published site (about 90 s; the first visit downloads the game files)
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

**The game's own menus follow the mouse** (the engine's changes are all under `#ifdef __EMSCRIPTEN__`, in `src/client/menu/` and `src/client/input/sdl2.c`; the desktop game is as it was). Over a menu the browser shows its pointer, the item under it is the one the menu has chosen, a click on it does what Enter does, a click on a slider sets it where the track was clicked (and dragging moves it), a click on a list of choices goes to the next one and, after the last, to the first, the right button goes back (Esc), and the wheel goes up and down. The engine lets the mouse go while a menu is open; where the page holds it all the same (Capture mouse, or a click on the game with Capture mouse on click), the browser shows no pointer and only movements arrive, so the menu draws an arrow of its own (`M_DrawMouseCursor`) and moves it by them, from where the pointer was. Over the game there is no pointer, as before. `Wasm_MenuState` says where the items are and which one is chosen, for the page check, which sends mouse events to the page (no system input).

**Starting.** The engine module is up before the engine has read its saved settings and started its sound, video and menus (it waits for the browser's storage first), and a console line typed before that is lost (`Cbuf_AddText: overflow`, which every start printed twice). `Wasm_Ready` (`src/backends/wasm/shell.c`, set in `Qcommon_Mainloop` of `src/common/frame.c`) says when it has started, and `web/host.js` waits for it before it reads the cvars and asks for the saved Scale, Aspect ratio and Frame rate. An engine that stops itself (an assertion, a trap) calls the module's `onAbort`, and the page says "Quake II stopped" and what the engine said, where it used to leave a stage with nothing on it. One such stop was a `config.cfg` with an `s_khz` that is none of 11, 22, 44 and 48 (the browser keeps the engine's files in one database, `/qwasm2`, and another version of the game can leave its own): the sound's frequency was left at 0, which stopped the engine in the mixer's filter (`Assertion failed: target_frequency > 0`). Under `#ifdef __EMSCRIPTEN__` `SDL_BackendInit` (`src/client/sound/sdl.c`) takes 44 and writes it back to the cvar. An exception of the engine's own code while it starts (no renderer could start) stops its main loop without an abort, and `web/host.js` reports it at once ("Quake II did not start" and what it threw) instead of waiting on an empty stage. The page check starts the game with `s_khz 0`, with an engine that says it aborted, and with one that throws.

**Color light: no** (`gl3_colorlight 0`, in the game's own Video menu) uses another fragment shader, `fragmentSrc3DlmNoColor`, which had `outColor.a = 1;`. OpenGL ES 3.00 does not turn an int into a float, and the browser's compiler (ANGLE) refuses the shader ("cannot convert from 'const int' to 'mediump float'"): the picture went black, and with the setting kept in `config.cfg` no later start of the game found a renderer (the fall back to the software one fails on a canvas that already has a WebGL context). It is `1.0` now (`src/client/refresh/gl3/gl3_shaders.c`, for the desktop build too: it is valid there as well). The page check sets it and starts the game with it kept.

**The title of the page** is the game's name, `Quake II` (`web/index.html`). The engine put the name of its renderer in the window's title ("Yamagi Quake II 8.60 - OpenGL ES 3.0") each time a renderer started, which in a browser is the page's title; under `#ifdef __EMSCRIPTEN__` the renderers (`gl3_sdl.c`, `gl1_sdl.c`, `sw_main.c`) leave the title alone, and the window is created with the page's own (`glimp_sdl2.c`).

**A menu left open while the picture changes size** (the Scale, the Aspect ratio, the window) is laid out again. Every menu works out where its items go when it is entered, from the size of the screen then, so one left open across a restart of the renderer stayed laid out for the old size, cut off at one edge. `M_RelayoutMenus` (`src/client/menu/menu.c`, under `#ifdef __EMSCRIPTEN__`) enters every open menu again, the one on top and those under it, by the function that entered it, with the highlighted item kept, the first time a menu is drawn at a size other than the one it was laid out for.

**A level change and a restart of the renderer in one frame** ended the game with `CM_InlineModel: bad number` (the console said `Map: <the level it was leaving>`, `pics`, `models`). The page restarts the engine's renderer whenever the window, the Scale or the Aspect ratio change, and the engine does that in the frame after: it reads its packets, runs its command buffer (where a level change typed in by a key or a menu, or asked for by the game at the end of a level, is run: the server then has the next level, and the collision data, which the server and the client share, is the next level's), and then restarts the renderer and prepares the client's pictures from the level it has been told of, the one it is leaving. An inline model (`*N`, a door or a lift) of that level that the next one has too few to give is the error, so it happens when the level that is left has more of them than the next (waste2 to base1, not base1 to waste2). `CL_PrepRefresh` (under `#ifdef __EMSCRIPTEN__`) leaves it to the packets of the next frame, which tell the client of the new level and prepare it, when the collision data (`CM_MapIs`) is not the client's level. `wasm/tools/page-check.mjs` does it on purpose: a key bound to `gamemap` and `vid_restart` in one task.

**The rest.** Fullscreen, User Interface, About, Ask before closing, Forget data (the saved games and settings, and what the shell remembered; the downloaded files stay). The engine starts on the WebGL 2 renderer, or the software one where there is no
WebGL 2; `?+set&vid_renderer&soft` and the like are given to it as the desktop game takes its command line.

**Video: Frame rate.** The engine draws a picture each time the browser asks for one, up to `vid_maxfps` of them a second: 30, 45, 60, 90 or 120 fps are caps, and Display rate (`vid_maxfps 999`) is none, with the rate of the screen in its name. The browser calls the engine at the rate of the display, and the engine's cap dropped each call that came before the cap's interval was up, which gave the display's rate divided by a whole number (120 on a display of 144 gave 72, 60 gave 48): `Qcommon_Frame` (`src/common/frame.c`, under `#ifdef __EMSCRIPTEN__`) keeps the time that a drawn picture took beyond the interval, never more than one interval's, and counts it in the next, so a cap is the rate on average. `Wasm_FrameCount` (the engine's count of the pictures it drew) is what the page check counts over three seconds at each cap.

**Video: Brightness, Color intensity and Overbrights.** Brightness of the game bar is the game's own, `vid_gamma` of its Video screen (0.1 to 2, as 0 to 100; this port starts it at 1.6, 79), and moves with it in both directions: the game bar looks again while the game runs (the shell's `light.watch`). The game has one brightness and no gamma of its own, so there is the one slider (the shell's `light` takes a `brightness` alone). Color intensity (`gl3_intensity`, 0.1 to 5, this port starts at 2) and Overbrights (`gl3_overbrightbits`, 0.1 to 5, 1.3) are rows after it, for the WebGL 2 renderer (the software one has neither cvar), on the cvars of the game's own sliders; `web/host.js` looks at them every 250 ms and tells the panel when the game's screen moved them (`web/control-rows.js` has the ranges).

**Fullscreen in the game's own Video screen.** The game is fullscreen when the page is (the shell's whole stage is the fullscreen element, not the engine's canvas; the engine's `vid_fullscreen` stays 0), so the item says `yes` or `no` as the page is, follows the page while the screen is open, and its Apply asks the page (`Module.setFullscreen`, which presses the bar's Fullscreen button) and not the engine (`src/client/menu/videomenu.c`, under `#ifdef __EMSCRIPTEN__`). It has the two choices, no and yes, and not the desktop game's native fullscreen and fullscreen window.

**Controls: the game's own settings** are at the top of Mouse controls (Mouse sensitivity, Reverse mouse, Free look, Mouse filter), Keyboard controls (Always run) and Gamepad controls (the speeds the right stick looks at, Invert pitch, forward and side sensitivity, dead zone and response of each stick, Rumble), on the cvars that the game's own Options and Joystick screens write (`web/control-rows.js`); a change types a console line and has the engine keep its config. The game's own Joystick screen has presets, its layouts and the buttons of a gamepad (`joy_layout`, the button screens); they are not here.

**Game: Saved Data.** The games the engine has saved (`/qwasm2/baseq2/save/quick` and `save0`, `save1`...: a folder of `server.ssv`, `game.ssv` and a `.sav` and `.sv2` for each level), each named by the comment at the start of its `server.ssv`, then Export data, Import data and Forget data (`web/saved-data.js`). Export data is a ZIP file of `baseq2/config.cfg` and `baseq2/save/<slot>/<file>`, the game's own folders, with the settings of the page. Import data asks about what is in the file, stops the running engine from writing, waits for the writes it had begun to the browser's storage (they would come after the import and put the old files back), writes the files, has the browser keep them, and the page restarts to read them. A slot is replaced as a whole.

**Not yet:** Touch controls (this engine has no touch layer of its own: the browser's touches reach it as a mouse), and a screenshot (the engine writes it into the browser's storage and does not hand it to the page, as it does a recorded demo).

## Publishing

1. Push `wasm-port`.
2. On GitHub: Settings, Pages, Deploy from a branch, `wasm-port`, folder `/docs`.

To move to another version of the shell: `git -C wasm/shell checkout <commit>`, `node wasm/pack-web.mjs`, and commit `wasm/shell` and `docs/`.
