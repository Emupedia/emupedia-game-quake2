// The entries of the landing page, made as the tags of the game's own main menu are: a plaque with the name engraved in it, the letter of its hotkey underlined, and a few words beside it.
// No page of its own is needed to try them: they take the document.

/**
 * The hotkey of each name: the first letter of the name that no name before it has (a to z, in any case), as { key (lower case), at (where that letter first is in the name) }, or null for a
 * name whose letters are all taken, or that has none.
 */
export function hotkeysOf(names) {
	const taken = new Set();
	return names.map((name) => {
		for (let at = 0; at < name.length; at++) {
			const letter = name[at].toLowerCase();
			if (!/^[a-z]$/.test(letter) || taken.has(letter)) continue;
			taken.add(letter);
			return { key: letter, at };
		}
		return null;
	});
}

const span = (document, className, text) => {
	const element = document.createElement('span');
	element.className = className;
	element.textContent = text;
	return element;
};

/** The heading of a group of entries: a list item that nothing can be done with. */
export function groupItem(document, label) {
	const item = document.createElement('li');
	item.className = 'group';
	item.setAttribute('role', 'presentation');
	item.textContent = label;
	return item;
}

/**
 * The list item of an entry: { id, title, name, note?, disabled? } (disabled: the reason, an entry that cannot be started), hotkey as hotkeysOf makes it (or null).
 * <li><button data-id title aria-keyshortcuts><span class="name">N<span class="hot">a</span>me</span></button><span class="note">…</span></li>
 */
export function menuItem(document, { id, title = '', name, note = '', disabled = '' }, hotkey) {
	const button = document.createElement('button');
	button.type = 'button';
	button.dataset.id = id;
	if (title) button.title = title;
	if (hotkey) button.setAttribute('aria-keyshortcuts', hotkey.key);
	if (disabled) button.disabled = true;

	const label = span(document, 'name', hotkey ? '' : name);
	if (hotkey) {
		if (hotkey.at > 0) label.append(span(document, '', name.slice(0, hotkey.at)));
		label.append(span(document, 'hot', name[hotkey.at]));
		if (hotkey.at + 1 < name.length) label.append(span(document, '', name.slice(hotkey.at + 1)));
	}
	button.append(label);

	const item = document.createElement('li');
	item.append(button);
	if (note) item.append(span(document, 'note', note));
	return item;
}

/**
 * Where the arrow keys take the chosen entry: from the entry `from` (-1: none is chosen yet) by one step down (1) or up (-1) among the entries, wrapping round, to the next one that can be chosen
 * (enabled[i]); -1 if none can.
 */
export function stepSelection(enabled, from, step) {
	const count = enabled.length;
	let at = from < 0 ? (step > 0 ? -1 : 0) : from;
	for (let tried = 0; tried < count; tried++) {
		at = (at + step + count) % count;
		if (enabled[at]) return at;
	}
	return -1;
}

/**
 * What the page does when the engine has quit (its exit code): 'landing' (the page is loaded anew, which is the landing page, as Half-Life's page does) after a Quit that ended well from a game that the
 * landing page started, else 'end' (the end screen, with what it says and Restart): a page that was opened with arguments in its address has no landing page to go back to (loaded anew, its address
 * would start the game again), and an exit that is a failure is told and not hidden.
 */
export function afterQuit(code, direct) {
	return code === 0 && !direct ? 'landing' : 'end';
}

/** The id of the entry that a key press chooses: a hotkey with nothing held down (and not a repeat, and not while a field is being typed in), or null. entries: [{ id, key }]. */
export function pressedEntry(entries, event) {
	if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return null;
	const target = event.target ?? {};
	if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return null;
	if (typeof event.key !== 'string' || event.key.length !== 1) return null;
	const key = event.key.toLowerCase();
	return entries.find((entry) => entry.key === key)?.id ?? null;
}
