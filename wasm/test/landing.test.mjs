// The landing page: its entries (games.js), the hotkeys and tags of its menu (landing-menu.js), and what choosing does (landing.js), with a small stand-in for the document.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { gameBytes, TOTAL_BYTES } from '../web/data.js';
import { ENTRIES, GROUPS, noteOf, sizeLabel } from '../web/games.js';
import { createLanding } from '../web/landing.js';
import { afterQuit, groupItem, hotkeysOf, menuItem, pressedEntry, stepSelection } from '../web/landing-menu.js';
import { LETTERING, TAG_HEIGHT, tagIn, tagWidth } from '../web/tag-art.js';
import { TAG_SHEET } from '../web/tag-sheet.js';

// the few things of the DOM the menu uses: elements with children, a class, dataset, attributes and listeners
function makeDocument() {
	const listeners = {};
	const element = (tag) => {
		const children = [];
		const handlers = {};
		const attributes = {};
		const node = {
			tag, children, dataset: {}, className: '', textContent: '', disabled: false, title: '', hidden: false, type: '',
			classList: { toggle(name, on) { node.toggled = { ...(node.toggled ?? {}), [name]: !!on }; } },
			append(...nodes) { children.push(...nodes); },
			setAttribute(name, value) { attributes[name] = String(value); },
			getAttribute: (name) => attributes[name] ?? null,
			addEventListener(type, fn) { (handlers[type] ??= []).push(fn); },
			dispatch(type, event) { for (const fn of handlers[type] ?? []) fn(event); },
			querySelector(selector) { return all(node).find((n) => matches(n, selector)) ?? null; },
			querySelectorAll(selector) { return all(node).filter((n) => matches(n, selector)); }
		};
		return node;
	};
	const all = (node) => node.children.flatMap((child) => (typeof child === 'object' ? [child, ...all(child)] : []));
	const matches = (node, selector) => {
		if (selector === 'button') return node.tag === 'button';
		if (selector === '.menu') return node.className === 'menu';
		const id = /^button\[data-id="(.+)"\]$/.exec(selector)?.[1];
		return id !== undefined ? node.tag === 'button' && node.dataset.id === id : false;
	};
	return {
		createElement: element,
		addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
		press(event) { for (const fn of listeners.keydown ?? []) fn(event); },
		element
	};
}
const textOf = (node) => (typeof node === 'string' ? node : node.textContent + (node.children ?? []).map(textOf).join(''));

test('every name has the first letter of it that is not another\'s as its hotkey', () => {
	const keys = hotkeysOf(['Quake II', 'The Reckoning', 'Ground Zero', 'Deathmatch', 'Cooperative', 'Capture the Flag']);
	assert.deepEqual(keys.map((k) => k.key), ['q', 't', 'g', 'd', 'c', 'a']);
	assert.deepEqual(keys.map((k) => k.at), [0, 0, 0, 0, 0, 1], 'the first letter of each, but Capture the Flag has C taken: its A is the next');
	assert.equal(hotkeysOf(['--', 'a'])[0], null, 'a name with no letter has none');
});

test('the entries: the game and its mission packs can be started, the multiplayer modes are grayed with their reasons, and nothing is named twice', () => {
	assert.equal(ENTRIES[0].id, 'quake2');
	assert.ok(!ENTRIES[0].disabled && ENTRIES[0].bytes === TOTAL_BYTES, 'the game is the one that starts, and has its download size');
	assert.deepEqual(ENTRIES.slice(1).map((e) => e.name), ['The Reckoning', 'Ground Zero', 'Deathmatch', 'Cooperative', 'Capture the Flag'], 'the tag of a mission pack says its name');
	assert.deepEqual(ENTRIES.slice(1, 3).map((e) => e.id), ['xatrix', 'rogue'], 'in the order they came out: The Reckoning, then Ground Zero');
	assert.deepEqual(ENTRIES.slice(1, 3).map((e) => e.about), ['Mission Pack 1', 'Mission Pack 2'], 'which mission pack it is, in smaller letters, is beside its tag');
	assert.ok(ENTRIES.every((e) => e.title));
	assert.ok(ENTRIES.slice(1, 3).every((e) => !e.disabled && e.bytes > TOTAL_BYTES), 'a mission pack is started like the game, and takes the game with it');
	assert.deepEqual(ENTRIES.slice(1, 3).map((e) => e.bytes), [gameBytes('xatrix'), gameBytes('rogue')]);
	assert.ok(ENTRIES.slice(3).every((e) => e.disabled), 'each of the multiplayer modes says why it cannot start');
	assert.equal(new Set(ENTRIES.map((e) => e.id)).size, ENTRIES.length);
	assert.equal(new Set(ENTRIES.map((e) => e.name)).size, ENTRIES.length);
	assert.ok(ENTRIES.every((e) => GROUPS[e.group]), 'each is in a group that has a name');
	assert.equal(noteOf(ENTRIES[0]), `The full game (${sizeLabel(TOTAL_BYTES)})`);
	assert.equal(noteOf(ENTRIES[1]), `Mission Pack 1 (${sizeLabel(gameBytes('xatrix'))})`);
	assert.equal(noteOf(ENTRIES[2]), `Mission Pack 2 (${sizeLabel(gameBytes('rogue'))})`);
	assert.equal(noteOf(ENTRIES[3]), 'Multiplayer is coming later');
});

test('a tag has the name with the hotkey\'s letter underlined, and the note beside it', () => {
	const document = makeDocument();
	const item = menuItem(document, { id: 'ctf', title: 'Quake II: Capture the Flag', name: 'Capture the Flag', note: 'soon', disabled: 'soon' }, { key: 'a', at: 1 });
	const [button, note] = item.children;
	assert.equal(button.dataset.id, 'ctf');
	assert.equal(button.title, 'Quake II: Capture the Flag');
	assert.equal(button.getAttribute('aria-keyshortcuts'), 'a');
	assert.ok(button.disabled);
	const name = button.children[0];
	assert.deepEqual(name.children.map((c) => [c.className, c.textContent]), [['', 'C'], ['hot', 'a'], ['', 'pture the Flag']]);
	assert.equal(textOf(name), 'Capture the Flag');
	assert.deepEqual([note.className, note.textContent], ['note', 'soon']);
	assert.equal(groupItem(document, 'Multiplayer').className, 'group');
});

test('a key press chooses the entry with that hotkey, and only a plain key', () => {
	const entries = [{ id: 'quake2', key: 'q' }, { id: 'ctf', key: 'a' }];
	assert.equal(pressedEntry(entries, { key: 'q' }), 'quake2');
	assert.equal(pressedEntry(entries, { key: 'Q' }), 'quake2');
	assert.equal(pressedEntry(entries, { key: 'q', ctrlKey: true }), null);
	assert.equal(pressedEntry(entries, { key: 'q', repeat: true }), null);
	assert.equal(pressedEntry(entries, { key: 'q', target: { tagName: 'INPUT' } }), null);
	assert.equal(pressedEntry(entries, { key: 'Enter' }), null);
	assert.equal(pressedEntry(entries, { key: 'z' }), null);
});

test('the landing page lists the entries in their groups, starts the game on a click or its hotkey, and ignores the grayed ones', async () => {
	const document = makeDocument();
	const root = document.element('main');
	const menu = document.element('ul');
	menu.className = 'menu';
	root.append(menu);
	const started = [];
	let finish;
	const landing = createLanding({ document, root, entries: ENTRIES, start: (id) => { started.push(id); return new Promise((resolve) => { finish = resolve; }); } });
	const items = menu.children.map((li) => li.className === 'group' ? `[${li.textContent}]` : li.children[0].dataset.id);
	assert.deepEqual(items, ['[The game]', 'quake2', '[Mission packs]', 'xatrix', 'rogue', '[Multiplayer]', 'deathmatch', 'coop', 'ctf']);
	const button = (id) => menu.querySelector(`button[data-id="${id}"]`);
	assert.ok(['quake2', 'rogue', 'xatrix'].every((id) => !button(id).disabled) && ['deathmatch', 'coop', 'ctf'].every((id) => button(id).disabled));

	menu.dispatch('click', { target: { closest: () => button('ctf') } });
	menu.dispatch('click', { target: { closest: () => button('coop') } });
	assert.deepEqual(started, [], 'a grayed entry starts nothing');
	document.press({ key: 'a', preventDefault() {} });
	assert.deepEqual(started, [], 'nor does its hotkey');

	let prevented = false;
	document.press({ key: 'q', preventDefault() { prevented = true; } });
	assert.deepEqual(started, ['quake2']);
	assert.ok(prevented);
	assert.ok(button('quake2').disabled, 'the entries are grayed while the game comes');
	menu.dispatch('click', { target: { closest: () => button('quake2') } });
	assert.deepEqual(started, ['quake2'], 'and it is not started twice');
	finish();
	await new Promise((resolve) => setImmediate(resolve));
	assert.ok(!button('quake2').disabled, 'back as it was when the start came to nothing (the landing page is still there)');

	landing.hide();
	assert.ok(root.hidden);
	document.press({ key: 'q', preventDefault() {} });
	assert.deepEqual(started, ['quake2'], 'with the landing page gone the hotkeys do nothing');
});

test('the page is told which entry is the chosen one: the game at first, then the one the pointer is on', () => {
	const document = makeDocument();
	const root = document.element('main');
	const menu = document.element('ul');
	menu.className = 'menu';
	root.append(menu);
	const told = [];
	createLanding({ document, root, entries: ENTRIES, start: () => new Promise(() => {}), onSelect: (id) => told.push(id) });
	assert.deepEqual(told, ['quake2'], 'once at first, as the menu is made');
	const over = (id) => menu.dispatch('mouseover', { target: { closest: () => menu.querySelector(`button[data-id="${id}"]`) } });
	over('rogue');
	over('rogue');
	over('ctf');
	over('xatrix');
	assert.deepEqual(told, ['quake2', 'rogue', 'xatrix'], 'when it changes, and not for the same one again or for an entry that cannot be chosen');
});

test('a mission pack is started by a click on its tag, with its own id', () => {
	const document = makeDocument();
	const root = document.element('main');
	const menu = document.element('ul');
	menu.className = 'menu';
	root.append(menu);
	const started = [];
	createLanding({ document, root, entries: ENTRIES, start: (id) => { started.push(id); return new Promise(() => {}); } });
	menu.dispatch('click', { target: { closest: () => menu.querySelector('button[data-id="rogue"]') } });
	assert.deepEqual(started, ['rogue']);
});

test('while something is over the landing page (the intro film) its keys start nothing, and they work again when it is gone', () => {
	const document = makeDocument();
	const root = document.element('main');
	const menu = document.element('ul');
	menu.className = 'menu';
	root.append(menu);
	const started = [];
	let over = true;
	createLanding({ document, root, entries: ENTRIES, start: (id) => { started.push(id); return new Promise(() => {}); }, blocked: () => over });
	const key = (event) => { let prevented = false; document.press({ ctrlKey: false, altKey: false, metaKey: false, preventDefault() { prevented = true; }, ...event }); return prevented; };
	assert.equal(key({ key: 'Enter', target: {} }), false, 'Enter is not taken: the film skips on it');
	assert.equal(key({ key: 'q', target: {} }), false, 'a hotkey is not taken');
	assert.equal(key({ key: 'ArrowDown', target: {} }), false, 'nor is an arrow');
	assert.deepEqual(started, [], 'nothing was started under the film');
	over = false;
	assert.equal(key({ key: 'Enter', target: {} }), true);
	assert.deepEqual(started, ['quake2'], 'without the film Enter starts the chosen entry');
});

test('the arrow keys step to the next entry that can be chosen, round the ends, and to none when none can', () => {
	const enabled = [true, false, false, true, false];
	assert.equal(stepSelection(enabled, 0, 1), 3, 'the grayed ones are passed over');
	assert.equal(stepSelection(enabled, 3, 1), 0, 'and the end goes round to the start');
	assert.equal(stepSelection(enabled, 0, -1), 3);
	assert.equal(stepSelection(enabled, -1, 1), 0, 'with none chosen yet, down is the first');
	assert.equal(stepSelection(enabled, -1, -1), 3, 'and up is the last');
	assert.equal(stepSelection([false, false], 0, 1), -1);
	assert.equal(stepSelection([], -1, 1), -1);
	assert.equal(stepSelection([true], 0, 1), 0, 'a lone entry stays chosen');
});

test('the game is the chosen entry at first, the pointer and the keys move the choice among the entries that can be chosen, and Enter starts the chosen one', () => {
	const document = makeDocument();
	const root = document.element('main');
	const menu = document.element('ul');
	menu.className = 'menu';
	root.append(menu);
	const started = [];
	const entries = [{ id: 'a', group: 'game', name: 'Alpha', title: 'A' }, { id: 'b', group: 'game', name: 'Beta', title: 'B', disabled: 'later' }, { id: 'c', group: 'game', name: 'Gamma', title: 'C' }];
	createLanding({ document, root, entries, start: (id) => { started.push(id); return new Promise(() => {}); } });
	const button = (id) => menu.querySelector(`button[data-id="${id}"]`);
	const chosen = () => entries.filter((e) => button(e.id).toggled?.sel).map((e) => e.id);
	assert.deepEqual(chosen(), ['a']);

	menu.dispatch('mouseover', { target: { closest: () => button('b') } });
	assert.deepEqual(chosen(), ['a'], 'the pointer over a grayed entry chooses nothing');
	menu.dispatch('mouseover', { target: { closest: () => button('c') } });
	assert.deepEqual(chosen(), ['c']);

	let prevented = 0;
	document.press({ key: 'ArrowUp', preventDefault() { prevented++; } });
	assert.deepEqual(chosen(), ['a'], 'up from the third goes past the grayed second to the first');
	document.press({ key: 'ArrowDown', preventDefault() { prevented++; } });
	document.press({ key: 'ArrowDown', preventDefault() { prevented++; } });
	assert.deepEqual(chosen(), ['a'], 'down twice goes to the third and round to the first');
	assert.equal(prevented, 3);

	document.press({ key: 'ArrowDown', preventDefault() {} });
	document.press({ key: 'Enter', target: { tagName: 'BODY' }, preventDefault() {} });
	assert.deepEqual(started, ['c'], 'Enter starts the chosen entry');
	document.press({ key: 'ArrowUp', preventDefault() {} });
	assert.deepEqual(chosen(), ['c'], 'and while the game comes the choice stays');
});

test('a tag is as wide as its picture in the sheet is; a name that has none is as wide as the rule says', () => {
	assert.deepEqual(Object.keys(TAG_SHEET.tags), ENTRIES.map((entry) => entry.name.toUpperCase()), 'every entry has a tag in the sheet, in the order of the menu');
	for (const [name, { width }] of Object.entries(TAG_SHEET.tags)) assert.equal(tagWidth(name), width, name);
	assert.equal(tagWidth('MISSION PACK 1'), Math.ceil(LETTERING.x + 14 * LETTERING.step + LETTERING.tail), 'the rule is the first letter, a step for each character and the tail');
	assert.ok(tagWidth('CAPTURE THE FLAG') > tagWidth('GROUND ZERO') && tagWidth('GROUND ZERO') > tagWidth('QUAKE II'), 'a longer name is a wider tag');
	assert.ok(TAG_HEIGHT === 32 && LETTERING.x + LETTERING.step < tagWidth('A'), 'even the shortest name has room for a letter');
	assert.equal(tagWidth('constructor'), Math.ceil(LETTERING.x + 11 * LETTERING.step + LETTERING.tail), 'a name is looked up as a name, not as a property of an object');
});

test('a tag is looked up in the sheet by its name, in capitals, and a name that is not one has none', () => {
	assert.deepEqual(tagIn('QUAKE II'), TAG_SHEET.tags['QUAKE II']);
	assert.equal(tagIn('Quake II'), undefined, 'the name has to be in capitals, as the page makes it');
	assert.equal(tagIn('constructor'), undefined, 'and is a name, not a property of an object');
	assert.equal(tagIn('MISSION PACK 1'), undefined);
});

test('after a Quit that ended well from a game the landing page started the page goes back to the landing page; from a page opened with arguments, or after a failure, it says the game ended', () => {
	assert.equal(afterQuit(0, false), 'landing', 'a Quit from the landing page\'s game: the landing page, as in Half-Life');
	assert.equal(afterQuit(0, true), 'end', 'a page opened with arguments (?play, ?+set&...) would start the game again when loaded anew');
	assert.equal(afterQuit(1, false), 'end', 'an exit that is a failure is told');
	assert.equal(afterQuit(255, true), 'end');
	assert.equal(afterQuit(undefined, false), 'end', 'and an exit code that is not given is not a good one');
});
