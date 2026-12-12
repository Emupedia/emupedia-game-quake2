// The small network that cuts the lettering into a plate, and how it is taught (train-nets.mjs): the input is the coverage of the lettering in the patch of (2 x patch + 1) squared pixels round a pixel
// (tag-maker.mjs, patchOf; only the part of it that is not clear is given, as places and amounts), two hidden layers of 48 and 24 units with a ReLU each, and one output: the change, in grey levels
// divided by SCALE, that the game's picture has at that pixel from its plain plate. Taught by Adam on a Huber loss (a quadratic below `huber`, a line above it, in units of SCALE grey levels) with a
// cosine step and a little weight decay, in batches of 128, from a seeded random start: the same samples and settings give the same weights every time.

export const SCALE = 40;
const BATCH = 128;
export const DEFAULTS = { hidden: [48, 24], epochs: 60, huber: 3, decay: 1e-4, seed: 20261212 };

/** A generator of numbers from 0 up to 1 (a linear congruential one) and of normal ones, the same for the same seed. */
function randomFrom(seed) {
	let state = seed;
	const rnd = () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
	const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
	return { rnd, gauss };
}

function initial(inputs, [H1, H2], gauss) {
	const W1 = new Float32Array(inputs * H1), b1 = new Float32Array(H1), W2 = new Float32Array(H1 * H2), b2 = new Float32Array(H2), W3 = new Float32Array(H2), b3 = new Float32Array(1);
	for (let i = 0; i < W1.length; i++) W1[i] = gauss() * Math.sqrt(2 / 20);
	for (let i = 0; i < W2.length; i++) W2[i] = gauss() * Math.sqrt(2 / H1);
	for (let i = 0; i < W3.length; i++) W3[i] = gauss() * Math.sqrt(1 / H2);
	b1.fill(0.01);
	return { W1, b1, W2, b2, W3, b3, H1, H2 };
}

/** The output of the network for a sample ({ idx, val }), in units of SCALE grey levels; `buf` is { h1, h2 }, the room for the hidden layers. */
export function forward(net, { idx, val }, buf) {
	const { W1, b1, W2, b2, W3, b3, H1, H2 } = net, { h1, h2 } = buf;
	for (let j = 0; j < H1; j++) h1[j] = b1[j];
	for (let a = 0; a < idx.length; a++) { const o = idx[a] * H1, v = val[a]; for (let j = 0; j < H1; j++) h1[j] += W1[o + j] * v; }
	for (let j = 0; j < H1; j++) if (h1[j] < 0) h1[j] = 0;
	for (let j = 0; j < H2; j++) { let v = b2[j]; for (let i = 0; i < H1; i++) v += h1[i] * W2[i * H2 + j]; h2[j] = v > 0 ? v : 0; }
	let y = b3[0];
	for (let j = 0; j < H2; j++) y += h2[j] * W3[j];
	return y;
}

const bufferOf = (net) => ({ h1: new Float32Array(net.H1), h2: new Float32Array(net.H2) });

/** The mean of the differences, in grey levels, between what the network says and what the samples (`t`, in grey levels) are. */
export function meanError(net, samples) {
	const buf = bufferOf(net);
	let e = 0;
	for (const sample of samples) e += Math.abs(forward(net, sample, buf) * SCALE - sample.t);
	return e / samples.length;
}

/**
 * A network taught on samples { idx, val, t } (the patch as patchOf gives it, and the change in grey levels that the game's picture has there), `patch` the half-side of the patch it is for.
 * onEpoch(n, epochs) is called after each epoch. Returns the network; netToModel makes the file of it.
 */
export function train(samples, patch, { hidden = DEFAULTS.hidden, epochs = DEFAULTS.epochs, huber = DEFAULTS.huber, decay = DEFAULTS.decay, seed = DEFAULTS.seed, onEpoch = () => {} } = {}) {
	const { rnd, gauss } = randomFrom(seed), net = initial((2 * patch + 1) ** 2, hidden, gauss), { W2, W3, H1, H2 } = net, buf = bufferOf(net);
	const params = [net.W1, net.b1, net.W2, net.b2, net.W3, net.b3], m1 = params.map((p) => new Float32Array(p.length)), m2 = params.map((p) => new Float32Array(p.length)), grads = params.map((p) => new Float32Array(p.length));
	const order = Array.from({ length: samples.length }, (_, i) => i);
	let step = 0;
	for (let epoch = 0; epoch < epochs; epoch++) {
		for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
		const lr = 3e-3 * (0.5 * (1 + Math.cos(Math.PI * epoch / epochs)) * 0.9 + 0.1);
		for (let from = 0; from < order.length; from += BATCH) {
			for (const g of grads) g.fill(0);
			const [gW1, gb1, gW2, gb2, gW3, gb3] = grads, count = Math.min(BATCH, order.length - from);
			for (let n = 0; n < count; n++) {
				const sample = samples[order[from + n]], y = forward(net, sample, buf), error = y - sample.t / SCALE, d = Math.abs(error) < huber ? error : huber * Math.sign(error);
				const dy = d / count, { h1, h2 } = buf;
				gb3[0] += dy;
				const dh2 = new Float32Array(H2);
				for (let j = 0; j < H2; j++) { gW3[j] += dy * h2[j]; dh2[j] = h2[j] > 0 ? dy * W3[j] : 0; gb2[j] += dh2[j]; }
				const dh1 = new Float32Array(H1);
				for (let i = 0; i < H1; i++) {
					if (h1[i] <= 0) continue;
					let v = 0;
					for (let j = 0; j < H2; j++) { gW2[i * H2 + j] += h1[i] * dh2[j]; v += W2[i * H2 + j] * dh2[j]; }
					dh1[i] = v;
					gb1[i] += v;
				}
				for (let a = 0; a < sample.idx.length; a++) { const o = sample.idx[a] * H1, v = sample.val[a]; for (let j = 0; j < H1; j++) gW1[o + j] += dh1[j] * v; }
			}
			step++;
			const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step;
			params.forEach((p, k) => {
				const g = grads[k], m = m1[k], v = m2[k];
				for (let i = 0; i < p.length; i++) {
					m[i] = 0.9 * m[i] + 0.1 * g[i];
					v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
					p[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8) + decay * p[i];
				}
			});
		}
		onEpoch(epoch + 1, epochs);
	}
	return net;
}

/** The network as the model that tag-maker.mjs reads (nets-<state>.json): the weights to five places of decimals, with `extra` (the lettering's geometry and the state) in front. */
export function netToModel(net, patch, extra) {
	const flat = (a) => Array.from(a, (v) => +v.toFixed(5));
	return { ...extra, patch, h1: net.H1, h2: net.H2, scale: SCALE, W1: flat(net.W1), b1: flat(net.b1), W2: flat(net.W2), b2: flat(net.b2), W3: flat(net.W3), b3: flat(net.b3) };
}
