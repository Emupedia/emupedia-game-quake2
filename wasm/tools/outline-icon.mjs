#!/usr/bin/env node
// Traces the outline of an SVG's shape as a line drawing on the 24 by 24 grid of the shell's row icons (emupedia-shell, web/bar.js, ICON): every contour of the shape, flattened, scaled to fit
// the grid and made simpler (--tolerance), as straight lines between the points that matter: the outline with its notches, which is the one the shell has for Quake II. With --smooth=<grid units>
// the small notches go, and the outline is drawn as curves through its points, with a corner kept where it turns by more than --corner degrees (the points of the ring and the prongs).
// Prints the path for the table.
//
//   node wasm/tools/outline-icon.mjs [stuff/icon/Quake2.svg] [--tolerance=0.2] [--width=0.8] [--box=22] [--smooth=0.35 [--corner=70]]
//
// The drawing is only lines: the shell's style sheet gives them their colour and weight, and the path names its own, thinner weight (--width), because the logo's strokes are about as thick
// as the lines that would draw them.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const option = (name, fallback) => Number(args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback);
const file = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(root, 'stuff', 'icon', 'Quake2.svg'));
const tolerance = option('tolerance', 0.2), width = option('width', 0.8), box = option('box', 22), smooth = option('smooth', 0), corner = option('corner', 70);

/** The contours of an SVG path's data, each a list of [x, y] points: lines as they are, curves cut into short lines. */
export function contours(d) {
	const tokens = [...d.matchAll(/([MmLlHhVvCcSsQqZz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/gi)].map((m) => (m[1] ? m[1] : Number(m[2])));
	const out = [];
	let at = 0, current = null, x = 0, y = 0, startX = 0, startY = 0, command = '', lastControl = null;
	const next = () => tokens[at++];
	const cubic = (x0, y0, x1, y1, x2, y2, x3, y3) => {
		for (let i = 1; i <= 8; i++) {
			const t = i / 8, u = 1 - t;
			current.push([u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3]);
		}
	};
	while (at < tokens.length) {
		if (typeof tokens[at] === 'string') command = next();
		const rel = command === command.toLowerCase();
		const add = (px, py) => [rel ? x + px : px, rel ? y + py : py];
		switch (command.toUpperCase()) {
			case 'M': { [x, y] = add(next(), next()); startX = x; startY = y; current = [[x, y]]; out.push(current); command = rel ? 'l' : 'L'; break; }
			case 'L': { [x, y] = add(next(), next()); current.push([x, y]); break; }
			case 'H': { x = rel ? x + next() : next(); current.push([x, y]); break; }
			case 'V': { y = rel ? y + next() : next(); current.push([x, y]); break; }
			case 'C': { const [x1, y1] = add(next(), next()), [x2, y2] = add(next(), next()), [x3, y3] = add(next(), next()); cubic(x, y, x1, y1, x2, y2, x3, y3); lastControl = [x2, y2]; x = x3; y = y3; break; }
			case 'S': { const [x1, y1] = lastControl ? [2 * x - lastControl[0], 2 * y - lastControl[1]] : [x, y], [x2, y2] = add(next(), next()), [x3, y3] = add(next(), next()); cubic(x, y, x1, y1, x2, y2, x3, y3); lastControl = [x2, y2]; x = x3; y = y3; break; }
			case 'Q': { const [qx, qy] = add(next(), next()), [x3, y3] = add(next(), next()); cubic(x, y, x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x3 + 2 / 3 * (qx - x3), y3 + 2 / 3 * (qy - y3), x3, y3); x = x3; y = y3; break; }
			case 'Z': { x = startX; y = startY; command = ''; break; }
			default: throw new Error(`the path has a '${command}' that this does not read`);
		}
		if (!'Cc Ss'.includes(command)) lastControl = null;
	}
	return out.filter((c) => c.length > 2);
}

const distance = (p, a, b) => {
	const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
	if (!length) return Math.hypot(p[0] - a[0], p[1] - a[1]);
	const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
	return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};
// Douglas and Peucker: the points that matter, within the tolerance of the line they stand for
function simplifyChain(points, tol) {
	if (points.length < 3) return points;
	let worst = 0, at = 0;
	for (let i = 1; i < points.length - 1; i++) { const d = distance(points[i], points[0], points[points.length - 1]); if (d > worst) { worst = d; at = i; } }
	if (worst <= tol) return [points[0], points[points.length - 1]];
	return [...simplifyChain(points.slice(0, at + 1), tol).slice(0, -1), ...simplifyChain(points.slice(at), tol)];
}
/** A closed contour with fewer points: cut at the point farthest from the first, and each half simplified. */
export function simplifyClosed(points, tol) {
	let far = 0, best = 0;
	points.forEach((p, i) => { const d = Math.hypot(p[0] - points[0][0], p[1] - points[0][1]); if (d > best) { best = d; far = i; } });
	const a = simplifyChain(points.slice(0, far + 1), tol), b = simplifyChain([...points.slice(far), points[0]], tol);
	return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** A closed contour with its points an equal step apart along it. */
function resample(points, step) {
	const n = points.length, lengths = [0];
	for (let i = 0; i < n; i++) lengths.push(lengths[i] + Math.hypot(points[(i + 1) % n][0] - points[i][0], points[(i + 1) % n][1] - points[i][1]));
	const total = lengths[n], count = Math.max(8, Math.round(total / step)), out = [];
	let at = 0;
	for (let k = 0; k < count; k++) {
		const target = (k / count) * total;
		while (lengths[at + 1] < target) at++;
		const t = (target - lengths[at]) / ((lengths[at + 1] - lengths[at]) || 1), a = points[at], b = points[(at + 1) % n];
		out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
	}
	return out;
}

/** The points of a closed contour, a `step` apart, each averaged with its neighbours, the nearer the more (a Gaussian of `sigma` grid units): what is smaller than that goes. */
function smoothed(points, sigma, step) {
	if (sigma <= 0) return points;
	const n = points.length, s = sigma / step, radius = Math.ceil(3 * s), weights = [];
	for (let k = -radius; k <= radius; k++) weights.push(Math.exp(-(k * k) / (2 * s * s)));
	const sum = weights.reduce((a, b) => a + b, 0);
	return points.map((_, i) => {
		let x = 0, y = 0;
		for (let k = -radius; k <= radius; k++) { const p = points[(i + k + n * 10) % n]; x += p[0] * weights[k + radius]; y += p[1] * weights[k + radius]; }
		return [x / sum, y / sum];
	});
}

/** A path of curves along a closed polygon: the curve goes through the middle of each side and is drawn toward each point (so it is smooth there), except at a point where the outline turns by
 * more than `cornerDegrees`, which is kept as it is. */
function curves(points, cornerDegrees) {
	const n = points.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], f = (p) => `${round(p[0])} ${round(p[1])}`;
	const sharp = points.map((p, i) => {
		const a = points[(i + n - 1) % n], b = points[(i + 1) % n], v = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]];
		const cos = (v[0] * w[0] + v[1] * w[1]) / ((Math.hypot(...v) * Math.hypot(...w)) || 1);
		return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI > cornerDegrees;
	});
	let d = `M${f(mid(points[n - 1], points[0]))}`;
	points.forEach((p, i) => { const m = mid(p, points[(i + 1) % n]); d += sharp[i] ? `L${f(p)}L${f(m)}` : `Q${f(p)} ${f(m)}`; });
	return `${d}z`;
}

const svg = fs.readFileSync(file, 'utf8');
const shapes = [...svg.matchAll(/<path\b[^>]*?\bd="([^"]+)"/g)].flatMap((m) => contours(m[1]));
if (!shapes.length) throw new Error(`no path in ${file}`);
const flat = shapes.flat();
const minX = Math.min(...flat.map((p) => p[0])), maxX = Math.max(...flat.map((p) => p[0])), minY = Math.min(...flat.map((p) => p[1])), maxY = Math.max(...flat.map((p) => p[1]));
const scale = box / Math.max(maxX - minX, maxY - minY);
const place = ([px, py]) => [(px - minX) * scale + (24 - (maxX - minX) * scale) / 2, (py - minY) * scale + (24 - (maxY - minY) * scale) / 2];
const round = (n) => String(Math.round(n * 10) / 10);
const STEP = 0.1;
const traced = (c) => (smooth > 0 ? smoothed(resample(c.map(place), STEP), smooth, STEP) : c.map(place));
const kept = shapes.map((c) => simplifyClosed(traced(c), tolerance)).filter((c) => c.length > 2);
const data = kept.map((c) => (smooth > 0 ? curves(c, corner) : `M${c.map((p) => `${round(p[0])} ${round(p[1])}`).join('L')}z`)).join('');
console.error(`${shapes.length} contours, ${flat.length} points, ${kept.flat().length} kept${smooth > 0 ? ` after smoothing by ${smooth}` : ''} at a tolerance of ${tolerance}, ${data.length} characters`);
console.log(`<path stroke-width="${width}" d="${data}"/>`);
