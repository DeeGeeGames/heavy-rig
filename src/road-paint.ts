import type { Point } from './simulation';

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
