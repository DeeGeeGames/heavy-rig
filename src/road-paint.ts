import type { Point } from './simulation';

export const hardRoadRadius = function (index: number) { return index === 0 ? 56 : 45; };

export const roadDistance = function (p: Point, from: Point, to: Point) {
	const dx = to.x - from.x, dy = to.y - from.y, lenSq = dx * dx + dy * dy;
	const t = lenSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - from.x) * dx + (p.y - from.y) * dy) / lenSq));
	return Math.hypot(p.x - from.x - dx * t, p.y - from.y - dy * t);
};

// A rounded stroke is the union of its segment footprints. Drawing those
// footprints as one fill also unions strokes of different widths before blending.
export const addRoadSegment = function (path: Path2D, from: Point, to: Point, radius: number) {
	const angle = Math.atan2(to.y - from.y, to.x - from.x);
	const side = angle + Math.PI / 2;
	path.moveTo(from.x + radius * Math.cos(side), from.y + radius * Math.sin(side));
	path.arc(from.x, from.y, radius, side, side + Math.PI);
	path.arc(to.x, to.y, radius, side + Math.PI, side + 2 * Math.PI);
	path.closePath();
};
