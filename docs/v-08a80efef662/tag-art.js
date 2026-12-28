// The dog tags of the landing page: the entries are made the tags of the game's own main menu (pics/m_main_*.pcx), 32 pictures high, shown larger as the game shows them. They are in one sprite sheet,
// tag-sheet.png, every tag raised and pressed in, made by tools/make-tags.mjs: the plate of the game's tags with the name cut into it, in the 25 colours of the game's own pictures (tools/tags/tag-maker.mjs
// says how). Where each tag is in the sheet, and how wide (tag-sheet.js, made with it), is known at once, so a button is as wide as its tag before the sheet has come, and nothing moves when it does.
// The style sheet shows a tag by moving the sheet behind the button (quake2.css, `.tagged`); the pressed one is the chosen entry's.

import { TAG_SHEET } from './tag-sheet.js';

export const TAG_HEIGHT = 32;
/**
 * The lettering of a tag, for the plate that a button is until the sheet has come (the style sheet sets the name as the pictures have it) and the width of a name that has no picture: the size of
 * the face, the distance between the left sides of two letters (the face is monospaced), where the first letter is, and the plate after the last letter.
 */
export const LETTERING = { size: 26.5, step: 16.6, x: 20.1, tail: 12.9 };

/** The tag of a name (in capitals) in the sheet: { width, y, pressedY }, or undefined if it has none. */
export const tagIn = (text) => (Object.hasOwn(TAG_SHEET.tags, text) ? TAG_SHEET.tags[text] : undefined);

/** The width of the picture of a tag with this name (in capitals), in the picture's own pixels: the width of its picture, or by the rule that the lettering gives for a name that has none. */
export function tagWidth(text) {
	return tagIn(text)?.width ?? Math.ceil(LETTERING.x + text.length * LETTERING.step + LETTERING.tail);
}

const nameOf = (button) => (button.querySelector('.name')?.textContent ?? '').toUpperCase();

/**
 * Gives each button of the menu the width of its tag (--tag-w, in the picture's own pixels) and the class `plate`, at once and with no picture: the style sheet then shows the button as a plate of the
 * tag's size and colour with the name set as the tag sets it, so that when the sheet comes (paintTags) nothing moves.
 */
export function sizeTags(menu) {
	for (const button of menu.querySelectorAll('button')) {
		button.style.setProperty('--tag-w', tagWidth(nameOf(button)));
		button.classList.add('plate');
	}
}

function loadImage(document, url) {
	const image = document.createElement('img');
	image.src = url;
	return image.decode().then(() => image, () => { throw new Error(`${url} did not load`); });
}

/**
 * Makes the buttons of the menu the tags of the game, once the sheet is there: each gets the class `tagged` (the style sheet hides the button's own look and text, which stay for a screen reader and the
 * keyboard, and shows its tag from the sheet) and where its tag is in the sheet (--tag-y, and --tag-yp for the tag pressed in, shown while the button is the chosen one); the menu gets the size of the
 * sheet and of its gutter. A button of a name that has no tag keeps its plate, and all of them do if the sheet does not come. menu: the element with the buttons; each button has the name in its .name.
 */
export async function paintTags(document, menu) {
	const tags = [...menu.querySelectorAll('button')].map((button) => ({ button, tag: tagIn(nameOf(button)) })).filter(({ tag }) => tag);
	if (!tags.length) return;
	await loadImage(document, new URL(TAG_SHEET.file, import.meta.url).href);          // (beside this script, not beside the page: they are in different folders)
	menu.style.setProperty('--sheet-w', TAG_SHEET.width);
	menu.style.setProperty('--sheet-h', TAG_SHEET.height);
	menu.style.setProperty('--tag-x', TAG_SHEET.gutter);
	for (const { button, tag } of tags) {
		button.style.setProperty('--tag-y', tag.y);
		button.style.setProperty('--tag-yp', tag.pressedY);
		button.classList.add('tagged');
	}
}
