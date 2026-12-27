// What the Quake II page tells the Emupedia shell (wasm/shell, see createCanvasShell in its web/canvas-shell.js) about the game: the Music and Sound FX sliders of the settings panel,
// the About text, what Forget data deletes, and the keys to ask the browser for in fullscreen.

import { controlRows, brightnessLight } from './control-rows.js';

const SHELL_ID = 'quake2';

// the engine keeps its saved games, config.cfg and demos in an IndexedDB database named after the folder it mounts (src/backends/wasm/initfs.c: IDBFS at /qwasm2)
export const SAVES_DB = '/qwasm2';

const ABOUT = `<section class="about-block" data-about="game">
  <img class="about-logo" src="quake2-icon.png" width="88" height="88" alt="Quake II">
  <h3>Quake II</h3>
  <p>A first-person shooter made by id Software and published by Activision in 1997. You are a marine sent against the Strogg, who have invaded Earth, and you land on their planet alone.</p>
  <p>This page runs Quake II compiled to WebAssembly as Qwasm2, by Gregory Maynard-Hoare. The game files are downloaded once and kept in this browser, and so are your saved games and settings.</p>
  <p>The engine is free software (GNU General Public License); Quake II, its name and its files are id Software's.</p>
</section>`;

const ABOUT_LABEL = 'About Quake II';
const GAMEPAD_HELP = "How a gamepad steers the game, as the game's own Joystick screen has it: how fast the sticks look, how far they have to move, and how they answer.";
const GAME_HELP = 'The saved games and settings: export them to a ZIP file, bring them back in another browser, or forget them.';
const SAVED_HELP = 'The games saved in this browser, exporting and importing them together with the keys and settings, and deleting everything the browser keeps: the saved games, the keys and the settings. The game files you downloaded stay.';
const MUSIC_HELP = 'How loud the music is (the game\'s ogg_volume). The game\'s own Sound menu has the same slider.';
const SOUND_HELP = 'How loud the sound effects are (the game\'s s_volume). The game\'s own Sound menu has the same slider.';
const ASK_LEAVE = 'On (the default): while the game runs, closing or reloading the page (Ctrl+W, F5, the cross of the tab) makes the browser ask first, so one wrong key does not lose the game you are in; and where the browser lets a page stop it (in fullscreen), Ctrl+W, Ctrl+T and Ctrl+N reach the game. Off: the page closes at once.';
const FORGET = 'Forget everything this browser keeps for Quake II?\n\nIt deletes your saved games and settings, and what this page remembers (its volume, its choices). The downloaded game files stay.\n\nThis cannot be undone.';

// a database is gone when the browser says so, and so is one the running game still has open: that one goes as soon as the page does
const deleteDatabase = (indexedDB, name) => new Promise((resolve) => {
	try {
		const request = indexedDB.deleteDatabase(name);
		request.onsuccess = request.onerror = request.onblocked = () => resolve();
	} catch {
		resolve();
	}
});

/** Deletes what the browser keeps for the game: the saved games and settings of the engine, and what the shell remembers. The downloaded game files stay. None of it throws. */
export async function forgetEverything({ storage = undefined, indexedDB = globalThis.indexedDB } = {}) {
	try {
		const store = storage === undefined ? globalThis.localStorage : storage;
		const ours = [];
		for (let i = 0; store && i < store.length; i++) {
			const key = store.key(i);
			if (key?.startsWith(`${SHELL_ID}.`)) ours.push(key);
		}
		for (const key of ours) store.removeItem(key);
	} catch {
		// storage the browser blocks has nothing to forget
	}
	if (indexedDB) await Promise.all([SAVES_DB, `${SHELL_ID}-wasm`].map((name) => deleteDatabase(indexedDB, name)));
}

// ---- How to play: what the page says about the game besides its key bindings (the shell lists those by group, and draws what is below on top of them, as Raptor's page does for its ship)

// the arrow keys of a keyboard
const isArrow = (key) => /^(UP|DOWN|LEFT|RIGHT)ARROW$/.test(key);

/**
 * The movement as the clusters of a keyboard, from the keys that are bound now (kit: the shell's, see howToGameKeysHtml in shell/web/bar.js). WASD: the first key of each of Walk forward,
 * Backpedal, Step left and Step right that is not an arrow (a letter before the comma and the period that the game's own keys give the two steps); the arrows: those of the same four, or, for
 * the game's own keys, where the arrows walk and turn, those of Walk forward, Backpedal, Turn left and Turn right. A place with no such key is blank, and a cluster with none at all has no
 * row. Below them the keys that turn, side by side, when they are not arrows. The keys that are not drawn stay in the lists of the shell, below.
 */
export function howToKeyboard(kit) {
	const pick = (action, arrows) => {
		const keys = kit.keysOf(action).filter((k) => isArrow(k) === arrows);
		const key = arrows ? keys[0] : keys.find((k) => /^[a-z]$/.test(k)) ?? keys[0];
		return key ? [action, key] : null;
	};
	const places = (arrows, left, right) => ({ up: pick('+forward', arrows), down: pick('+back', arrows), left: pick(left, arrows), right: pick(right, arrows) });
	const row = (arrows) => {
		let at = places(arrows, '+moveleft', '+moveright'), turns = false;
		if (arrows && !at.left && !at.right) {
			const turning = places(true, '+left', '+right');
			if (turning.left || turning.right) { at = turning; turns = true; }
		}
		if (!Object.values(at).some(Boolean)) return '';
		return kit.row(kit.cluster(at), turns ? 'Walk forward and back, and turn' : at.left || at.right ? 'Walk forward and back, and step left and right' : 'Walk forward and back');
	};
	const turn = [pick('+left', false), pick('+right', false)];
	return row(false) + row(true) + (turn.some(Boolean) ? kit.row(kit.caps(turn), 'Turn left and right') : '');
}

// under the picture of the mouse
const MOUSE_NOTE = 'Move the mouse to look around. A click on the game captures the mouse, and Esc lets go of it.';

// Esc and the console key are the engine's, not actions of its list
const howToMore = (kit) => `<section class="how-sec"><h3>The game</h3><ul class="how-keys">${kit.row(kit.capCode('Escape', 'Esc'), "The game's menu: its options, saved games and quitting")}${kit.row(kit.capCode('Backquote', '`'), "The game's console, where its commands are typed")}</ul></section>`;

// the Frame rate of the Video section (the slowest first and the display rate last, as in Raptor's list; the shell says the rate of the screen in the name of the display rate)
const FRAME_RATES = [
	...[30, 45, 60, 90, 120].map((fps) => ({ value: String(fps), label: `${fps} fps`, help: `The game draws at most ${fps} pictures a second: easier on the processor and the graphics card than the display rate, and less smooth.` })),
	{ value: '0', label: 'Display rate', display: true, help: 'The game draws a picture each time your screen shows one: as many a second as your screen can show, which is the smoothest. The default.' }
];

/** A volume of the engine (0 to 1) as the game bar shows it, 0 to 100: null while the engine is not up or has no such cvar. */
const percentOf = (value) => (Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value * 100))) : null);
const fraction = (percent) => String(Math.round(percent) / 100);

// what draws the picture (the Renderer row of Video): both put their picture on the page's canvas through WebGL 2, so a running game is switched with a restart of its renderer
export const RENDERERS = {
	dflt: 'gles3',
	choices: [
		{ value: 'gles3', label: 'WebGL 2', help: 'The graphics card draws the picture. The default.' },
		{ value: 'soft', label: 'Software', help: 'The processor draws the picture, as the game did on a computer with no 3D card: blockier, and slower at large sizes.' }
	]
};
export const rendererOf = (value) => (RENDERERS.choices.some((c) => c.value === value) ? value : RENDERERS.dflt);

/** The options createCanvasShell takes for the Quake II page. engine: { command(text), cvar(name), text(name) } types a console command into the running engine (nothing until it is up) and answers the
 * value of a cvar there now (NaN, or an empty text, before it is up). webgl2: false in a browser that has none, which has the software renderer only. halt(): called before Forget deletes anything, so
 * that the running game cannot write its settings back as the page closes. */
export function quake2Shell({ canvas, engine, webgl2 = true, keys, data, halt, storage, indexedDB }) {
	const saved = () => data?.slots() ?? [];
	const access = { cvar: (name) => { const value = engine.cvar(name); return Number.isFinite(value) ? value : null; }, command: (text) => engine.command(text), save: () => engine.save?.() };
	const rows = controlRows(access);
	const drawnBy = () => engine.text?.('vid_renderer') ?? '';
	return {
		id: SHELL_ID,
		canvas,
		stage: { label: 'Quake II', about: ABOUT },
		bar: {
			about: { label: ABOUT_LABEL, help: 'The game: what it is, who made it, and what this page runs.' },
			texts: { askLeave: ASK_LEAVE },
			menu: {
				// the rows that have an icon of the shell's table (shell/web/bar.js, ICON) by the game's choice: its About row has the ring and the II of its logo, and the Game row takes it too
				// (and the game's own rows, with the icons that the other games give to rows of the same kind: Music and Sound FX as in Half-Life, Raptor and Tyrian; a sensitivity or a speed is a gauge,
				// a dead zone the contrast, an inversion the arrows up and down, the filter the effects)
				icons: {
					[ABOUT_LABEL]: 'quake',
					Music: 'note', 'Sound FX': 'sparkles',
					'Mouse sensitivity': 'gauge', 'Reverse mouse': 'vmove', 'Free look': 'eye', 'Mouse filter': 'effects',
					'Always run': 'ffwd', 'View size': 'expand', 'Color intensity': 'brush', Overbrights: 'layers',
					'Yaw speed': 'gauge', 'Pitch speed': 'gauge', 'Invert pitch': 'vmove', 'Forward sensitivity': 'gauge', 'Side sensitivity': 'gauge', 'Dead zone': 'contrast', Response: 'bolt', Rumble: 'hand'
				},
				howTo: { keyboard: howToKeyboard, mouseNote: MOUSE_NOTE, more: howToMore },
				// Video: after the shell's rows, the size of the 3D view (every renderer has it) and the two sliders of the game's Video screen that it has no row for, with the WebGL 2 renderer (the other has
				// neither cvar)
				video: (d, ui) => { rows.view(d); return !webgl2 || drawnBy() === 'soft' ? d : rows.video(d, ui); },
				// Mouse controls, Keyboard controls and Gamepad controls start with the game's own settings of these (control-rows.js), on the cvars that the game's own screens write
				mouse: { rows: rows.mouse },
				keyboard: { rows: rows.keyboard },
				gamepad: { help: GAMEPAD_HELP, rows: rows.gamepad },
				// the Game section: Saved Data, which says how many games the engine has saved and opens them, with Export data, Import data and Forget data
				...(data ? {
					game: {
						value: () => '',
						help: GAME_HELP,
						rows: (d, ui) => {
							const count = saved().length;
							d.push(ui.goRow('Saved Data', 'saved', count ? `${count} saved ${count === 1 ? 'game' : 'games'}` : 'no saved games', SAVED_HELP));
							return d;
						}
					},
					views: {
						// the games the engine has saved, each with the size of its files, then the buttons that export, import and forget the data
						saved: (d, ui) => {
							d.push({ kind: 'grp', label: 'Game saves' });
							const list = saved();
							if (!list.length) d.push({ kind: 'note', info: true, label: 'No saved games yet: Quick save and the game\'s own Save game screen make them.' });
							for (const { slot, label, size } of list) d.push({ kind: 'info', label, value: `${Math.max(1, Math.round(size / 1024))} KB`, help: `${slot}: a game the engine saved, ${size} bytes in all.` });
							return ui.dataRows(d);
						}
					}
				} : {})
			},
			...(data ? { data } : {})
		},
		volumes: [
			{ id: 'music', label: 'Music', help: MUSIC_HELP, dflt: 70, get: () => percentOf(engine.cvar('ogg_volume')), set: (percent) => { engine.command(`ogg_volume ${fraction(percent)}`); engine.save?.(); } },
			{ id: 'sfx', label: 'Sound FX', help: SOUND_HELP, dflt: 70, get: () => percentOf(engine.cvar('s_volume')), set: (percent) => { engine.command(`s_volume ${fraction(percent)}`); engine.save?.(); } }
		],
		// the game's own Sound menu has sliders for the same two cvars: the game bar's look again every this many ms, while the game runs
		volumesWatch: 250,
		// the size the player chose for the picture (Scale of the game bar, and the shape of its Aspect ratio): the engine draws at device resolution, so the labels say the resolution it gives,
		// "0.5x (960×540)". It takes a size in a restart of its renderer (host.js, setSize), and has no use for less than 320x240: the shell asks for the smallest size of the window's shape instead
		picture: {
			density: () => globalThis.devicePixelRatio || 1,
			min: { width: 320, height: 240 },
			size: (width, height) => engine.setSize(width, height),
			// the engine draws a picture each time the browser asks for one, up to vid_maxfps of them a second: the display rate is no cap (the engine takes at most 999), and the rest are caps
			frameRate: {
				choices: FRAME_RATES, dflt: '0',
				set: (value) => { engine.command(`vid_maxfps ${value === '0' ? 999 : value}`); engine.save?.(); }
			},
			// what draws the picture: the player's choice, which the engine takes in the middle of a game with a restart of its renderer (host.js starts the engine with it, and follows the game's own
			// Video screen). A browser with no WebGL 2 has the software renderer, and the row only says so
			renderer: webgl2 ? {
				...RENDERERS,
				set: (value) => {
					if (drawnBy() === value) return;
					engine.command(`vid_renderer ${value}`);
					engine.command('vid_restart');
					engine.save?.();
				}
			} : 'Software',
			// Brightness is the game's own (vid_gamma, the brightness of its Video screen), from 0 to 100 on the way from the lowest to the highest, and the game bar looks again while the game runs:
			// the game's own screen moves it too. The game has no gamma of its own, so there is the one slider
			light: { brightness: brightnessLight(access), watch: 250 }
		},
		// the Aspect ratio of the game bar (the shell's aspect.js): the picture at a shape in the middle of the window, which the engine is asked to draw at (Hor+ in its field of view does the rest)
		aspect: true,
		// the engine locks the pointer itself (SDL does, when the game wants the mouse for looking): the shell keeps the Capture mouse button of the game bar and, in Controls, Capture mouse on click and Raw input
		capture: true,
		forget: {
			confirm: FORGET,
			clear: async () => {
				halt?.();
				await forgetEverything({ storage, indexedDB });
			}
		},
		// Escape reaches the game's menu, and Ctrl with W, T and N (duck, forward and the browser's own close tab, new tab, new window) the game
		fullscreenKeys: ['Escape', 'KeyW', 'KeyT', 'KeyN'],
		sdl: true,
		// the game bar's Redefine keys, on the engine's own bindings (engine-keys.js)
		...(keys ? { keys } : {})
	};
}
