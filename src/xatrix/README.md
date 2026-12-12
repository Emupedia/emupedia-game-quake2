# The Reckoning (game code)

The game code of the mission pack **Quake II Mission Pack: The Reckoning**, as the Yamagi Quake II project publishes it at https://github.com/yquake2/xatrix, release `XATRIX_2_16` (2025-09-06, the one before Yamagi Quake II 8.60, whose engine this repository is). It is licensed under the GNU General Public License, version 2 (`LICENSE`). The files here are the `src` folder of that release, unchanged; only the Makefile of this repository is new: it builds them as `release/game_xatrix.wasm`, a side module that the engine opens when the `game` cvar is `xatrix` (`Sys_GetGameAPI` in `src/backends/unix/system.c`).

The game's data is not here: the `xatrix/pak0.pak` of a retail copy (see `wasm/README.md`).
