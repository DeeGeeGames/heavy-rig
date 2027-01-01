import type { TransportKind } from './transports';

export const shuttleBeamScale = .77;
export const podBerthZ = 100;
export const POD_HULL = { width: 311, length: 226, centerZ: podBerthZ } as const;
export const DROPSHIP_DECK = { height: 30, hinge: 205, toe: 350, halfWidth: 155.82 } as const;
export const oxEngineX = 209;
export const DROPSHIP_WIDTH = 2 * (oxEngineX + 43);

// Closed hull dimensions. The pod is centered on its rig berth. The ferries'
// noses extend slightly farther from the model origin than their sealed ramps.
export const TRANSPORT_HULLS = {
	pod: POD_HULL,
	shuttle: { width: DROPSHIP_WIDTH * shuttleBeamScale, length: 450, centerZ: -10 },
	dropship: { width: DROPSHIP_WIDTH, length: 450, centerZ: -10 },
} satisfies Record<TransportKind, { width: number; length: number; centerZ: number }>;

export interface LaunchBerth {
	readonly x: number;
	readonly z: number;
	readonly exitOrder: number;
}

// Goals are in ship space: +Z points out of the ramp, and X runs across it.
// Keep the result in roster order so both shots show the same pilot in each berth.
export const boardingLayouts = function (goals: readonly { x: number; z: number }[], kind?: TransportKind): LaunchBerth[][] {
	if (goals.length === 1) {
		const singleLane = kind === 'pod' || kind === 'shuttle';
		return [[{ x: singleLane ? 0 : 27, z: kind === 'pod' ? podBerthZ : 110, exitOrder: 0 }]];
	}
	// The narrow ferry has one lane. The wingmate by the hatch walks out first.
	if (kind === 'shuttle' && goals.length === 2) {
		return [[{ x: 0, z: -25, exitOrder: 1 }, { x: 0, z: 119, exitOrder: 0 }]];
	}
	if (kind === 'pod' || kind === 'shuttle' || goals.length < 1 || goals.length > 4) throw new RangeError('Invalid passenger count for this transport');
	const across = goals.map(function (point, index) { return { ...point, index }; })
		.sort(function (a, b) { return a.x - b.x; });
	const wingmates = across.filter(function (rig) { return rig.index !== 0; })
		.sort(function (a, b) { return b.z - a.z || a.index - b.index; });
	// Try the farthest destination first, then alternatives if a nearer rig
	// would block its path. The commander always takes the last turn.
	const orders: number[][] = [];
	const arrange = function (queue: number[], remaining: readonly number[]) {
		if (remaining.length === 0) { orders.push([...queue, 0]); return; }
		for (const id of remaining) arrange([...queue, id], remaining.filter(function (other) { return other !== id; }));
	};
	arrange([], wingmates.map(function (rig) { return rig.index; }));
	const layouts: LaunchBerth[][] = [];
	// Each lane holds two rigs, so a pair can board on the same side.
	for (let leftCount = Math.max(0, goals.length - 2); leftCount <= Math.min(2, goals.length); leftCount++) {
		const left = across.slice(0, leftCount).map(function (rig) { return rig.index; });
		for (const exits of orders) {
			const berths = goals.map(function (_, index) {
				const port = left.includes(index), exitOrder = exits.indexOf(index);
				const ahead = exits.slice(0, exitOrder).some(function (other) { return left.includes(other) === port; });
				// Leave room for Blackstep’s forward overhang behind the closed ramp.
				return { x: port ? -82 : 82, z: index === 0 || ahead ? -25 : 123, exitOrder };
			});
			layouts.push(berths);
		}
	}
	return layouts;
};
