// What the batching harness (../batch-check.mjs) decides, without a browser. The functions on pictures and triangles are also put into the page as their own text (probe.mjs), so they use nothing but
// each other.

/** Two pictures as RGBA bytes: how many pixels differ, the largest difference of a channel, and the box round them [left, top, right, bottom] (rows as the bytes have them). */
export function comparePixels(a, b, width) {
	if (a.length !== b.length) {
		const pixels = Math.max(a.length, b.length) / 4;
		return { pixels, most: 255, box: [0, 0, width - 1, Math.ceil(pixels / width) - 1] };
	}
	let pixels = 0, most = 0, left = Infinity, top = Infinity, right = -1, bottom = -1;
	for (let i = 0; i < a.length; i += 4) {
		const by = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
		if (!by) continue;
		const x = (i / 4) % width, y = Math.floor(i / 4 / width);
		pixels++;
		if (by > most) most = by;
		if (x < left) left = x;
		if (x > right) right = x;
		if (y < top) top = y;
		if (y > bottom) bottom = y;
	}
	return { pixels, most, box: pixels ? [left, top, right, bottom] : null };
}

/** A picture with nothing in it: black, or so near that a difference could not be seen in it. */
export function isBlank(picture) {
	for (let i = 0; i < picture.length; i += 4) if (picture[i] > 8 || picture[i + 1] > 8 || picture[i + 2] > 8) return false;
	return true;
}

/** A view drawn face by face, in batches, and face by face again. */
export function judge(first, batched, again, width) {
	const steady = comparePixels(first, again, width), difference = comparePixels(first, batched, width);
	// (a picture that would not hold still is as far off as the worst of the two)
	if (steady.pixels) return { verdict: 'unstable', difference: { pixels: Math.max(steady.pixels, difference.pixels), most: Math.max(steady.most, difference.most), box: steady.box } };
	if (difference.pixels) return { verdict: 'regression', difference };
	return { verdict: isBlank(first) ? 'blank' : 'same', difference };
}

/**
 * What a view says when the world's triangles are weighed too: `drawn` is what the card was handed face by face, in batches and face by face again (every triangle with its vertices, textures, light and
 * uniforms). Other triangles in batches are a fault even where no pixel shows it. With the same triangles all three times, a few pixels a shade off are the card's own rounding, whether it is between the
 * two ways or between face by face and itself.
 */
export function weigh({ verdict, difference }, [first, batched, again]) {
	if (first !== again) return 'unstable';
	if (batched !== first) return 'regression';
	const shade = difference.most <= 2 && difference.pixels <= 64;
	return shade && (verdict === 'regression' || verdict === 'unstable') ? 'rounding' : verdict;
}

/**
 * A recorded game of several players, made a single player's in the bytes of the pak that holds it: the engine takes the pause off again every frame while the recording says there are more (configstring
 * 30, CL_FixCvarCheats in src/client/cl_main.c), so nothing in it would hold still. Gives what it declared, or null if there was nothing to change.
 */
export function declareOnePlayer(pak, name) {
	const long = (at) => pak[at] | (pak[at + 1] << 8) | (pak[at + 2] << 16) | (pak[at + 3] << 24);
	let declared = null;
	for (let entry = long(4), end = entry + long(8); entry < end; entry += 64) {
		let held = '';
		for (let i = 0; i < 56 && pak[entry + i]; i++) held += String.fromCharCode(pak[entry + i]);
		if (held.toLowerCase() !== name) continue;
		for (let at = long(entry + 56), to = at + long(entry + 60); at + 4 < to; at++) {
			// svc_configstring, CS_MAXCLIENTS, one digit of 2 to 9, the end of the string (the same length, so that nothing after it moves)
			if (pak[at] !== 13 || pak[at + 1] !== 30 || pak[at + 2] || pak[at + 3] < 0x32 || pak[at + 3] > 0x39 || pak[at + 4]) continue;
			declared ??= String.fromCharCode(pak[at + 3]);
			pak[at + 3] = 0x31;
		}
	}
	return declared;
}

/** The shader programs, in the order createShaders (src/client/refresh/gl3/gl3_shaders.c) makes them. */
export const PROGRAMS = ['2d', '2d color', 'post process', 'post process under water', 'lightmapped', 'translucent', 'color', 'water', 'flowing', 'translucent flowing', 'sky', 'sprite', 'sprite alpha', 'model', 'model color', 'particles'];
export const programName = (made) => PROGRAMS[made % PROGRAMS.length];

/** What was seen of a view's calls: that of the batches, but what parts two faces as face by face had it (a batching fault can hide that in the batches, and it is what says the fault was put to the test). */
export const seenOf = (single, batched) => ({ ...batched, programsUnderOneTexture: single.programsUnderOneTexture, lightmapPages: single.lightmapPages });

// (a batch that is drawn because the next face does not fit holds all but a face of the 4096 vertices)
const FULL = 4000;

/** What a picture had in it that batching has to get right, from what was seen of the calls that drew it. */
export function coverageOf({ programs, dynamicLights, styledLights, largestBatch, brushModel, programsUnderOneTexture, lightmapPages }) {
	const had = ['lightmapped', 'water', 'flowing', 'translucent', 'translucent flowing', 'sky'].filter((name) => programs[name] > 0);
	if (dynamicLights > 0) had.push('dynamic light');
	if (styledLights > 0) had.push('flickering light');
	if (largestBatch >= FULL) had.push('full batch');
	if (brushModel) had.push('brush model');
	if (programsUnderOneTexture) had.push('one texture, two programs');
	if (lightmapPages > 1) had.push('two lightmap pages');
	return had;
}
