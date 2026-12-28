// The self-test of the batching harness: the renderer built with one rule of the batching taken out or broken, each of which the harness must report. A harness that passes such a build proves
// nothing about the real one.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GL3 = 'src/client/refresh/gl3';

/** one place in the source and what it becomes */
const change = (file, find, replace) => ({ file: `${GL3}/${file}`, find, replace });

// The maps of the game each fit in one lightmap page of 1024 by 512, so the flush at a change of page never happens: it is tried with pages of 1024 by 192 (no map needs more than three of them, and
// four is the most there can be). That build is also run with nothing broken, which must pass, or what the broken one shows says nothing.
const SMALL_PAGES = change('header/local.h', 'BLOCK_HEIGHT = 512,', 'BLOCK_HEIGHT = 192,');

export const MUTANTS = [
	{ name: 'no draw when a light style changes', changes: [change('gl3_surf.c', '\t\tGL3_FlushBatch();\n\t\tglUniform4fv(', '\t\tglUniform4fv(')] },
	{ name: 'the faces of every light setting but the first are lost', changes: [change('gl3_surf.c', '\t\tchain = rest;\n', '\t\tchain = NULL;\n')] },
	{ name: 'no draw when a uniform block changes', changes: [change('gl3_shaders.c', '{\n\tGL3_FlushBatch();\n\n\tif(gl3state.currentUBO != ubo)', '{\n\tif(gl3state.currentUBO != ubo)')] },
	{ name: 'small lightmap pages, nothing broken', needs: 'two lightmap pages', clean: true, changes: [SMALL_PAGES] },
	{ name: 'no draw when the lightmap changes', needs: 'two lightmap pages', changes: [SMALL_PAGES, change('gl3_image.c', '\tGL3_FlushBatch();\n\tgl3state.currentlightmap = lightmapnum;', '\tgl3state.currentlightmap = lightmapnum;')] },
	{ name: 'no draw when the texture changes', changes: [change('gl3_image.c', '\tGL3_FlushBatch();\n\tgl3state.currenttexture = texnum;', '\tgl3state.currenttexture = texnum;')] },
	{ name: 'no draw when the program changes', needs: 'one texture, two programs', changes: [change('header/local.h', '\t\tGL3_FlushBatch();\n\t\tgl3state.currentShaderProgram', '\t\tgl3state.currentShaderProgram')] },
	{ name: 'a wrong triangle in every polygon', changes: [change('gl3_surf.c', 'batchIndices[batchNumIndices++] = batchNumVerts + i - 1;', 'batchIndices[batchNumIndices++] = batchNumVerts + i - 2;')] },
	{ name: 'the last triangle of every batch is not drawn', changes: [change('gl3_surf.c', 'glDrawElements(GL_TRIANGLES, batchNumIndices,', 'glDrawElements(GL_TRIANGLES, batchNumIndices - 3,')] },
	{ name: 'the light flags do not go with the copy', changes: [change('gl3_surf.c', 'memcpy(batchVerts + batchNumVerts, verts, numVerts * sizeof(gl3_3D_vtx_t));', 'memcpy(batchVerts + batchNumVerts, verts, numVerts * sizeof(gl3_3D_vtx_t));\n\tfor (i = 0; i < numVerts; i++) batchVerts[batchNumVerts + i].lightFlags = 0;')] },
	// (the card is handed the right triangles and paints none of them: only the pictures can show it)
	{ name: 'the batches paint nothing', changes: [change('gl3_surf.c', '\tglDrawElements(GL_TRIANGLES, batchNumIndices,', '\tglDisableVertexAttribArray(GL3_ATTRIB_POSITION);\n\tglDrawElements(GL_TRIANGLES, batchNumIndices,')] },
	// (the fault that no picture shows, and that the speed stage is there for: the batches cost more than the faces did; `speed`: it is that stage that must report it)
	{ name: 'every batch handed over and drawn 32 times', speed: true, changes: [change('gl3_surf.c', '\tglBufferData(GL_ARRAY_BUFFER, batchNumVerts * sizeof(gl3_3D_vtx_t), batchVerts, GL_STREAM_DRAW);\n\tglBufferData(GL_ELEMENT_ARRAY_BUFFER, batchNumIndices * sizeof(GLushort), batchIndices, GL_STREAM_DRAW);\n\tglDrawElements(GL_TRIANGLES, batchNumIndices, GL_UNSIGNED_SHORT, NULL);', 'for (int again = 0; again < 32; again++)\n\t{\n\tglBufferData(GL_ARRAY_BUFFER, batchNumVerts * sizeof(gl3_3D_vtx_t), batchVerts, GL_STREAM_DRAW);\n\tglBufferData(GL_ELEMENT_ARRAY_BUFFER, batchNumIndices * sizeof(GLushort), batchIndices, GL_STREAM_DRAW);\n\tglDrawElements(GL_TRIANGLES, batchNumIndices, GL_UNSIGNED_SHORT, NULL);\n\t}')] },
	{ name: 'a face that does not fit the full buffer is dropped', changes: [change('gl3_surf.c', 'if (batchNumVerts + numVerts > BATCH_MAX_VERTS)\n\t{\n\t\tGL3_FlushBatch();\n\t}', 'if (batchNumVerts + numVerts > BATCH_MAX_VERTS)\n\t{\n\t\treturn;\n\t}')] }
];

/** The source with one of a mutant's changes, whose text must be in it exactly once. */
export function mutate(source, name, { find, replace }) {
	const windows = source.includes('\r\n');
	const text = source.replace(/\r\n/g, '\n');
	const times = text.split(find).length - 1;
	if (times !== 1) throw new Error(`"${name}": its text is in the source ${times} times`);
	const changed = text.replace(find, () => replace);
	return windows ? changed.replace(/\n/g, '\r\n') : changed;
}

/** Builds ref_gles3.wasm with the mutant's changes in a copy of the sources (the working tree is not touched), and gives the file's path. */
export async function buildMutant(root, mutant) {
	const { env, make } = await import('../../emsdk.mjs');
	const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'q2-mutant-'));
	fs.cpSync(path.join(root, 'src'), path.join(copy, 'src'), { recursive: true });
	fs.copyFileSync(path.join(root, 'Makefile'), path.join(copy, 'Makefile'));
	fs.mkdirSync(path.join(copy, 'release'));
	for (const change of mutant.changes) {
		const file = path.join(copy, change.file);
		fs.writeFileSync(file, mutate(fs.readFileSync(file, 'utf8'), mutant.name, change));
	}
	const run = spawnSync(make, [`-j${Math.max(2, Math.floor(os.cpus().length / 2))}`, 'YQ2_OSTYPE=Emscripten', 'YQ2_ARCH=wasm', 'CC=emcc', 'AR=emar', 'release/ref_gles3.wasm'], { cwd: copy, env, encoding: 'utf8' });
	const module = path.join(copy, 'release', 'ref_gles3.wasm');
	const failed = run.status !== 0 || !fs.existsSync(module);
	if (failed) fs.rmSync(copy, { recursive: true, force: true });
	if (failed) throw new Error(`"${mutant.name}" did not build:\n${(run.stdout + run.stderr).slice(-2000)}`);
	return { module, remove: () => fs.rmSync(copy, { recursive: true, force: true }) };
}
