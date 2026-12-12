// The lettering of the tags is laid out and anti-aliased by PhotoCraft, an image editor that has a command line (photocraft-cli, Learning Machines): its `serve` command takes JSON lines on its
// standard input, one start for any number of renders. Only a name that masks.json has no coverage for yet needs it; the coverage that it makes is kept there (tag-maker.mjs, keepMask), and
// every other run of the maker works from the file.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodePng } from '../make-menu-art.mjs';
import { HEIGHT, keepMask, WIDE } from './tag-maker.mjs';

/** A PhotoCraft that serves renders: { call(method, params), exec(command, params), close() }. It may read and write under `folder` and nowhere else. */
export function openSession(cli, folder) {
	const child = spawn(cli, ['serve', '--automation-read-root', folder, '--automation-write-root', folder], { stdio: ['pipe', 'pipe', 'inherit'] });
	let buffered = '', id = 0;
	const waiting = new Map();
	child.on('error', (error) => { for (const { reject } of waiting.values()) reject(error); });
	child.stdout.on('data', (chunk) => {
		buffered += chunk;
		let end;
		while ((end = buffered.indexOf('\n')) >= 0) {
			const line = buffered.slice(0, end);
			buffered = buffered.slice(end + 1);
			if (!line.trim()) continue;
			let message;
			try { message = JSON.parse(line); } catch { continue; }
			const answer = waiting.get(message.id);
			if (!answer) continue;
			waiting.delete(message.id);
			if (message.ok) answer.resolve(message.result);
			else answer.reject(new Error(`${answer.method}: ${JSON.stringify(message.error ?? message).slice(0, 600)}`));
		}
	});
	const call = (method, params = {}) => new Promise((resolve, reject) => {
		const n = ++id;
		waiting.set(n, { method, resolve, reject });
		child.stdin.write(`${JSON.stringify({ id: n, method, params })}\n`);
	});
	return {
		call,
		exec: (command, params = {}) => call('engine.execute', { command, params }),
		close: async () => {
			child.stdin.end();
			await new Promise((resolve) => { child.once('exit', resolve); setTimeout(() => { child.kill(); resolve(); }, 2000); });
		}
	};
}

/**
 * The coverage of the lettering of a name (a Courier New Bold at the size, step and place that the networks were taught on, `model`: size, tracking, x0, y0), as keepMask makes it from the picture
 * PhotoCraft draws: white letters on black, the way PhotoCraft anti-aliases them by default.
 */
export async function renderMask(cli, model, texts) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tag-masks-')), session = openSession(cli, folder.replaceAll('\\', '/')), masks = {};
	try {
		for (const text of texts) {
			const file = path.join(folder, 'mask.png').replaceAll('\\', '/');
			await session.call('doc.new', { width: WIDE, height: HEIGHT, background: 'black' });
			await session.exec('type.create', { x: model.x0, y: model.y0, text, font: 'Courier New', fontStyle: 'Bold', size: model.size, color: '#ffffff', tracking: model.tracking, name: 't' });
			await session.call('doc.save', { path: file });
			await session.call('doc.close', {});
			const { width, height, rgba } = decodePng(fs.readFileSync(file)), bytes = Buffer.alloc(WIDE * HEIGHT);
			if (width !== WIDE || height !== HEIGHT) throw new Error(`PhotoCraft drew ${width} by ${height} for ${text}, not ${WIDE} by ${HEIGHT}`);
			for (let i = 0; i < bytes.length; i++) bytes[i] = rgba[i * 4];
			masks[text] = keepMask(bytes);
		}
	} finally {
		await session.close();
		fs.rmSync(folder, { recursive: true, force: true });
	}
	return masks;
}
