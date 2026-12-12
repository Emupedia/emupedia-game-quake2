// The game bar's Redefine keys on the engine's own bindings: the provider that the shell's createCanvasShell takes as `keys` (wasm/shell/web/gamekeys.js says what a provider is).
// The engine keeps a key's binding itself, so the page reads them from there (Wasm_KeyBindings, src/backends/wasm/shell.c) and writes them with the console commands bind and unbind;
// every write is followed by the engine writing its config.cfg and the browser keeping it, so that it is there after a reload.

import { codeOf, engineKey, keyLabel, MOUSE_KEYS, refusal } from './key-names.js';

// what a key can do: the engine's own list of its Keys screen (menu.c, bindnames), in the groups of a person's thoughts, with the weapons, items, messages and shortcuts that its default.cfg binds (the commands are written as it writes them: "use Blaster")
export const ACTIONS = [
	{ id: '+forward', label: 'Walk forward', group: 'Movement', icon: 'up' },
	{ id: '+back', label: 'Backpedal', group: 'Movement', icon: 'down' },
	{ id: '+moveleft', label: 'Step left', group: 'Movement', icon: 'left' },
	{ id: '+moveright', label: 'Step right', group: 'Movement', icon: 'right' },
	{ id: '+moveup', label: 'Jump', group: 'Movement', help: 'Up, as well, when swimming.' },
	{ id: '+movedown', label: 'Crouch', group: 'Movement', help: 'Down, as well, when swimming.' },
	{ id: '+speed', label: 'Run', group: 'Movement', help: 'Held, it reverses what the game does at its start: Always run (the game\'s Options) is on, and this walks.' },
	{ id: '+strafe', label: 'Sidestep', group: 'Movement', help: 'Held, the keys that turn step to the side instead.' },
	{ id: '+left', label: 'Turn left', group: 'Looking' },
	{ id: '+right', label: 'Turn right', group: 'Looking' },
	{ id: '+lookup', label: 'Look up', group: 'Looking' },
	{ id: '+lookdown', label: 'Look down', group: 'Looking' },
	{ id: 'centerview', label: 'Center view', group: 'Looking', help: 'Looks straight ahead again.' },
	{ id: '+mlook', label: 'Mouse look (held)', group: 'Looking', help: 'Held, the mouse looks up and down. The game has Freelook (its Options) on, which does the same all the time.' },
	{ id: '+klook', label: 'Keyboard look (held)', group: 'Looking', help: 'Held, the keys that walk forward and back look up and down.' },
	{ id: '+attack', label: 'Attack', group: 'Combat' },
	{ id: 'weapnext', label: 'Next weapon', group: 'Combat' },
	{ id: 'weapprev', label: 'Previous weapon', group: 'Combat' },
	{ id: 'use Blaster', label: 'Blaster', group: 'Weapons' },
	{ id: 'use Shotgun', label: 'Shotgun', group: 'Weapons' },
	{ id: 'use Super Shotgun', label: 'Super Shotgun', group: 'Weapons' },
	{ id: 'use Machinegun', label: 'Machinegun', group: 'Weapons' },
	{ id: 'use Chaingun', label: 'Chaingun', group: 'Weapons' },
	{ id: 'use Grenade Launcher', label: 'Grenade Launcher', group: 'Weapons' },
	{ id: 'use Rocket Launcher', label: 'Rocket Launcher', group: 'Weapons' },
	{ id: 'use HyperBlaster', label: 'HyperBlaster', group: 'Weapons' },
	{ id: 'use Railgun', label: 'Railgun', group: 'Weapons' },
	{ id: 'use BFG10K', label: 'BFG10K', group: 'Weapons' },
	{ id: 'inven', label: 'Inventory', group: 'Inventory', help: 'Opens the list of what you carry; the keys that walk and turn choose in it.' },
	{ id: 'invuse', label: 'Use item', group: 'Inventory' },
	{ id: 'invdrop', label: 'Drop item', group: 'Inventory' },
	{ id: 'invprev', label: 'Previous item', group: 'Inventory' },
	{ id: 'invnext', label: 'Next item', group: 'Inventory' },
	{ id: 'use quad damage', label: 'Quad Damage', group: 'Items' },
	{ id: 'use invulnerability', label: 'Invulnerability', group: 'Items' },
	{ id: 'use power shield', label: 'Power Shield', group: 'Items' },
	{ id: 'use silencer', label: 'Silencer', group: 'Items' },
	{ id: 'use rebreather', label: 'Rebreather', group: 'Items' },
	{ id: 'use environment suit', label: 'Environment Suit', group: 'Items' },
	{ id: 'use grenades', label: 'Throw a grenade', group: 'Items' },
	{ id: 'messagemode', label: 'Chat', group: 'Messages', help: 'Types a message to the others in a game with more than one player.' },
	{ id: 'score', label: 'Scoreboard', group: 'Messages' },
	{ id: 'wave 0', label: 'Flip off', group: 'Messages', help: 'A gesture, in a game with more than one player.' },
	{ id: 'wave 1', label: 'Salute', group: 'Messages', help: 'A gesture, in a game with more than one player.' },
	{ id: 'wave 2', label: 'Taunt', group: 'Messages', help: 'A gesture, in a game with more than one player.' },
	{ id: 'wave 3', label: 'Wave', group: 'Messages', help: 'A gesture, in a game with more than one player.' },
	{ id: 'wave 4', label: 'Point', group: 'Messages', help: 'A gesture, in a game with more than one player.' },
	{ id: 'cmd help', label: 'Help computer', group: 'Other', help: "The mission's objectives and where you are." },
	{ id: 'echo Quick Saving...; wait; save quick', label: 'Quick save', group: 'Other' },
	{ id: 'echo Quick Loading...; wait; load quick', label: 'Quick load', group: 'Other' },
	{ id: 'pause', label: 'Pause', group: 'Other' },
	{ id: 'sizeup', label: 'Larger view', group: 'Other', help: "The game's own screen size: the 3D view fills more of the picture." },
	{ id: 'sizedown', label: 'Smaller view', group: 'Other', help: "The game's own screen size: the 3D view fills less of the picture." }
];

/** The names and commands of Wasm_KeyBindings' text (one key a line: its name, a tab and its command) as { name: command }. */
export function parseBindings(text) {
	const bindings = {};
	for (const line of String(text).split('\n')) {
		const tab = line.indexOf('\t');
		if (tab > 0) bindings[line.slice(0, tab)] = line.slice(tab + 1);
	}
	return bindings;
}

/** engine: { command(text), bindings(): { name: command }, save() } (host.js). */
export function engineKeys({ engine, available = () => true }) {
	// the console takes a key by its name in quotes; a backslash is the one name it may not read as it is written
	const quoted = (key) => `"${key}"`;
	const check = (key, action) => {
		// the engine may not take a key (a name it does not know): then nothing is kept
		if ((engine.bindings()[key] ?? '') !== (action ?? '')) throw new Error(`${keyLabel(key)} cannot be used for the game.`);
	};

	return {
		actions: ACTIONS,
		slots: 2,
		live: true,
		mouse: { buttons: MOUSE_KEYS },
		available,

		fromEvent(event) {
			const why = refusal(event.code);
			if (why) return { refused: why };
			const key = engineKey(event.code);
			if (key) return { key };
			return { refused: `${event.key?.length === 1 ? event.key.toUpperCase() : event.code} cannot be used for the game.` };
		},

		label: keyLabel,

		// the picture of a key in How to play
		code: codeOf,

		read: () => engine.bindings(),

		bind(key, action) {
			engine.command(action === null ? `unbind ${quoted(key)}` : `bind ${quoted(key)} "${action}"`);
			check(key, action);
			engine.save();
		},

		// the game's own defaults: its default.cfg, then the keys this port starts with (wasm/baseq2/keys.cfg)
		reset() {
			engine.command('unbindall');
			engine.command('exec default.cfg');
			engine.command('exec keys.cfg');
			engine.save();
		}
	};
}
