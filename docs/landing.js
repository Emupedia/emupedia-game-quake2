// The landing page: the entries in the look of the game's main menu, and what is done when one is chosen. host.js says what starting is (`start(id)`), and this keeps the menu while it goes on.

import { GROUPS, noteOf } from './games.js';
import { groupItem, hotkeysOf, menuItem, pressedEntry } from './landing-menu.js';

/**
 * root: the element of the landing page (it has the list, .menu). entries: as games.js has them. start(id): what choosing an entry does (a promise: the entries are grayed until it is over, and
 * whoever calls it says when the landing is to go with hide()). Returns { hide(), show(), busy(on) }.
 */
export function createLanding({ document, root, entries, start }) {
	const menu = root.querySelector('.menu');
	const hotkeys = hotkeysOf(entries.map((entry) => entry.name));
	let group = null;
	entries.forEach((entry, index) => {
		if (entry.group !== group) {
			group = entry.group;
			menu.append(groupItem(document, GROUPS[group] ?? group));
		}
		menu.append(menuItem(document, { id: entry.id, title: entry.title, name: entry.name, note: noteOf(entry), disabled: entry.disabled }, hotkeys[index]));
	});

	let working = false;
	const busy = (on) => {
		working = on;
		for (const button of menu.querySelectorAll('button')) button.disabled = on || Boolean(entries.find((entry) => entry.id === button.dataset.id)?.disabled);
		root.classList.toggle('busy', on);
	};
	const choose = (id) => {
		const entry = entries.find((e) => e.id === id);
		if (working || !entry || entry.disabled) return;
		busy(true);
		Promise.resolve(start(id)).catch(() => {}).finally(() => { if (!root.hidden) busy(false); });
	};

	menu.addEventListener('click', (event) => {
		const button = event.target.closest('button');
		if (button) choose(button.dataset.id);
	});
	// the hotkeys work as in the game's menu: the letter that is underlined chooses the entry
	const keys = entries.map((entry, index) => ({ id: entry.id, key: hotkeys[index]?.key ?? null }));
	document.addEventListener('keydown', (event) => {
		if (root.hidden) return;
		const id = pressedEntry(keys, event);
		const button = id && menu.querySelector(`button[data-id="${id}"]`);
		if (button && !button.disabled) {
			event.preventDefault();
			choose(id);
		}
	});

	return {
		hide() { root.hidden = true; },
		show() { root.hidden = false; busy(false); },
		busy
	};
}
