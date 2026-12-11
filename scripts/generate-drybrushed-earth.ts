// Regenerate with: bun run scripts/generate-drybrushed-earth.ts
// Offline pigment masks in world meters. Read the PNG as linear data, without color conversion.
// Composite clay → exposed stone (B) → recessed wash (G) → drybrushed chalk (R).
import { mkdir } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { randomSource } from '../src/universe';

const SIZE = 1024;
const TILE_METERS = 1000;
const TEXEL_METERS = TILE_METERS / SIZE;
const TAU = Math.PI * 2;

type Point = readonly [x: number, y: number];
type Pigment = readonly [chalk: number, wash: number, stone: number];
type Field = (x: number, y: number) => number;
type Random = () => number;

const clamp = function (value: number) { return Math.max(0, Math.min(1, value)); };
const mix = function (a: number, b: number, t: number) { return a + (b - a) * t; };
const mod = function (value: number, period: number) { return ((value % period) + period) % period; };
const smooth = function (low: number, high: number, value: number) {
	const t = clamp((value - low) / (high - low));
	return t * t * (3 - 2 * t);
};
const fade = function (t: number) { return t * t * t * (10 + t * (-15 + 6 * t)); };

// A rotated gradient lattice. Rounding the basis to integer cells lets both tile
// translations land on lattice points. The adjugate maps corners to the same
// hash after either translation, so slopes wrap too, with no crossfaded strip.
const noise = function (seed: number, along: number, across: number, angle = -.29): Field {
	const cosine = Math.cos(angle), sine = Math.sin(angle);
	const a = Math.round(cosine * TILE_METERS / along);
	const b = Math.round(sine * TILE_METERS / along);
	const c = Math.round(-sine * TILE_METERS / across);
	const d = Math.round(cosine * TILE_METERS / across);
	const period = a * d - b * c;
	// Cache the finite gradient lattice used in a single bake, including edge neighbors.
	const lowX = Math.min(0, a) + Math.min(0, b);
	const lowY = Math.min(0, c) + Math.min(0, d);
	const columns = Math.abs(a) + Math.abs(b) + 2;
	const rows = Math.abs(c) + Math.abs(d) + 2;
	const gradients = new Float32Array(columns * rows * 2);
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < columns; i++) {
			const x = lowX + i, y = lowY + j;
			const u = mod(d * x - b * y, period), v = mod(a * y - c * x, period);
			const hash = seed ^ Math.imul(u, 0x9e3779b1) ^ Math.imul(v, 0x85ebca77);
			const mixed = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
			const theta = (mixed >>> 0) * TAU / 0x100000000;
			const index = (i + j * columns) * 2;
			gradients[index] = Math.cos(theta);
			gradients[index + 1] = Math.sin(theta);
		}
	}
	const dot = function (index: number, x: number, y: number) {
		return (gradients[index] ?? 0) * x + (gradients[index + 1] ?? 0) * y;
	};
	return function (x, y) {
		const u = mod(x, TILE_METERS) / TILE_METERS, v = mod(y, TILE_METERS) / TILE_METERS;
		const sx = a * u + b * v, sy = c * u + d * v;
		const i = Math.floor(sx), j = Math.floor(sy), fx = sx - i, fy = sy - j;
		const k = ((i - lowX) + (j - lowY) * columns) * 2, next = k + columns * 2;
		const t = fade(fx);
		const top = mix(dot(k, fx, fy), dot(k + 2, fx - 1, fy), t);
		const bottom = mix(dot(next, fx, fy - 1), dot(next + 2, fx - 1, fy - 1), t);
		return mix(top, bottom, fade(fy)) * 1.75;
	};
};

const castClay = function (masks: Float32Array) {
	const washBroad = noise(11, 420, 300), washFine = noise(12, 205, 155);
	const sheetBroad = noise(21, 255, 115), sheetFine = noise(22, 95, 68), sheetEdge = noise(23, 31, 23);
	const clodBroad = noise(31, 39, 26), clodFine = noise(32, 23, 15), clodEdge = noise(33, 12, 8);
	const rip = noise(41, 41, 35), grainBroad = noise(51, 8, 5.8), grainFine = noise(52, 4.2, 3.1);
	const height = new Float32Array(SIZE * SIZE);
	const dirt = new Float32Array(height.length);
	const exposure = new Float32Array(height.length);
	for (let j = 0; j < SIZE; j++) {
		const y = (j + .5) * TEXEL_METERS;
		for (let i = 0; i < SIZE; i++) {
			const x = (i + .5) * TEXEL_METERS, k = i + j * SIZE;
			const wash = .68 * washBroad(x, y) + .32 * washFine(x, y);
			const sheet = .56 * sheetBroad(x, y) + .31 * sheetFine(x, y) + .13 * sheetEdge(x, y);
			const patch = smooth(.015, .48, sheet + wash * .22);
			const clod = .58 * clodBroad(x, y) + .30 * clodFine(x, y) + .12 * clodEdge(x, y);
			const crag = smooth(.025, .55, clod + .10 * sheetFine(x, y));
			const slab = smooth(.12, .46, sheet + .15 * clod);
			const grain = .63 * grainBroad(x, y) + .37 * grainFine(x, y);
			height[k] = 1.4 * wash + 3.6 * slab
				+ patch * (3.65 * crag + .62 * grain + 1.6 * smooth(.71, .95, .5 + .5 * rip(x, y)));
			exposure[k] = patch;
			dirt[k] = .25 * wash + .18 * slab + .15 * patch * crag + .075 * sheet;
		}
	}
	for (let j = 0; j < SIZE; j++) {
		for (let i = 0; i < SIZE; i++) {
			const k = i + j * SIZE, patch = exposure[k] ?? 0, pigment = dirt[k] ?? 0;
			const a = mod(i - 1, SIZE) + ((j + 1) % SIZE) * SIZE;
			const b = ((i + 1) % SIZE) + mod(j - 1, SIZE) * SIZE;
			const rake = ((height[b] ?? 0) - (height[a] ?? 0)) / (Math.SQRT2 * 2 * TEXEL_METERS);
			masks[3 * k] = clamp(.35 * Math.max(0, pigment) + 1.35 * Math.max(0, rake - .018) * (.50 + patch * .70));
			masks[3 * k + 1] = clamp(.30 * Math.max(0, -pigment) + 1.5 * Math.max(0, -.017 - rake) * (.54 + patch * .70));
		}
	}
	return exposure;
};

const contains = function (hull: readonly Point[], x: number, y: number) {
	let inside = false;
	let previous = hull.at(-1);
	for (const point of hull) {
		if (previous !== undefined) {
			const [ax, ay] = previous, [bx, by] = point;
			if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
		}
		previous = point;
	}
	return inside;
};

const painter = function (masks: Float32Array) {
	// Rasterize the unwrapped polygon and wrap the texel indices when writing.
	// This keeps both the edges and all interior facets intact across tile seams.
	return function (hull: readonly Point[], pigment: Pigment, opacity = 1, dx = 0, dy = 0) {
		const xs = hull.map(function ([x]) { return (x + dx) / TEXEL_METERS; });
		const ys = hull.map(function ([, y]) { return (y + dy) / TEXEL_METERS; });
		for (let j = Math.floor(Math.min(...ys)); j < Math.ceil(Math.max(...ys)); j++) {
			for (let i = Math.floor(Math.min(...xs)); i < Math.ceil(Math.max(...xs)); i++) {
				let covered = 0;
				for (let sy = 0; sy < 4; sy++) {
					for (let sx = 0; sx < 4; sx++) {
						const x = (i + (sx + .5) / 4) * TEXEL_METERS - dx;
						const y = (j + (sy + .5) / 4) * TEXEL_METERS - dy;
						if (contains(hull, x, y)) covered++;
					}
				}
				if (covered === 0) continue;
				const target = 3 * (mod(i, SIZE) + mod(j, SIZE) * SIZE);
				for (const [channel, value] of pigment.entries()) {
					masks[target + channel] = mix(masks[target + channel] ?? 0, value, opacity * covered / 16);
				}
			}
		}
	};
};
type Paint = ReturnType<typeof painter>;

const triangular = function (random: Random) { return random() + random() - 1; };
const scatter = function (cells: number, random: Random, place: (x: number, y: number) => void) {
	const spacing = TILE_METERS / cells;
	for (let j = 0; j < cells; j++) {
		for (let i = 0; i < cells; i++) place((i + random()) * spacing, (j + random()) * spacing);
	}
};

const dragBrush = function (paint: Paint, exposure: Float32Array, random: Random) {
	const count = Math.round(TILE_METERS ** 2 / 300);
	for (let i = 0; i < count; i++) {
		const x = random() * TILE_METERS, y = random() * TILE_METERS;
		const patch = exposure[Math.floor(x / TEXEL_METERS) + Math.floor(y / TEXEL_METERS) * SIZE] ?? 0;
		if (patch < .41 || random() > .6 * patch) continue;
		const size = 1.2 + random() ** 2 * 6;
		const hull: Point[] = [[x, y], [x + size * .38, y - size * .18],
			[x + size, y - size * .14], [x + size * .61, y + size * .13]];
		if (random() < .24) paint(hull, [0, .48, 0], .4);
		else paint(hull, [.54, 0, 0], .45 + random() * .29);
	}
};

const scatterGravel = function (paint: Paint, bed: Field, random: Random) {
	const flow = noise(61, 225, 205), sparse = noise(62, 160, 119);
	scatter(13, random, function (x, y) {
		const weight = clamp(1 - Math.abs(bed(x, y) - .29) * 3.4);
		if (random() > .13 + .53 * weight || sparse(x, y) < -.49) return;
		const yaw = -.24 + .57 * flow(x, y), c = Math.cos(yaw), s = Math.sin(yaw);
		const spread = 20 + random() * 41, count = 5 + Math.floor(random() * 13);
		for (let k = 0; k < count; k++) {
			const along = triangular(random) * spread, side = triangular(random) * spread * .32;
			const px = x + c * along - s * side, py = y + s * along + c * side;
			const radius = (1.2 + random() ** 2.7 * 6.3) * (1.13 - .35 * Math.abs(along) / spread);
			const depth = radius * (.45 + random() * .48), angle = yaw + (random() - .5) * 1.45;
			const cos = Math.cos(angle), sin = Math.sin(angle);
			const points = 5 + Math.floor(random() * 3);
			const hull = Array.from({ length: points }, function (_, index): Point {
				const a = TAU * (index + .4 * (random() - .5)) / points, b = .78 + .29 * random();
				const dx = Math.cos(a) * radius * b, dy = Math.sin(a) * depth * b;
				return [px + cos * dx - sin * dy, py + sin * dx + cos * dy];
			});
			const stone = .73 + random() * .24;
			paint(hull, [0, .73, 0], .91, radius * .27, -radius * .35);
			paint(hull, [.035, .025, stone]);
			const face = hull.slice(1, Math.ceil(hull.length * .68));
			face.push([px - .2 * radius, py + .17 * depth]);
			paint(face, [.56 + random() * .25, .02, stone]);
		}
	});
};

const scatterChippedFaces = function (paint: Paint, bed: Field, random: Random) {
	scatter(6, random, function (x, y) {
		if (bed(x, y) < .04 || random() < .26) return;
		const heading = -.72 + (random() - .5) * 1.2, c = Math.cos(heading), s = Math.sin(heading);
		const count = 2 + Math.floor(random() * 5), base = 8.5 + random() * 8;
		for (let k = 0; k < count; k++) {
			const along = triangular(random) * 51, across = triangular(random) * 16;
			const size = base * (.25 + random() ** 1.1 * 1.05) * Math.max(.41, 1 - Math.abs(along) / 67);
			const length = size * (1.1 + random() * .82), halfWidth = size * (.33 + random() * .39);
			const cx = x + c * along - s * across, cy = y + s * along + c * across;
			const yaw = heading + (random() - .5) * .77, dx = Math.cos(yaw), dy = Math.sin(yaw);
			const point = function (a: number, b: number): Point {
				return [cx + a * dx * length - b * dy * halfWidth, cy + a * dy * length + b * dx * halfWidth];
			};
			const a = point(-1, .11), b = point(-.62, -.65), tip = point(-.24, -.82 - random() * .23);
			const d = point(.62, -.62), e = point(1, -.13), f = point(.84, .36), g = point(.06, .89);
			const hull = [a, b, tip, d, e, f, g, point(-.66, .65)];
			const shift = Math.min(2, size * .16), stone = k % 3 === 0 ? .94 : .80;
			paint(hull, [0, .68, 0], .9, shift, -shift * 1.1);
			paint(hull, [.08, .04, stone], .95);
			paint([a, b, tip, d, point(.29, -.16), point(-.51, .05)], [.29 + random() * .17, .03, stone]);
			paint([e, f, g, point(-.18, .42), point(.39, .27)], [.025, .21, stone]);
			if (k === 0 || size > 8) paint([b, tip, point(.09, -.74), point(-.34, -.62)], [.71, .015, stone]);
		}
	});
};

const deposit = function () {
	const masks = new Float32Array(SIZE * SIZE * 3);
	const exposure = castClay(masks), paint = painter(masks);
	const bedBroad = noise(71, 410, 160, .39), bedMid = noise(72, 185, 85, .39), bedFine = noise(73, 73, 38, .39);
	const bed: Field = function (x, y) {
		return .34 * bedBroad(x, y) + .60 * bedMid(x, y) + .16 * bedFine(x, y);
	};
	dragBrush(paint, exposure, randomSource(0x134bbe76));
	scatterChippedFaces(paint, bed, randomSource(0x17374b21));
	scatterGravel(paint, bed, randomSource(0x372abc15));
	return masks;
};

const chunk = function (name: string, data: Uint8Array) {
	const buffer = Buffer.alloc(data.length + 12);
	buffer.writeUInt32BE(data.length, 0);
	buffer.write(name, 4, 'ascii');
	buffer.set(data, 8);
	buffer.writeUInt32BE(Bun.hash.crc32(buffer.subarray(4, data.length + 8)), data.length + 8);
	return buffer;
};

const rgbPng = function (masks: Float32Array) {
	// Minimal RGB8 PNG. Sub filtering keeps the smooth masks compressible.
	// No color space or gamma chunks, so the bytes describe coverage only.
	const header = Buffer.alloc(13);
	header.writeUInt32BE(SIZE, 0);
	header.writeUInt32BE(SIZE, 4);
	header[8] = 8;
	header[9] = 2;
	const stride = SIZE * 3 + 1, rows = Buffer.alloc(stride * SIZE);
	for (let j = 0, source = 0; j < SIZE; j++) {
		const row = j * stride;
		rows[row] = 1;
		const previous = [0, 0, 0];
		for (let i = 0; i < SIZE; i++) {
			for (let ch = 0; ch < 3; ch++) {
				const value = Math.round(clamp(masks[source++] ?? 0) * 255);
				rows[row + 3 * i + ch + 1] = value - (previous[ch] ?? 0);
				previous[ch] = value;
			}
		}
	}
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
		chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', new Uint8Array())]);
};

const directory = new URL('../public/assets/terrain/', import.meta.url);
await mkdir(directory, { recursive: true });
const output = new URL('drybrushed-earth.png', directory);
const bytes = await Bun.write(output, rgbPng(deposit()));
console.log(`Wrote ${output.pathname} (${SIZE}×${SIZE}, ${TILE_METERS} m square, ${bytes} bytes)`);
