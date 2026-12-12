// The About card of the game bar (shell-config.js): what the game is, who made the build that runs, and the licence; and not the name of the engine it was made from, which the page does not say anywhere
// (the engine's console, its window title and its version string say "Quake II" too: see the README and page-check.mjs).
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const source = fs.readFileSync(fileURLToPath(new URL('../web/shell-config.js', import.meta.url)), 'utf8');
const card = /<section class="about-block"[\s\S]*?<\/section>/.exec(source)?.[0] ?? '';
const text = card.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the About card does not say Yamagi, and says who made the build and under what licence the engine is', () => {
	assert.ok(card.length > 200, 'the card is there');
	assert.ok(!/yamagi/i.test(card), 'no mention of the engine it was made from');
	assert.match(text, /Qwasm2, by Gregory Maynard-Hoare/, 'the build is credited to its maker');
	assert.match(text, /GNU General Public License/, 'and the licence of the engine is said');
	assert.match(text, /id Software/, 'and whose the game is');
});

test('the card still tells the player what is kept in the browser', () => {
	assert.match(text, /game files are downloaded once and kept in this browser, and so are your saved games and settings/);
});
