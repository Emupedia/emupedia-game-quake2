// The size the engine draws at. It draws at the size of its window, r_customwidth by r_customheight with r_mode -1, and takes a new one in a restart of its renderer (vid_restart: a moment of black,
// the level's pictures loaded again). So a size is asked for once it has stayed the same for a moment, and not at all when the engine has it already.
//
// Two things ask: the shell, for the Scale and the Aspect ratio the player chose (ask), and the window, whose changes the shell does not pass on while the choice is Full and Stretch to fill, the
// engine of Half-Life following its window itself (follow). Once the shell has asked, it asks at every change of the window, and follow has nothing to do.

/** command(text): types a console line into the engine; up(): whether the engine can be told (it is up and has not been stopped); dpr(): the device pixel ratio now; delay: the quiet, in ms, before a size is asked for. */
export function createDrawSize({ command, up = () => true, dpr = () => globalThis.devicePixelRatio || 1, delay = 300, setTimer = setTimeout, clearTimer = clearTimeout }) {
	let drawn = null;                                      // [width, height]: what the engine draws at, or has been told to
	let asked = false;                                     // the shell has asked
	let wanted = null;                                     // [width, height] in CSS pixels, as the shell last asked
	let timer = 0;

	// the engine draws at device resolution: a size in CSS pixels times the device pixel ratio, cut to whole pixels (what the shell's Scale labels say: picture-size.js, pictureResolution)
	const device = (width, height) => [Math.max(1, Math.floor(width * dpr() + 1e-9)), Math.max(1, Math.floor(height * dpr() + 1e-9))];
	const soon = (fn) => { clearTimer(timer); timer = setTimer(fn, delay); };
	function drawAt([width, height]) {
		if (!up() || (drawn && drawn[0] === width && drawn[1] === height)) return;
		drawn = [width, height];
		command('r_mode -1');
		command(`r_customwidth ${width}`);
		command(`r_customheight ${height}`);
		command('vid_restart');
	}

	return {
		device,
		/** The engine is started at this size (CSS pixels): it is on its command line, so there is nothing to ask for. Returns the size in pixels. */
		starts(width, height) { return (drawn = device(width, height)); },
		/** The shell asks for a size, in CSS pixels. */
		ask(width, height) {
			asked = true;
			wanted = [width, height];
			soon(() => drawAt(device(...wanted)));
		},
		/** The window changed. box() is the size of its frame now, in CSS pixels (0 while it is hidden). */
		follow(box) {
			if (asked) return;
			soon(() => {
				const [width, height] = box();
				if (!asked && width && height) drawAt(device(width, height));
			});
		},
		/** The device pixel ratio changed (the window went to another screen, the page was zoomed): the same CSS size is a different number of pixels. */
		repixel(box) {
			soon(() => {
				const [width, height] = asked ? wanted : box();
				if (width && height) drawAt(device(width, height));
			});
		},
		get drawn() { return drawn; },
		get asked() { return asked; }
	};
}
