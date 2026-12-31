// The browser takes the canvas's WebGL context away now and then: the graphics driver is reset or its process crashes, the computer slept, the page was long in the background, there are too many
// pages with a picture. The canvas is black from then on, while the engine goes on and draws into nothing. The page lets the browser give the context back (preventDefault), pauses a game that is being
// played alone and says what happened; when the context is back the engine makes its renderer again, and the game waits, paused, for the player's click (auto-pause.js). When it does not come back
// within a moment, the page says so, with Restart: and takes that message away again if the context comes back after all, so that nothing of the game is lost by reading it.

export const LOST_NOTE = 'The browser took the picture of the game away. Waiting for it to come back…';
export const END_TITLE = 'The picture was lost';
export const END_TEXT = 'The browser did not give the picture of the game back. Restart to play again: your saved games and settings are kept.';

/** canvas: the game's; up(): the engine runs and takes commands; pause(), restart(): the engine's (the pause of a game played alone, vid_restart); say(text): a short note over the picture,
 * unsay(text): takes that note down if it is still up; showEnd(title, text) and hideEnd(): the message with Restart over the picture. grace: how long the browser has, in ms, before that
 * message. started(): the page calls it once the engine is up; stop(): the game has ended, and nothing more is said. */
export function watchPictureLoss({ canvas, up, pause, restart, say, unsay, showEnd, hideEnd, grace = 8000, setTimer = setTimeout, clearTimer = clearTimeout, log = (text) => console.warn(text) }) {
	let lost = false, ended = false, told = false, owed = false, timer = null;
	const wait = () => { if (timer !== null) clearTimer(timer); timer = null; };

	canvas.addEventListener('webglcontextlost', (event) => {
		event.preventDefault();
		if (ended) return;
		lost = true;
		log('The browser took the picture of the game away (WebGL context lost).');
		pause();
		say(LOST_NOTE);
		wait();
		timer = setTimer(() => { timer = null; told = true; showEnd(END_TITLE, END_TEXT); }, grace);
	});
	canvas.addEventListener('webglcontextrestored', () => {
		if (ended) return;
		lost = false;
		wait();
		log('The browser gave the picture back: the renderer starts again.');
		// (the note says it is waiting for the picture: it is taken down, not left for the rest of its time)
		unsay(LOST_NOTE);
		if (told) { told = false; hideEnd(); }
		// (an engine that is still starting takes no command: it is asked once it is up)
		if (up()) restart(); else owed = true;
	});

	return {
		get lost() { return lost; },
		started() {
			if (ended) return;
			if (lost) pause();
			else if (owed) { owed = false; restart(); }
		},
		stop() { ended = true; wait(); }
	};
}
