// A game that is being played alone is paused when the page is hidden, and a click on the game takes it up again if it was paused because the player left. The browser stops the frames of a hidden
// page, so the game would stand still anyway, but it would go on the moment the page is shown, before the player is back (in the middle of a fight, with the page just brought to the front). Paused it
// waits, and the click that a player makes on the game to take the mouse again (the shell's Capture mouse on click) goes on with it. The game's own pause (its key, a menu that opens and closes) does
// as well. The engine does the deciding (Wasm_PausePlayingAlone and Wasm_ResumePausedByPage, src/backends/wasm/shell.c): a game is paused only while a level of a single player game is being played and
// is not paused already, so that a game that the player paused is not turned back on by the page being hidden, as the toggling `pause` command would; and a click takes up only a pause that was made
// because the player left (the page's, or the engine's own when its window lost the focus, which often comes first) and that nothing has changed since, so a pause that the player made is theirs to end.

/** document: where the page is shown or hidden; pause(): asks the engine to pause what it can. Returns a function that stops it. */
export function pauseWhenHidden({ document, pause }) {
	const changed = () => {
		if (document.visibilityState === 'hidden') pause();
	};
	document.addEventListener('visibilitychange', changed);
	return () => document.removeEventListener('visibilitychange', changed);
}

/**
 * element: the game's canvas; resume(): asks the engine to take up the game that the page paused. It is asked a moment after the click (the engine has taken the click, while the game is paused, by then:
 * a click that went on with the game as it came would fire a shot, which the weapon takes from the press and the release that the engine reads in its next frame). Returns a function that stops it.
 */
export function resumeOnClick({ element, resume, delay = 60, schedule = (fn, ms) => setTimeout(fn, ms) }) {
	const clicked = () => { schedule(resume, delay); };
	element.addEventListener('click', clicked);
	return () => element.removeEventListener('click', clicked);
}
