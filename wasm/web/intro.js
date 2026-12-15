// The intro film of the landing page: on a first visit the logo of id Software that the game shows first (idlog.cin, as an MP4) plays once over the landing page, while the page's pictures
// and the engine come in behind it, as Half-Life's page plays its films. A click or a tap on it, or Escape, Space or Enter, skips it; it ends by itself after 6 seconds.
//
// It is shown once for a browser, as Half-Life's films are: the page keeps a note (INTRO_SEEN) when the film has begun to play, so that a page that is loaded again, or left and come back to,
// does not show it again. A film that cannot play (the file is not there, the browser will not start it even without sound) is taken away at once, with no note, and the page is as it was.

/** The note that the film was shown. It does not start with `quake2.`, which is what Forget data deletes: that is about the saved games and the settings, and the film is not about them. */
export const INTRO_SEEN = 'quake2-intro-seen';

/** The keys that skip the film. */
export const SKIP_KEYS = ['Escape', ' ', 'Enter'];

/**
 * document, parent: the page and the element that the film is put in (it covers the window: quake2.css). url: where the MP4 is. storage: the browser's localStorage, or null where it cannot be had.
 * onEnd(): called when the film is gone, however it went. Returns { playing, skip() }: `playing` is true from the moment the film is put in the page to the moment it is taken out (the landing page
 * lets no key through until then), and skip() ends it (it does nothing when it has ended).
 */
export function playIntro({ document, parent, url, storage = null, onEnd = () => {} }) {
	let seen = false;
	try { seen = storage?.getItem(INTRO_SEEN) != null; } catch { /* storage that the browser blocks: the film is shown again */ }
	if (seen) return { playing: false, skip() {} };

	const video = document.createElement('video');
	Object.assign(video, { className: 'intro', src: url, playsInline: true, autoplay: true, preload: 'auto' });
	video.setAttribute('aria-label', 'The logo of id Software, the start of Quake II. A click, or Escape, Space or Enter, skips it.');

	const handle = { playing: true, skip: () => end() };
	let noted = false;
	const note = () => {
		if (noted) return;
		noted = true;
		try { storage?.setItem(INTRO_SEEN, '1'); } catch { /* it is shown again next time */ }
	};
	const onKey = (event) => {
		if (!SKIP_KEYS.includes(event.key) || event.ctrlKey || event.altKey || event.metaKey) return;
		event.preventDefault();
		event.stopImmediatePropagation();                          // (the landing page's own handler of Enter, which is after this one on the document, would start the game the moment the film is gone)
		end();
	};
	function end() {
		if (!handle.playing) return;
		handle.playing = false;
		document.removeEventListener('keydown', onKey);
		video.pause();
		video.removeAttribute('src');                              // (and the browser stops fetching the rest of the file)
		video.load?.();
		video.remove();
		onEnd();
	}

	video.addEventListener('playing', note);
	video.addEventListener('ended', end);
	video.addEventListener('click', end);
	video.addEventListener('error', end);
	document.addEventListener('keydown', onKey);
	parent.append(video);

	// a browser may refuse to start a film with sound until the player has done something on the page: it is played without sound then, and where even that is refused it is taken away
	const play = () => { try { return Promise.resolve(video.play()); } catch (error) { return Promise.reject(error); } };
	play().catch(() => {
		video.muted = true;
		return play().catch(end);
	});
	return handle;
}
