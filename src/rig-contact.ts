import { RIG_RADIUS } from './combat-spatial';
import type { Point, Squadmate, Unit } from './simulation';

export const isEnemyMech = function (enemy: Pick<Unit, 'kind'>): boolean {
	return enemy.kind === 'scout' || enemy.kind === 'striker' || enemy.kind === 'siege';
};

// Resolve each pilot's own step against the positions already occupied this tick.
// Only living ground rigs participate. Scenery still belongs to terrain navigation.
export const groundRigs = function (player: Point & { hp: number }, squadmates: readonly Squadmate[], enemies: readonly Unit[]): readonly Point[] {
	const blockers: Point[] = [];
	if (player.hp > 0) blockers.push(player);
	for (const mate of squadmates) if (mate.hp > 0) blockers.push(mate);
	for (const enemy of enemies) {
		if (isEnemyMech(enemy) && enemy.hp > 0 && !enemy.entry && !enemy.brood) blockers.push(enemy);
	}
	return blockers;
};

const spacing = 2 * RIG_RADIUS;

// A pilot can occupy the release point during the dropship's approach.
// Prefer the surveyed spot, then the nearest clear ring around it.
export const rigReleasePoint = function (origin: Point, heading: number, rigs: readonly Point[], reachable: (at: Point) => boolean) {
	const free = function (at: Point) {
		return rigs.every(function (other) { return Math.hypot(at.x - other.x, at.y - other.y) >= spacing - 1e-9; });
	};
	if (free(origin)) return origin;
	for (let radius = RIG_RADIUS; radius <= 2 * spacing; radius += RIG_RADIUS) {
		for (let index = 0; index < 16; index++) {
			const angle = heading + index * Math.PI / 8;
			const at = { x: origin.x + radius * Math.cos(angle), y: origin.y + radius * Math.sin(angle) };
			if (free(at) && reachable(at)) return at;
		}
	}
	return undefined;
};

// Sweep the complete displacement, including a dash. Clip at the first contact
// plane and preserve the tangent. Recheck the slide against the other rigs.
export const slideAlongRigs = function (from: Point, to: Point, blockers: readonly Point[], mover = from): Point {
	let dx = to.x - from.x;
	let dy = to.y - from.y;
	for (let pass = 0; pass < 4; pass++) {
		const squared = dx * dx + dy * dy;
		if (squared < 1e-16) return pass === 0 ? to : from;
		let first = 1;
		let hit: Point | undefined;
		for (const other of blockers) {
			if (other === mover) continue;
			const x = other.x - from.x;
			const y = other.y - from.y;
			const approach = x * dx + y * dy;
			if (approach <= 1e-9) continue;
			const clearance = x * x + y * y - spacing * spacing;
			const discriminant = approach * approach - squared * clearance;
			if (discriminant <= 0) continue;
			const entry = Math.max(0, (approach - Math.sqrt(discriminant)) / squared);
			// Resolve simultaneous contacts consistently across collection orders.
			if (entry < first || entry === first && hit && (other.x < hit.x || other.x === hit.x && other.y < hit.y)) {
				first = entry;
				hit = other;
			}
		}
		if (!hit) return pass === 0 ? to : { x: from.x + dx, y: from.y + dy };
		const nx = hit.x - from.x - first * dx;
		const ny = hit.y - from.y - first * dy;
		const inward = (1 - first) * (dx * nx + dy * ny) / (nx * nx + ny * ny);
		dx -= inward * nx;
		dy -= inward * ny;
	}
	// A tightly wedged pilot can always back out on the next tick.
	return from;
};
