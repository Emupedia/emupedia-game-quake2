// When the landing page is shown. Its menu is made by script, its tags and plaque are pictures that come over the network and its texts are in the game's font, which comes the same way: shown the
// moment the page is there, it was a plaque with one small box in the middle of the window, and then the whole menu, with the plaque and the box jumping to make room for it, and the tags and the
// words changing as the pictures came. The page is shown (host.js gives #landing the class `ready`, which quake2.css shows the board for) when what it is made of has come, or has not come in a
// moment: a slow network gets the page it had, and the pictures that are late are put in as they come.

/** How long the page waits for its pictures and its font, at most, in milliseconds. */
export const REVEAL_LIMIT = 1500;

/**
 * A promise that is kept when every promise of `parts` has settled (one that failed counts: a picture that is not there is not waited for) or after `limit` milliseconds, whichever comes first.
 * wait(fn, ms) is setTimeout, where a test needs another clock.
 */
export function settledOrLate(parts, limit = REVEAL_LIMIT, wait = (fn, ms) => setTimeout(fn, ms)) {
	return Promise.race([Promise.allSettled(parts), new Promise((resolve) => wait(resolve, limit))]).then(() => undefined);
}
