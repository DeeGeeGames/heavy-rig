import { anchors, at, height, width } from './model';
import type { Donor, Point, RGB } from './model';

interface HeadContour {
	readonly temples: Point;
	readonly cheeks: Point;
	readonly jaw: readonly Point[];
}

// Landmarks use the pixel centers of each clean 96 by 112 head. Each jaw trace
// goes from the left cheek around the chin and back up the right cheek.
export const headContours = [
	{
		temples: [24, 70.5],
		cheeks: [23.1, 71.1],
		jaw: [
			[24.7, 79.7], [26.9, 83.9], [30.5, 87], [35.4, 90.6], [40.7, 93.5],
			[44.2, 94.1], [48, 94], [53.1, 94], [57.7, 93], [61.8, 89.3],
			[65.5, 85.7], [68.2, 82.9], [69.5, 79.1],
		],
	},
	{
		temples: [24, 74],
		cheeks: [22.8, 75],
		jaw: [
			[24.1, 80.4], [26.2, 84.3], [30.6, 88.1], [35.6, 91.3], [40.8, 94.1],
			[45.2, 94.4], [50, 94.3], [55.4, 94.4], [60.1, 94], [65, 90.9],
			[69.4, 87.5], [72.2, 84.5], [74.1, 80.1],
		],
	},
	{
		temples: [21, 74.7],
		cheeks: [19, 77],
		jaw: [
			[20.9, 80.2], [23.3, 84.6], [28.7, 88.5], [34.1, 91.7], [39.6, 94.1],
			[44.2, 94.4], [48.1, 94.3], [54, 94.4], [58.9, 94], [64.4, 90.4],
			[69.3, 87.4], [72.5, 84.3], [75, 79.7],
		],
	},
	{
		temples: [21.2, 75.3],
		cheeks: [20.8, 75.3],
		jaw: [
			[22.6, 79.4], [25.7, 83.6], [30.1, 86.8], [35.8, 90.6], [41.1, 93],
			[44.7, 93.7], [49, 94.3], [54.2, 93.4], [59.4, 92], [64.1, 89.2],
			[67.7, 85.9], [70.8, 83.5], [73.5, 79.3],
		],
	},
	{
		temples: [21, 74],
		cheeks: [19, 75],
		jaw: [
			[20, 79], [23, 85], [27, 88], [32, 91], [38, 94],
			[43, 96], [48, 96], [53, 96], [58, 95], [63, 92],
			[67, 89], [71, 86], [74, 80],
		],
	},
	{
		temples: [24, 72],
		cheeks: [24, 71],
		jaw: [
			[25, 74], [28, 78], [30, 82], [34, 85], [39, 89],
			[43, 91], [48, 92], [53, 92], [57, 90], [61, 87],
			[65, 84], [67, 79], [69, 75],
		],
	},
	{
		temples: [25, 71],
		cheeks: [24, 72],
		jaw: [
			[25, 77], [26, 82], [29, 85], [34, 88], [39, 91],
			[44, 93], [49, 94], [54, 93], [59, 92], [64, 89],
			[68, 86], [70, 82], [72, 77],
		],
	},
	{
		temples: [22, 74],
		cheeks: [23, 74],
		jaw: [
			[23, 79], [25, 84], [29, 87], [34, 90], [39, 92],
			[44, 93], [49, 93], [54, 93], [59, 92], [64, 90],
			[68, 87], [71, 84], [73, 79],
		],
	},
] as const satisfies readonly HeadContour[];

// Distance from the clean jaw to the painted outline, shared by every recipient.
const fullBeardOverhang: readonly Point[] = [
	[-1.6, 0.6], [-1.5, 1.7], [-1.3, 2.2], [-1.1, 2.6], [-0.6, 3],
	[-0.2, 3.6], [0, 3.8], [0.1, 3.6], [0.6, 3.1], [1, 2.7],
	[1.3, 2.2], [1.6, 1.5], [1.6, 0.7],
];

const sourceIndex = 3;
const columns = [21, 24.7, 29, 34, 39, 44, 49, 54, 59, 64, 69, 73, 75.3];
const middleY = [72, 75, 79, 83, 84.5, 84.5, 84.5, 84.5, 84.5, 83, 79, 75, 72];

// Below this line the original has uninterrupted beard, including its dark drawn
// outline. The extracted alpha still supplies the fine sideburns, upper lip and
// the skin openings around the lower lip.
const solidHairTop: readonly [Point, ...Point[]] = [
	[20.5, 71], [22.0, 70], [23.5, 67], [26, 71.4], [30, 75.9],
	[33, 77.4], [35.8, 80.0], [38, 84.0], [41.4, 85.8], [43.5, 84.2],
	[46, 81.0], [49, 79.7], [52, 81.0], [55, 84.8], [57, 85.9],
	[60, 84.4], [63, 81.4], [65, 78], [68.2, 76], [70.5, 72.9],
	[72.4, 71.2], [75.6, 71.2],
];

const sampleLine = function(points: readonly [Point, ...Point[]], x: number): number {
	if (x <= points[0][0]) return points[0][1];
	for (let i = 1; i < points.length; i++) {
		const [right, end] = at(points, i);
		if (x > right) continue;
		const [left, start] = at(points, i - 1);
		return start + (end - start) * (x - left) / (right - left);
	}
	return at(points, points.length - 1)[1];
};

type Mesh = readonly [readonly Point[], readonly Point[], readonly Point[]];

const makeMesh = function(index: Donor): Mesh {
	const shape = headContours[index];
	const source = at(anchors, sourceIndex);
	const target = at(anchors, index);
	const scale = target.s / source.s;
	// The additional portraits use individual eye-to-lip distances to keep the
	// moustache on the selected mouth while the sides reach the jaw.
	const scaleY = index < 4 ? scale : (target.mouthY - target.y) / (source.mouthY - source.y);
	const anchoredY = function(y: number): number {
		return target.y + (y - source.y) * scaleY;
	};
	const row = function(edges: Point, yValues: readonly number[]): readonly Point[] {
		// Keep both mouth corners and the center fixed while the cheeks move.
		const knots: readonly [Point, ...Point[]] = [
			[at(columns, 0), edges[0]], [34, target.x - 15 * scale],
			[49, target.x], [64, target.x + 15 * scale], [at(columns, columns.length - 1), edges[1]],
		];
		return columns.map(function(x, i): Point {
			return [sampleLine(knots, x), anchoredY(at(yValues, i))];
		});
	};
	const hem = shape.jaw.map(function(point, i): Point {
		const overhang = at(fullBeardOverhang, i);
		return [point[0] + overhang[0], point[1] + overhang[1]];
	});
	return [row(shape.temples, columns.map(function() { return 51; })), row(shape.cheeks, middleY), hem];
};

type Triangle = readonly [Point, Point, Point];
type VisitPixel = (x: number, y: number, sx: number, sy: number) => void;

const rasterTriangle = function(target: Triangle, source: Triangle, visit: VisitPixel): void {
	const [a, b, c] = target;
	const [s, t, u] = source;
	const bx = b[0] - a[0], by = b[1] - a[1], cx = c[0] - a[0], cy = c[1] - a[1];
	const det = bx * cy - cx * by;
	if (det <= 0) throw new Error('Folded beard fit triangle');
	const minX = Math.ceil(Math.min(a[0], b[0], c[0])), maxX = Math.floor(Math.max(a[0], b[0], c[0]));
	const minY = Math.ceil(Math.min(a[1], b[1], c[1])), maxY = Math.floor(Math.max(a[1], b[1], c[1]));
	for (let y = minY; y <= maxY; y++) {
		for (let x = minX; x <= maxX; x++) {
			const dx = x - a[0], dy = y - a[1];
			const v = (dx * cy - cx * dy) / det, w = (bx * dy - dx * by) / det;
			if (v < -1e-8 || w < -1e-8 || v + w > 1 + 1e-8) continue;
			visit(x, y, Math.round(s[0] + v * (t[0] - s[0]) + w * (u[0] - s[0])),
				Math.round(s[1] + v * (t[1] - s[1]) + w * (u[1] - s[1])));
		}
	}
};

const cellAt = function(mesh: Mesh, row: number, column: number): readonly [Point, Point, Point, Point] {
	const top = at(mesh, row);
	const bottom = at(mesh, row + 1);
	return [at(top, column), at(top, column + 1), at(bottom, column + 1), at(bottom, column)];
};

export const fitFullBeard = function(
	native: Uint8ClampedArray,
	mask: Uint8ClampedArray,
	targetIndex: Donor,
	colorAt: (rgb: RGB, offset: number, skin: number) => RGB,
): Uint8ClampedArray<ArrayBuffer> {
	const source = makeMesh(sourceIndex);
	const target = makeMesh(targetIndex);
	const layer = new Uint8ClampedArray(width * height * 4);
	const visit: VisitPixel = function(x, y, sx, sy) {
		const from = (sy * width + sx) * 4;
		const into = (y * width + x) * 4;
		if (!at(native, from + 3)) return;
		const top = sampleLine(solidHairTop, sx);
		const core = Math.max(0, Math.min(1, sy - top + 0.6));
		const amount = Math.max(at(mask, from + 1), Math.round(255 * core));
		if (!amount) return;
		const rgb: RGB = [at(native, from), at(native, from + 1), at(native, from + 2)];
		const tint = (1 - core) * at(mask, from + 2) / 255;
		const color = colorAt(rgb, from, tint);
		layer[into] = color[0];
		layer[into + 1] = color[1];
		layer[into + 2] = color[2];
		layer[into + 3] = amount;
	};
	for (let row = 0; row < target.length - 1; row++) {
		for (let i = 0; i < columns.length - 1; i++) {
			const d = cellAt(target, row, i);
			const s = cellAt(source, row, i);
			rasterTriangle([d[0], d[1], d[2]], [s[0], s[1], s[2]], visit);
			rasterTriangle([d[0], d[2], d[3]], [s[0], s[2], s[3]], visit);
		}
	}
	return layer;
};
