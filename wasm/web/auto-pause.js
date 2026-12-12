// A game that is being played alone is paused when the page is hidden. The browser stops the frames of a hidden page, so the game would stand still anyway, but it would go on the moment the
// page is shown, before the player is back (in the middle of a fight, with the page just brought to the front). Paused it waits: the game's own pause (its key, or the menu that opens and closes)
// takes it up again. The page does not turn a pause off, and pauses only what is being played alone (`playingAlone`, the engine's Wasm_PlayingAlone, says: a level of a single player game that
// is not paused already, so that a game that the player paused, or a menu or the console that paused it, is not turned back on by the `pause` command that toggles).

/** document: where the page is shown or hidden; playingAlone(): whether there is a game to pause; command(text): a console line for the engine. Returns a function that stops it. */
export function pauseWhenHidden({ document, playingAlone, command }) {
	const changed = () => {
		if (document.visibilityState === 'hidden' && playingAlone()) command('pause');
	};
	document.addEventListener('visibilitychange', changed);
	return () => document.removeEventListener('visibilitychange', changed);
}
