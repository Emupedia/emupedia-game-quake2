// The edges of the game's pictures (the tags and the plaque of its main menu, the cursor, the characters) when the OpenGL ES renderer shows them larger than they are drawn, as the menus are in any
// window that is not a whole number of times 320 by 240: they had hard stairs along a curve (the 2D shader cut the picture where its alpha was 0.666), and a line of the wrong colour along the top and
// left (a picture was wrapped round, so that the filter at its top edge mixed in its bottom row: the tags are dark at the top and have a bright rim at the bottom, the plaque is darkest in its first
// column). The source of the renderer is read as text and the shader's arithmetic is worked out here; that the engine then draws the edges so is looked at in a browser by tools/page-check.mjs ("the
// top edge of a tag").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const gl3 = (file) => fs.readFileSync(fileURLToPath(new URL(`../../src/client/refresh/gl3/${file}`, import.meta.url)), 'utf8');
const shaders = gl3('gl3_shaders.c'), draw = gl3('gl3_draw.c'), image = gl3('gl3_image.c');
/** the body of the C function `name` (from its name at the start of a line to the closing brace at the start of one) */
const functionOf = (text, name) => {
	const at = text.search(new RegExp(`^${name}\\(`, 'm'));
	assert.ok(at >= 0, `${name} is in the source`);
	return text.slice(at, text.indexOf('\n}\n', at));
};
const fragment2D = (() => {
	const from = shaders.indexOf('fragmentSrc2D = MULTILINE_STRING(');
	assert.ok(from >= 0, 'the 2D fragment shader is there');
	return shaders.slice(from, shaders.indexOf('fragmentSrc2Dpostprocess', from));
})();

// ---- the shader: the cut of a picture is one screen pixel wide
const FLOOR = Number(/max\(fwidth\(texel\.a\), ([\d.]+)\)/.exec(fragment2D)?.[1]);
const CUT = /clamp\(\(texel\.a - ([\d.]+)\) \/ edge \+ ([\d.]+), 0\.0, 1\.0\)/.exec(fragment2D);
const coverage = (alpha, fwidth) => Math.min(Math.max((alpha - Number(CUT[1])) / Math.max(fwidth, FLOOR) + Number(CUT[2]), 0), 1);

test('the 2D shader gives the edge of a picture a coverage that is blended, in place of cutting it where the alpha is 0.666', () => {
	assert.ok(!/texel\.a\s*<=\s*0\.666/.test(fragment2D), 'no cut of the filtered alpha at one level');
	assert.ok(FLOOR > 0 && CUT, 'the coverage is made of fwidth of the alpha, with a floor, round the level where the alpha is half');
	assert.equal(Number(CUT[1]), 0.5, 'a picture is cut where the filtered alpha is half: the middle of the step from a pixel of the picture to one that is not');
	assert.equal(Number(CUT[2]), 0.5, 'and the coverage is half there');
	assert.match(fragment2D, /if\(coverage <= 0\.0\)\s*discard;/, 'what is not covered is not drawn');
	assert.match(fragment2D, /outColor\.a = coverage;/, 'what the shader writes as alpha is the coverage');
});

test('a straight edge shown larger than it is drawn is one pixel wide, at the place the picture has it, and the inside of the picture is as it was', () => {
	assert.equal(coverage(1, 0), 1, 'inside the picture (alpha 1, nothing changing) it is covered');
	assert.equal(coverage(0, 0), 0, 'outside it is not');
	assert.equal(coverage(1, 0.2), 1);
	// A step in the picture: its pixels are 0 left of the place u = 0 and 1 right of it (u in the picture's pixels; the centre of pixel i is i + 0.5). The filter makes the alpha 0 at u = -0.5 and 1 at
	// u = 0.5, and 0.5 at the step. The screen has the step at x = offset, and the pixel p is sampled at its centre, x = p + 0.5, which is u = (x - offset) / scale; fwidth, the change of the alpha from
	// one screen pixel to the next, is 1 / scale.
	for (const scale of [1, 1.25, 1.5, 1.875, 2, 2.5, 3.5, 3.84, 7]) {
		for (const offset of [0, 0.13, 0.31, 0.5, 0.77]) {
			const ramp = [];
			for (let pixel = -12; pixel < 12; pixel++) {
				const alpha = Math.min(Math.max((pixel + 0.5 - offset) / scale + 0.5, 0), 1);
				ramp.push(coverage(alpha, 1 / scale));
			}
			const partial = ramp.filter((c) => c > 0 && c < 1).length;
			assert.ok(ramp.every((c, i) => i === 0 || c >= ramp[i - 1] - 1e-12), "scale " + scale + ", offset " + offset + ": from not covered to covered, never back");
			assert.ok(partial <= 2, "scale " + scale + ", offset " + offset + ": " + partial + " pixels are partly covered (a hard cut has none, a stair shows as steps)");
			// the covered length of the 24 pixels is what is right of the step: 12 - offset, to 0.15 of a pixel (the ramp is sampled at the centres of pixels)
			const covered = ramp.reduce((sum, c) => sum + c, 0);
			assert.ok(Math.abs(covered - (12 - offset)) < 0.15, "scale " + scale + ", offset " + offset + ": the edge is where the picture has it, " + covered.toFixed(3) + " of " + (12 - offset).toFixed(3) + " pixels are covered");
		}
	}
});

// ---- the draw: blended, with the alpha of the screen left as it is
test('a picture is drawn blended by its coverage, and the alpha of the framebuffer is left as it was', () => {
	const body = functionOf(draw, 'drawTexturedRectangle');
	const enable = body.indexOf('glEnable(GL_BLEND)'), separate = body.indexOf('glBlendFuncSeparate(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA, GL_ZERO, GL_ONE)'), arrays = body.indexOf('glDrawArrays'), off = body.indexOf('glDisable(GL_BLEND)');
	assert.ok(enable >= 0 && enable < separate && separate < arrays && arrays < off, 'blend on, the colour blended by the coverage and the alpha kept, then the draw, then blend off');
	assert.ok(body.slice(arrays, off).includes('glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA)'), 'and the blend function the rest of the renderer expects (gl3_misc.c) is back');
});

// ---- the wrapping: a picture does not go round
test('a picture is clamped to its edges, so that the filter at its top and left edges does not take in its bottom row and its right column; the tiled picture is the one that repeats', () => {
	const load = functionOf(image, 'GL3_LoadPic');
	const clamp = /if \(image->type == it_pic\)\s*\{\s*glTexParameteri\(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE\);\s*glTexParameteri\(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE\);\s*\}/.exec(load);
	assert.ok(clamp, 'a picture (it_pic) is clamped in both directions when it is loaded');
	assert.ok(load.indexOf('GL3_Bind(texNum)') >= 0 && load.indexOf('GL3_Bind(texNum)') < clamp.index, 'to the texture that is bound, and after it is uploaded');
	const tile = functionOf(draw, 'GL3_Draw_TileClear');
	const repeat = tile.indexOf('GL_TEXTURE_WRAP_S, GL_REPEAT'), rectangle = tile.indexOf('drawTexturedRectangle'), back = tile.indexOf('GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE');
	assert.ok(repeat >= 0 && repeat < rectangle && rectangle < back, 'the picture that tiles the border round a smaller view repeats while it is drawn, and is clamped again after');
	assert.ok(tile.includes('GL_TEXTURE_WRAP_T, GL_REPEAT') && tile.includes('GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE'), 'in both directions');
});
