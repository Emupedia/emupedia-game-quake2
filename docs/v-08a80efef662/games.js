// The entries of the landing page, in the groups of the game's own menus: the game, its two mission packs (in the order they came out, as Mission Pack 1, The Reckoning, and Mission Pack 2, Ground
// Zero: the tag says the name of the pack, and the note beside it, in smaller letters, which mission pack it is and what it takes to download), and the multiplayer modes. An entry that is not there to start (the multiplayer modes
// need a network, which the engine of this page has not got yet) says so, as Half-Life's page does for its Deathmatch: `disabled` is the words beside it. The size of a mission pack is what it
// takes to download with the game behind it, which it is played with.

import { gameBytes, TOTAL_BYTES } from './data.js';

export const GROUPS = {
	game: 'The game',
	packs: 'Mission packs',
	multiplayer: 'Multiplayer'
};

export const ENTRIES = [
	{ id: 'quake2', group: 'game', title: 'Quake II', name: 'Quake II', about: 'The full game', bytes: TOTAL_BYTES },
	{ id: 'xatrix', group: 'packs', title: 'Quake II Mission Pack 1: The Reckoning', name: 'The Reckoning', about: 'Mission Pack 1', bytes: gameBytes('xatrix') },
	{ id: 'rogue', group: 'packs', title: 'Quake II Mission Pack 2: Ground Zero', name: 'Ground Zero', about: 'Mission Pack 2', bytes: gameBytes('rogue') },
	{ id: 'deathmatch', group: 'multiplayer', title: 'Quake II: Deathmatch', name: 'Deathmatch', about: 'Multiplayer', disabled: 'Multiplayer is coming later' },
	{ id: 'coop', group: 'multiplayer', title: 'Quake II: Cooperative', name: 'Cooperative', about: 'Multiplayer', disabled: 'Multiplayer is coming later' },
	{ id: 'ctf', group: 'multiplayer', title: 'Quake II: Capture the Flag', name: 'Capture the Flag', about: 'Multiplayer', disabled: 'Multiplayer is coming later' }
];

export const sizeLabel = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

/** The few words beside an entry: why it cannot be started, or what it is and what it takes to download. */
export const noteOf = (entry) => entry.disabled || `${entry.about}${entry.bytes ? ` (${sizeLabel(entry.bytes)})` : ''}`;
