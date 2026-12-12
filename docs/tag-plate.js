// Made by tools/make-menu-art.mjs from the pictures of the game's five tags: how the greys of the metal of a plate lie on it (see metalShares there). Do not edit.
//   neutral, dark: the share of the neutral grey (47, 47, 47) and of the dark one (39, 39, 39) in a cell of a grid of 6 places along the plate and 6 rows down it; the rest is the warm
//   grey (47, 43, 43). fine, coarse: the blur of the two noises that the blotches are made of, in pixels along and down the plate, and the weight of the coarse one: the blotches then reach as far
//   as the game's (a pixel and one 4, 12 and 24 pixels along from it agree about as much as in the game's pictures).
export const METAL = {
	columns: 6,
	rows: 6,
	neutral: [
		[0.048, 0.115, 0.267, 0.586, 0.394, 0.510],
		[0.087, 0.120, 0.396, 0.512, 0.548, 0.572],
		[0.046, 0.169, 0.698, 0.739, 0.691, 0.655],
		[0.050, 0.190, 0.741, 0.718, 0.709, 0.816],
		[0.158, 0.365, 0.772, 0.876, 0.912, 0.949],
		[0.283, 0.619, 0.783, 0.917, 0.982, 0.986]
	],
	dark: [
		[0.303, 0.226, 0.090, 0.011, 0.025, 0.016],
		[0.267, 0.192, 0.081, 0.029, 0.011, 0.012],
		[0.231, 0.187, 0.016, 0.000, 0.005, 0.008],
		[0.121, 0.125, 0.005, 0.000, 0.002, 0.001],
		[0.124, 0.053, 0.001, 0.000, 0.000, 0.000],
		[0.089, 0.023, 0.000, 0.000, 0.000, 0.000]
	],
	fine: { along: 1.5, down: 1 },
	coarse: { along: 22, down: 5, weight: 0.65 }
};
