import { horizontalBarrier, type BarrierSection } from './barrier-shape';
import type { Point } from './simulation';

/** Centred, axis-aligned footprints in mission metres. */
export interface GroundFootprint extends Readonly<Point> {
	readonly barrierAxis?: 'x' | 'y';
	readonly sections?: readonly BarrierSection[];
	readonly width: number;
	readonly depth: number;
}
interface Bounds { left: number; right: number; top: number; bottom: number }
interface BankStrip {
	start: number; end: number; low: number; high: number;
	lowAtStart: number; highAtStart: number; lowSlope: number; highSlope: number;
}
interface Profile {
	box: Bounds;
	horizontal: boolean; along: number; across: number;
	strips: readonly BankStrip[];
}
export interface NavigationShape extends Bounds { banks?: { profile: Profile; radius: number } }
interface Contact { fraction: number; nx: number; ny: number }
interface Interval extends Contact { exit: number }
const profiles = new WeakMap<GroundFootprint, Profile>();
const epsilon = 1e-9;

export const bounds = function (obstacle: GroundFootprint, radius: number): Bounds {
	return { left: obstacle.x - obstacle.width / 2 - radius, right: obstacle.x + obstacle.width / 2 + radius,
		top: obstacle.y - obstacle.depth / 2 - radius, bottom: obstacle.y + obstacle.depth / 2 + radius };
};
const profileFor = function (footprint: GroundFootprint, rows: readonly BarrierSection[]): Profile | undefined {
	const cached = profiles.get(footprint);
	if (cached) return cached;
	const first = rows[0], last = rows.at(-1);
	if (!first || !last || first === last) return undefined;
	const horizontal = horizontalBarrier(footprint);
	const along = horizontal ? footprint.x : footprint.y, across = horizontal ? footprint.y : footprint.x;
	let low = first.low, high = first.high, previous = first, rectangular = true;
	const strips: BankStrip[] = [];
	for (let index = 1; index < rows.length; index++) {
		const row = rows[index];
		if (!row || row.along <= previous.along) return undefined;
		const span = row.along - previous.along;
		strips.push({ start: previous.along, end: row.along, low: Math.min(previous.low, row.low), high: Math.max(previous.high, row.high),
			lowAtStart: previous.low, highAtStart: previous.high, lowSlope: (row.low - previous.low) / span, highSlope: (row.high - previous.high) / span });
		low = Math.min(low, row.low); high = Math.max(high, row.high);
		rectangular &&= row.low === first.low && row.high === first.high;
		previous = row;
	}
	const box = horizontal
		? { left: along + first.along, right: along + last.along, top: across + low, bottom: across + high }
		: { left: across + low, right: across + high, top: along + first.along, bottom: along + last.along };
	const profile = { horizontal, along, across, box, strips: rectangular ? [] : strips };
	profiles.set(footprint, profile);
	return profile;
};
export const navigationShape = function (footprint: GroundFootprint, radius: number): NavigationShape {
	const profile = footprint.sections && profileFor(footprint, footprint.sections);
	if (!profile) return bounds(footprint, radius);
	const { left, right, top, bottom } = profile.box;
	const box = { left: left - radius, right: right + radius, top: top - radius, bottom: bottom + radius };
	return profile.strips.length ? { ...box, banks: { profile, radius } } : box;
};

const inBox = function (point: Point, box: Bounds) {
	return point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom;
};
export const axisInterval = function (from: number, delta: number, low: number, high: number): readonly [number, number] | undefined {
	if (delta === 0) return from < low || from > high ? undefined : [-Infinity, Infinity];
	const t1 = (low - from) / delta; const t2 = (high - from) / delta;
	return t1 < t2 ? [t1, t2] : [t2, t1];
};
const boxInterval = function (from: Point, to: Point, box: Bounds): Interval | undefined {
	// Most of the visibility graph's candidate segments never reach this box.
	if (from.x <= box.left && to.x <= box.left || from.x >= box.right && to.x >= box.right
		|| from.y <= box.top && to.y <= box.top || from.y >= box.bottom && to.y >= box.bottom) return undefined;
	const dx = to.x - from.x; const dy = to.y - from.y;
	const x = axisInterval(from.x, dx, box.left, box.right);
	const y = axisInterval(from.y, dy, box.top, box.bottom);
	if (!x || !y) return undefined;
	const fraction = Math.max(0, x[0], y[0]), exit = Math.min(1, x[1], y[1]);
	if (fraction >= exit) return undefined;
	return x[0] >= y[0] ? { fraction, exit, nx: -Math.sign(dx), ny: 0 } : { fraction, exit, nx: 0, ny: -Math.sign(dy) };
};

const sweepBanks = function (from: Point, to: Point, banks: NonNullable<NavigationShape['banks']>, box: Interval,
	visit?: (interval: Interval) => void): Interval | undefined {
	const { profile: { horizontal, along, across, strips }, radius } = banks;
	const u = (horizontal ? from.x : from.y) - along, v = (horizontal ? from.y : from.x) - across;
	const du = horizontal ? to.x - from.x : to.y - from.y, dv = horizontal ? to.y - from.y : to.x - from.x;
	const lo = Math.min(u + du * box.fraction, u + du * box.exit), hi = Math.max(u + du * box.fraction, u + du * box.exit);
	const tolerance = epsilon / Math.max(1, Math.abs(du) + Math.abs(dv));
	let start = 0, end = strips.length;
	while (start < end) {
		const mid = (start + end) >>> 1;
		if ((strips[mid]?.end ?? Infinity) + radius < lo - epsilon) start = mid + 1;
		else end = mid;
	}
	let first: Interval | undefined;
	for (let i = start; i < strips.length; i++) {
		const strip = strips[i];
		if (!strip || strip.start - radius > hi + epsilon) break;
		// A cross-cut sweep aligned with a join must not see a passage between strips.
		if (du === 0 && (u <= strip.start - radius || u >= strip.end + radius)
			&& !(radius === 0 && (i > 0 && u === strip.start || i + 1 < strips.length && u === strip.end))) continue;
		if (dv === 0 && (v <= strip.low - radius || v >= strip.high + radius)) continue;
		const a = axisInterval(u, du, strip.start - radius, strip.end + radius);
		const b = axisInterval(v, dv, strip.low - radius, strip.high + radius);
		if (!a || !b) continue;
		let entry = Math.max(a[0], b[0]), exit = Math.min(1, a[1], b[1]);
		let nu = a[0] >= b[0] ? -Math.sign(du) : 0, nv = a[0] >= b[0] ? 0 : -Math.sign(dv);
		// The exact square expansion clips against the axis-aligned slabs and
		// both bank planes, offset by r * (|normal.along| + |normal.across|).
		for (let side = -1; side <= 1; side += 2) {
			const slope = side < 0 ? strip.lowSlope : strip.highSlope;
			const edge = side < 0 ? strip.lowAtStart : strip.highAtStart;
			const offset = side * (v - edge - slope * (u - strip.start)) - radius * (1 + Math.abs(slope));
			const rate = side * (dv - slope * du);
			if (Math.abs(rate) <= epsilon) {
				if (offset >= -epsilon) { exit = -Infinity; break; }
			} else if (rate > 0) exit = Math.min(exit, -offset / rate);
			else if (-offset / rate >= entry) { entry = -offset / rate; nu = -side * slope; nv = side; }
		}
		const fraction = Math.max(0, entry);
		if (exit - fraction <= tolerance) continue;
		const hit = { fraction, exit, nx: horizontal ? nu : nv, ny: horizontal ? nv : nu };
		if (visit) visit(hit);
		else if (!first || fraction < first.fraction) {
			first = hit;
			if (fraction === 0) break;
		}
	}
	return first;
};
export const contact = function (from: Point, to: Point, shape: NavigationShape): Contact | undefined {
	const box = boxInterval(from, to, shape);
	return box && shape.banks ? sweepBanks(from, to, shape.banks, box) : box;
};
export const inside = function (point: Point, shape: NavigationShape): boolean {
	return inBox(point, shape) && (!shape.banks || contact(point, point, shape) !== undefined);
};

type Edge = readonly [Point, Point];
const outlineEdges = function (shape: NavigationShape): Edge[] {
	const banks = shape.banks;
	if (!banks) {
		const a = { x: shape.left, y: shape.top }, b = { x: shape.right, y: shape.top };
		const c = { x: shape.right, y: shape.bottom }, d = { x: shape.left, y: shape.bottom };
		return [[a, b], [b, c], [c, d], [d, a]];
	}
	const { profile: { horizontal, along, across, strips }, radius } = banks;
	const point = function (u: number, v: number): Point {
		return horizontal ? { x: along + u, y: across + v } : { x: across + v, y: along + u };
	};
	const edges: Edge[] = [];
	for (const [index, strip] of strips.entries()) {
		const left = strip.start - radius, right = strip.end + radius;
		const ends = function (side: number, slope: number, edge: number): readonly [Point, Point] {
			const lo = strip.start + (slope * side < 0 ? radius : -radius);
			const hi = strip.end + (slope * side < 0 ? radius : -radius);
			const a = point(left, edge + side * radius);
			const b = point(right, edge + slope * (strip.end - strip.start) + side * radius);
			const c = point(lo, edge + side * radius), d = point(hi, edge + slope * (strip.end - strip.start) + side * radius);
			if (lo > left) edges.push([a, c]);
			edges.push([c, d]);
			if (hi < right) edges.push([d, b]);
			return [a, b];
		};
		const low = ends(-1, strip.lowSlope, strip.lowAtStart), high = ends(1, strip.highSlope, strip.highAtStart);
		// Internal caps are covered by the neighbouring strip at their shared section.
		if (index === 0) edges.push([low[0], high[0]]);
		if (index === strips.length - 1) edges.push([low[1], high[1]]);
	}
	return edges;
};

export const nearestBankExit = function (point: Point, shapes: readonly NavigationShape[]): Point {
	let best = point, distance = Infinity;
	for (const shape of shapes) for (const [a, b] of outlineEdges(shape)) {
		const dx = b.x - a.x, dy = b.y - a.y, lengthSq = dx * dx + dy * dy;
		if (!lengthSq) continue;
		const projection = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
		if (Math.hypot(a.x + dx * projection - point.x, a.y + dy * projection - point.y) >= distance) continue;
		const consider = function (t: number) {
			const at = { x: a.x + dx * t, y: a.y + dy * t }, d = Math.hypot(at.x - point.x, at.y - point.y);
			if (d >= distance || shapes.some(function (shape) { return inside(at, shape); })) return false;
			best = at; distance = d;
			return true;
		};
		if (consider(projection)) continue;
		// If the projection is buried by another strip or obstacle, the closest
		// exposed point on this edge is an endpoint or a clipped interval boundary.
		consider(0); consider(1);
		for (const other of shapes) {
			const interval = boxInterval(a, b, other);
			if (!interval) continue;
			const endpoints = function ({ fraction, exit }: Interval) { consider(fraction); consider(exit); };
			if (other.banks) sweepBanks(a, b, other.banks, interval, endpoints);
			else endpoints(interval);
		}
	}
	return best;
};
