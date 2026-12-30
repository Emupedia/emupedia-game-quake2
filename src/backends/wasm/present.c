/*
 * The software renderer's picture on the page's canvas, through WebGL 2 where the
 * browser has it. A canvas keeps the first kind of context it was given for as long
 * as it lives, and the OpenGL ES renderer's is WebGL 2: with the software picture
 * put up through WebGL 2 as well, both renderers share the canvas, and vid_renderer
 * can be changed while the game runs. A browser with no WebGL 2 has no other
 * renderer, and the picture is put on a 2D context.
 *
 * ref_soft is a side module and calls these: they are the main module's, where the
 * canvas is.
 */

#include <emscripten.h>

/* pixels are BGRA, 4 bytes each, the top line first */
EM_JS(void, present_picture, (const void *pixels, int width, int height), {
	var canvas = Module['canvas'];
	var held = Module['softPicture'];
	var gl = canvas.getContext('webgl2', { alpha: false, depth: true, stencil: true, antialias: false, powerPreference: 'high-performance' });

	if (!gl) {
		var flat = canvas.getContext('2d');
		var image = new ImageData(width, height);
		var from = HEAPU8.subarray(pixels, pixels + width * height * 4);
		for (var i = 0; i < from.length; i += 4) {
			image.data[i] = from[i + 2];
			image.data[i + 1] = from[i + 1];
			image.data[i + 2] = from[i];
			image.data[i + 3] = 255;
		}
		if (canvas.width === width && canvas.height === height) {
			flat.putImageData(image, 0, 0);
		} else {
			var whole = new OffscreenCanvas(width, height);
			whole.getContext('2d').putImageData(image, 0, 0);
			flat.imageSmoothingEnabled = false;
			flat.drawImage(whole, 0, 0, canvas.width, canvas.height);
		}
		return;
	}

	if (!held || held.gl !== gl) {
		var program = gl.createProgram();
		[[gl.VERTEX_SHADER, '#version 300 es\nout vec2 at;\nvoid main() { vec2 c = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); at = vec2(c.x, 1.0 - c.y); gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0); }'],
		 [gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float;\nuniform sampler2D picture;\nin vec2 at;\nout vec4 color;\nvoid main() { color = vec4(texture(picture, at).bgr, 1.0); }']].forEach(function (part) {
			var shader = gl.createShader(part[0]);
			gl.shaderSource(shader, part[1]);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		});
		gl.linkProgram(program);
		var texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		[[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (p) {
			gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]);
		});
		held = Module['softPicture'] = { gl: gl, program: program, vertices: gl.createVertexArray(), texture: texture, width: 0, height: 0 };
	}

	/* the other renderer may have left anything set: what this draw depends on is set here */
	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	[gl.DEPTH_TEST, gl.STENCIL_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST].forEach(function (what) { gl.disable(what); });
	gl.colorMask(true, true, true, true);
	gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
	gl.useProgram(held.program);
	gl.bindVertexArray(held.vertices);
	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, held.texture);
	gl.bindSampler(0, null);
	gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
	[[gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false]].forEach(function (p) {
		gl.pixelStorei(p[0], p[1]);
	});
	if (held.width !== width || held.height !== height) {
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		held.width = width;
		held.height = height;
	}
	gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, HEAPU8, pixels);
	gl.drawArrays(gl.TRIANGLES, 0, 3);
	gl.bindVertexArray(null);
	gl.useProgram(null);
	gl.bindTexture(gl.TEXTURE_2D, null);
});

/* what is kept for drawing is let go: the software renderer is going, or starting over (after a lost context, too) */
EM_JS(void, forget_picture, (void), {
	var held = Module['softPicture'];
	if (held) {
		held.gl.deleteProgram(held.program);
		held.gl.deleteVertexArray(held.vertices);
		held.gl.deleteTexture(held.texture);
		Module['softPicture'] = null;
	}
});

/* Whether the browser has taken the canvas's context away (web/picture-loss.js): no renderer can be started on it until it is given back. A browser with no WebGL 2 draws on
   a 2D context, which is not asked. */
EM_JS(int, picture_lost, (void), {
	var gl = Module['canvas'].getContext('webgl2');
	return gl && gl.isContextLost() ? 1 : 0;
});

int Wasm_PictureLost(void)
{
	return picture_lost();
}

EMSCRIPTEN_KEEPALIVE void Wasm_PresentPicture(const void *pixels, int width, int height)
{
	present_picture(pixels, width, height);
}

EMSCRIPTEN_KEEPALIVE void Wasm_ForgetPicture(void)
{
	forget_picture();
}

/* The size of the canvas's drawing buffer, which SDL gives the window's. */
EMSCRIPTEN_KEEPALIVE void Wasm_PictureSize(int *width, int *height)
{
	*width = EM_ASM_INT({ return Module['canvas'].width; });
	*height = EM_ASM_INT({ return Module['canvas'].height; });
}
