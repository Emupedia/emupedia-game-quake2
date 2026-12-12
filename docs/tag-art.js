// The dog tags of the landing page: the entries are made the tags of the game's own main menu (pics/m_main_*.pcx), 32 pictures high, shown larger as the game shows them. Each entry has two
// pictures, the tag as it is and the tag pressed in (tags/<name>.png and tags/<name>-pressed.png), made by tools/make-tags.mjs: the plate of the game's tags with the name cut into it, in the 25
// colours of the game's own pictures (tools/tags/tag-maker.mjs says how). How wide each is (tag-widths.js, made with them) is known at once, so a button is as wide as its tag before the pictures have
// come, and nothing moves when they do.

import { TAG_WIDTHS } from './tag-widths.js';

export const TAG_HEIGHT = 32;
/**
 * The lettering of a tag, for the plate that a button is until its pictures have come (the style sheet sets the name as the pictures have it) and the width of a name that has no pictures: the size of
 * the face, the distance between the left sides of two letters (the face is monospaced), where the first letter is, and the plate after the last letter.
 */
export const LETTERING = { size: 26.5, step: 16.6, x: 20.1, tail: 12.9 };

/** The name of the pictures of a tag with this name (in capitals): in lower case, with a dash between the words. */
export const tagFile = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The width of the picture of a tag with this name (in capitals), in the picture's own pixels: its pictures' width, or by the rule that the lettering gives for a name that has none. */
export function tagWidth(text) {
	return Object.hasOwn(TAG_WIDTHS, text) ? TAG_WIDTHS[text] : Math.ceil(LETTERING.x + text.length * LETTERING.step + LETTERING.tail);
}

const nameOf = (button) => (button.querySelector('.name')?.textContent ?? '').toUpperCase();

/**
 * Gives each button of the menu the width of its tag (--tag-w, in the picture's own pixels) and the class `plate`, at once and with no picture: the style sheet then shows the button as a plate of the
 * tag's size and colour with the name set as the tag sets it, so that when the pictures come (paintTags) nothing moves.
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
 * Makes the buttons of the menu the tags of the game: each gets two pictures, the tag as it is and as it is when pressed in (shown by the style sheet while the button is the chosen one), and the
 * class `tagged` (the style sheet hides the button's own look and text, and the text stays for a screen reader and the keyboard). A button of a name that has no pictures keeps its plate, and
 * all of them do if any picture does not come. menu: the element with the buttons; each button has the name in its .name.
 */
export async function paintTags(document, menu, folder = 'tags/') {
	const tags = [...menu.querySelectorAll('button')].map((button) => ({ button, text: nameOf(button) })).filter(({ text }) => Object.hasOwn(TAG_WIDTHS, text));
	const pictures = await Promise.all(tags.map(({ text }) => Promise.all([false, true].map((pressed) => loadImage(document, `${folder}${tagFile(text)}${pressed ? '-pressed' : ''}.png`)))));
	tags.forEach(({ button }, n) => {
		pictures[n].forEach((image, pressed) => {
			image.className = pressed ? 'tag-art pressed' : 'tag-art';
			image.alt = '';
			image.draggable = false;
			image.setAttribute('aria-hidden', 'true');
			button.append(image);
		});
		button.style.setProperty('--tag-w', pictures[n][0].naturalWidth);
		button.classList.add('tagged');
	});
}
