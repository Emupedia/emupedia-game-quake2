// The game's own settings of its Options and Joystick screens that are about steering, as rows of Mouse controls, Keyboard controls and Gamepad controls in the game bar (Controls), on the same cvars
// that the game's screens write, so that the two agree: a change types a console line and has the engine keep its config (save), and the rows read what the engine has when the panel is drawn.

// the ranges and starts of the game's own screens (src/client/menu/menu.c); where this port starts otherwise (wasm.cfg), the start is this port's
export const SENSITIVITY = { min: 0, max: 11, step: 0.1, dflt: 6 };
const PITCH = 0.022;                                                      // (m_pitch of the engine: a negative one reverses the mouse)

// the game's own Video screen (src/client/menu/videomenu.c): brightness is vid_gamma, from 0.1 to 2, and this port starts it at 1.6 (wasm/baseq2/wasm.cfg); color intensity is gl3_intensity (this
// port starts it at 2) and overbrights gl3_overbrightbits (1.3), both from 0.1 to 5; the sliders of the game bar are the same cvars, so that the two agree
export const BRIGHTNESS = { min: 0.1, max: 2, dflt: 1.6 };
export const INTENSITY = { min: 0.1, max: 5, step: 0.1, dflt: 2 };
export const OVERBRIGHTS = { min: 0.1, max: 5, step: 0.1, dflt: 1.3 };
// how much of the picture the 3D view takes (viewsize, src/client/cl_screen.c): the game's sizeup and sizedown keys move it by 10 between 40 and 100, and the engine holds it there
export const VIEW_SIZE = { min: 40, max: 100, step: 10, dflt: 100 };

/** The Brightness of the game bar as the game's own (the `light` of the shell's picture): 0 to 100 on the way from the lowest vid_gamma to the highest. */
export function brightnessLight({ cvar, command, save }) {
	const span = BRIGHTNESS.max - BRIGHTNESS.min;
	return {
		dflt: Math.round((BRIGHTNESS.dflt - BRIGHTNESS.min) / span * 100),
		get: () => {
			const value = cvar('vid_gamma');
			return value === null ? null : Math.round(Math.min(100, Math.max(0, (value - BRIGHTNESS.min) / span * 100)));
		},
		set: (percent) => { command(`vid_gamma ${Math.round((BRIGHTNESS.min + percent / 100 * span) * 100) / 100}`); save(); }
	};
}

const HELP = {
	view: 'How much of the picture the 3D view takes. Smaller leaves a border of the game\'s own tiles round it (the status bar stays) and draws fewer pixels, so it runs faster on a slow computer. The game\'s sizeup and sizedown keys ([ and ] in the game\'s own keys) do the same, 10 at a time.',
	intensity: 'How strong the colors of the textures are, as in the Video options of the game\'s own menu (it goes with the brightness). This page starts at 2, the game itself at 1.5.',
	overbrights: 'How much brighter the lit parts of a level are than the unlit: the multiplier of the lightmaps, as in the Video options of the game\'s own menu. 1.3 is the game\'s own.',
	sensitivity: 'How far the view turns for each movement of the mouse. The game itself starts at 3, this page at 6; a double-click on the slider goes back to that.',
	reverse: 'Move the mouse back to look up (and forward to look down), as a flight stick does.',
	freelook: 'Moving the mouse forward and back looks up and down. Off, it walks forward and back.',
	filter: 'Smooth the mouse movement: each movement is averaged with the one before it.',
	run: 'Walk at the speed of a run, and the Run key walks. The game\'s own Options has the same choice.',
	yaw: 'How fast the right stick turns the view to the sides, in degrees a second.',
	pitch: 'How fast the right stick looks up and down, in degrees a second.',
	invert: 'Push the right stick up to look down, and down to look up.',
	deadzone: 'How far the stick has to move before the game takes it as moved: a stick that drifts needs more.',
	expo: 'How the stick answers as it moves: 1 is in proportion, more is gentle near the middle and quick at the edge.',
	forward: 'How much of its speed a stick gives to walking forward and back.',
	side: 'How much of its speed a stick gives to stepping to the sides.',
	rumble: 'How strong the gamepad\'s vibration is. 0 is none.'
};

/**
 * engine: { cvar(name) (the number a cvar has now, null where the engine has none or is not up: the row shows the game's own start), command(text), save() }.
 * Each function answers what the game's bar takes as `rows(d, ui)`.
 */
export function controlRows({ cvar, command, save }) {
	const toggle = (ui, label, value, help, act) => ({ kind: 'toggle', label, value: value ? 'On' : 'Off', help, act: () => { act(); save(); ui.render(); } });
	const flag = (name, fallback) => { const value = cvar(name); return value === null ? fallback : value !== 0; };
	const range = ({ label, name, min, max, step, dflt, digits = 0, help, magnitude = false }) => ({
		kind: 'range', label, min, max, step, dflt, live: true, help, fmt: (v) => Number(v).toFixed(digits),
		get: () => { const value = cvar(name); return value === null ? dflt : magnitude ? Math.abs(value) : value; },
		set: (v) => {
			const sign = magnitude && (cvar(name) ?? 1) < 0 ? -1 : 1;          // (a sign is the inversion: the slider keeps it)
			command(`${name} ${Math.round(v * sign * 1000) / 1000}`);
			save();
		}
	});

	return {
		// Video: the size of the 3D view, which every renderer has
		view: (d) => {
			d.push({ ...range({ label: 'View size', name: 'viewsize', ...VIEW_SIZE, help: HELP.view }), fmt: (v) => `${Math.round(v)}%` });
			return d;
		},

		// Video: the two sliders of the game's Video screen that the game bar has no row for (its Brightness is the game's own, brightnessLight): WebGL 2 only, the other renderer has neither cvar
		video: (d) => {
			d.push(range({ label: 'Color intensity', name: 'gl3_intensity', ...INTENSITY, digits: 1, help: HELP.intensity }));
			d.push(range({ label: 'Overbrights', name: 'gl3_overbrightbits', ...OVERBRIGHTS, digits: 1, help: HELP.overbrights }));
			return d;
		},

		mouse: (d, ui) => {
			d.push({ ...range({ label: 'Mouse sensitivity', name: 'sensitivity', ...SENSITIVITY, digits: 1, help: HELP.sensitivity }) });
			const pitch = cvar('m_pitch') || PITCH;
			d.push(toggle(ui, 'Reverse mouse', pitch < 0, HELP.reverse, () => command(`m_pitch ${Number((-pitch).toFixed(6))}`)));
			const look = flag('freelook', true);
			d.push(toggle(ui, 'Free look', look, HELP.freelook, () => command(`freelook ${look ? 0 : 1}`)));
			const filter = flag('m_filter', false);
			d.push(toggle(ui, 'Mouse filter', filter, HELP.filter, () => command(`m_filter ${filter ? 0 : 1}`)));
			return d;
		},

		keyboard: (d, ui) => {
			const run = flag('cl_run', true);
			d.push(toggle(ui, 'Always run', run, HELP.run, () => command(`cl_run ${run ? 0 : 1}`)));
			return d;
		},

		gamepad: (d, ui) => {
			d.push({ kind: 'grp', label: 'Looking' });
			d.push(range({ label: 'Yaw speed', name: 'joy_yawspeed', min: 0, max: 720, step: 10, dflt: 160, help: HELP.yaw }));
			d.push(range({ label: 'Pitch speed', name: 'joy_pitchspeed', min: 0, max: 720, step: 10, dflt: 120, help: HELP.pitch, magnitude: true }));
			const inverted = (cvar('joy_pitchspeed') ?? 1) < 0;
			d.push(toggle(ui, 'Invert pitch', inverted, HELP.invert, () => command(`joy_pitchspeed ${-(cvar('joy_pitchspeed') ?? 120)}`)));
			d.push({ kind: 'grp', label: 'Walking' });
			d.push(range({ label: 'Forward sensitivity', name: 'joy_forwardsensitivity', min: 0, max: 2, step: 0.05, dflt: 1, digits: 2, help: HELP.forward }));
			d.push(range({ label: 'Side sensitivity', name: 'joy_sidesensitivity', min: 0, max: 2, step: 0.05, dflt: 1, digits: 2, help: HELP.side }));
			d.push({ kind: 'grp', label: 'Left stick' });
			d.push(range({ label: 'Dead zone', name: 'joy_left_deadzone', min: 0, max: 0.5, step: 0.01, dflt: 0.16, digits: 2, help: HELP.deadzone }));
			d.push(range({ label: 'Response', name: 'joy_left_expo', min: 1, max: 5, step: 0.1, dflt: 2, digits: 1, help: HELP.expo }));
			d.push({ kind: 'grp', label: 'Right stick' });
			d.push(range({ label: 'Dead zone', name: 'joy_right_deadzone', min: 0, max: 0.5, step: 0.01, dflt: 0.16, digits: 2, help: HELP.deadzone }));
			d.push(range({ label: 'Response', name: 'joy_right_expo', min: 1, max: 5, step: 0.1, dflt: 2, digits: 1, help: HELP.expo }));
			d.push({ kind: 'grp', label: 'Feedback' });
			d.push(range({ label: 'Rumble', name: 'joy_haptic_magnitude', min: 0, max: 2, step: 0.1, dflt: 0, digits: 1, help: HELP.rumble }));
			return d;
		}
	};
}
