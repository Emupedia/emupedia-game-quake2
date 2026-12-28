// The text of the page that is not a menu, in the font of the game: the characters of conchars.pcx (16 by 16 of them, 8 pixels square, in white and, from character 128 on, in green, which is what
// the game's menus are written in), each a piece of the picture of the font shown larger without smoothing, as the game shows it. The text stays in the page as it was (in a span that is only
// hidden from the eye, for a screen reader, the search of the page and the checks), and the characters are drawn beside it; they are in words that wrap where the text does.
//
// The boxes of the characters are made at once, before the picture of the font has come (or if it never does): each box has its character as text (data-c, which the style sheet shows in a monospaced
// face, centred in the box, in the colour of the font's set) until the document says `bitmap-ready`, and then it shows the picture of the character instead. So the words are as wide, wrap where they
// will wrap, and are about as big and as light before the picture as after it, and nothing moves when it comes.

export const CELL = 8;

// what the font has not got, as what it has
const SUBSTITUTES = new Map([['…', '...'], ['–', '-'], ['—', '-'], ['‘', "'"], ['’', "'"], ['“', '"'], ['”', '"'], ['×', 'x'], ['·', '.'], [' ', ' ']]);

/** The text as the font has it: its characters between the space and ~ (anything else that it has no character for is a question mark). */
export function fontText(text) {
	let out = '';
	for (const char of String(text)) {
		const mapped = SUBSTITUTES.get(char) ?? char;
		for (const one of mapped) out += (one >= ' ' && one <= '~') || /\s/.test(one) ? one : '?';
	}
	return out;
}

/** Where the character is in the picture of the font, in characters from its top left: the green set is the lower half. */
export function glyphAt(char, green = false) {
	const code = char.charCodeAt(0);
	return { x: code & 15, y: (code >> 4) + (green ? 8 : 0) };
}

/** The words of a text, which are what wraps (the space between them is the width of a character). */
export const wordsOf = (text) => fontText(text).split(/\s+/).filter(Boolean);

/** Puts the text in the element as the font's characters (a word of them each), with the text itself, for a screen reader, beside them. */
export function fillBitmapText(document, element, text, green = false) {
	element.textContent = '';
	const real = document.createElement('span');
	real.className = 'sr';
	real.textContent = text;
	const art = document.createElement('span');
	art.className = 'bm';
	art.setAttribute('aria-hidden', 'true');
	art.setAttribute('data-tone', green ? 'green' : 'white');
	for (const word of wordsOf(text)) {
		const box = document.createElement('span');
		box.className = 'word';
		for (const char of word) {
			const { x, y } = glyphAt(char, green);
			const glyph = document.createElement('i');
			glyph.setAttribute('data-c', char);
			glyph.style.setProperty('--x', x);
			glyph.style.setProperty('--y', y);
			box.append(glyph);
		}
		art.append(box);
	}
	element.append(real, art);
}

/**
 * The page's texts in the font: attach(element, { green }) says that an element is one (it returns set(text, green?), which changes it) and makes its boxes of characters at once, and load() loads the
 * picture of the font and then marks the document `bitmap-ready`, which is when the boxes show it. Until it has loaded, or if it does not, the characters are shown as text.
 */
export function createBitmapText(document, url = new URL('conchars.png', import.meta.url).href) {
	const items = [];
	const draw = (item) => fillBitmapText(document, item.element, item.text, item.green);
	return {
		attach(element, { green = false } = {}) {
			const item = { element, green, text: element.textContent };
			items.push(item);
			draw(item);
			return (text, asGreen = item.green) => {
				item.text = text;
				item.green = asGreen;
				draw(item);
			};
		},
		async load() {
			await new Promise((resolve, reject) => {
				const image = document.createElement('img');
				image.onload = resolve;
				image.onerror = () => reject(new Error(`${url} did not load`));
				image.src = url;
			});
			document.documentElement?.classList.add('bitmap-ready');
		}
	};
}
