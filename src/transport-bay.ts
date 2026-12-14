import { Group, MathUtils } from 'three';
import { DROPSHIP_WIDTH, podBerthZ, shuttleBeamScale } from './launch-berths';
import { createShipParts } from './launch-ship-parts';
import { createCompanyTransport } from './launch-ships';
import { LAUNCH_TIMING } from './launch-timing';
import { TRANSPORTS, transportSeats, type OwnedTransport, type TransportKind } from './transports';

const ORBITAL_TRANSPORT_SCALE = .4;
export const departureInterval = .43;
export const podDropDelay = 1.63;
const apronEdge = 360, parkingHeight = 4.2;
const sides = [-1, 1] as const;

// Closed hull dimensions. The pod is centered on its rig berth. The ferries'
// noses extend slightly farther from the model origin than their sealed ramps.
const dimensions = {
	pod: { width: 311, length: 226, centerZ: podBerthZ },
	shuttle: { width: DROPSHIP_WIDTH * shuttleBeamScale, length: 450, centerZ: -10 },
	dropship: { width: DROPSHIP_WIDTH, length: 450, centerZ: -10 },
} satisfies Record<TransportKind, { width: number; length: number; centerZ: number }>;

interface TransportBerth {
	readonly hull: OwnedTransport;
	readonly sortieIndex: number | undefined;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly scale: number;
}

const planTransportBerths = function (owned: readonly OwnedTransport[], sortie: readonly OwnedTransport[]): TransportBerth[] {
	const assigned = new Set(sortie.map(function (hull) { return hull.id; }));
	const reserve = owned.filter(function (hull) { return !assigned.has(hull.id); })
		.sort(function (a, b) { return dimensions[b.kind].length - dimensions[a.kind].length; });
	const port = { x: -620, used: 0 }, starboard = { x: 620, used: 0 };
	const racks = reserve.map(function (hull) {
		const rack = port.used <= starboard.used ? port : starboard;
		const slots = hull.kind === 'pod' ? 1 : 2;
		const middle = rack.used + slots / 2;
		rack.used += slots;
		return { hull, x: rack.x, middle };
	});

	// Compress empty space first. Only oversized manifests need smaller hulls.
	const pitch = Math.min(160, 960 / Math.max(1, port.used, starboard.used));
	const beam = sortie.reduce(function (sum, hull) { return sum + dimensions[hull.kind].width; }, 0);
	const count = sortie.length;
	const scale = Math.min(ORBITAL_TRANSPORT_SCALE, pitch / (dimensions.pod.length + 15), 780 / Math.max(1, beam + count * 15));
	const seats = transportSeats(sortie);
	const gap = Math.min(64, (780 - beam * scale) / Math.max(1, count));
	let edge = -(seats <= 4 ? seats * 180 : beam * scale + count * gap) / 2;
	const staged = sortie.map(function (hull, sortieIndex) {
		const span = seats <= 4 ? TRANSPORTS[hull.kind].seats * 180 : dimensions[hull.kind].width * scale + gap;
		const x = edge + span / 2;
		edge += span;
		return { hull, sortieIndex, x, y: parkingHeight, z: 0, scale };
	});
	return [...staged, ...racks.map(function ({ hull, x, middle }) {
		return { hull, sortieIndex: undefined, x, y: parkingHeight, z: -1450 + middle * pitch, scale };
	})];
};

const depart = function (body: Group, berth: TransportBerth, age: number) {
	const lift = MathUtils.smoothstep(age, 0, .5);
	const y = berth.y + 28 * lift;
	if (berth.hull.kind === 'pod') {
		const fall = Math.max(0, age - podDropDelay);
		body.position.set(berth.x, y - 92 * fall ** 2, 555 * MathUtils.smoothstep(age, .18, podDropDelay));
	} else {
		// Integrate smoothstep velocity over the run-up, then coast at full speed.
		const p = MathUtils.clamp((age - .12) / .76, 0, 1);
		const travel = 1060 * (.76 * (p ** 3 - .5 * p ** 4) + Math.max(0, age - .88));
		const drop = Math.max(0, age - 2);
		const bank = (berth.x > 0 ? -1 : 1) * .31 * Math.sin(Math.PI * Math.min(1, drop / 1.6));
		body.position.set(berth.x, y - 140 * drop ** 2, travel);
		body.rotation.set(Math.atan(280 * drop / 1060), 0, bank, 'YXZ');
	}
	return lift;
};

export const createTransportBay = function (bay: Group, owned: readonly OwnedTransport[], sortie: readonly OwnedTransport[]) {
	const parts = createShipParts('#566775', '#f4be67');
	parts.glass.emissiveIntensity = 2.5; parts.glass.color.copy(parts.accent.color); parts.glass.emissive.copy(parts.accent.color);
	const root = parts.group(bay, 'transport-bay'), deck = parts.group(root, 'berth-fixtures');
	const berths = planTransportBerths(owned, sortie);
	const departures: ((seconds: number) => void)[] = [];
	const ships = berths.map(function (berth) {
		const { hull, x, y, z, sortieIndex, scale } = berth;
		const vehicle = createCompanyTransport(hull.kind), body = parts.group(root, hull.id);
		const shape = dimensions[hull.kind], width = shape.width * scale, length = shape.length * scale;
		body.position.set(x, y, z); body.add(vehicle.root);
		vehicle.root.scale.setScalar(scale); vehicle.root.rotation.y = Math.PI;
		vehicle.root.position.z = shape.centerZ * scale;
		const ship = { hull, body, vehicle, berth, sortieIndex };
		if (sortieIndex === undefined) return ship;

		const marking = scale / ORBITAL_TRANSPORT_SCALE;
		const w = width / 2 + 2 * marking, h = length / 2 + 7 * marking;
		parts.box(deck, 'berth-pad', parts.steel, x, y / 2, z, 2 * w, y, 2 * h);
		for (const side of sides) for (const end of sides) {
			parts.box(deck, 'toe-mark', parts.trim, x + side * (w - 7 * marking), y + .2, end * (h - 2 * marking), 8 * marking, .4, 2.5 * marking);
			parts.box(deck, 'edge-mark', parts.trim, x + side * (w - 2 * marking), y + .2, end * (h - 5 * marking), 2 * marking, .4, 9 * marking);
		}
		const lamps = Array.from({ length: 6 }, function (_, i) {
			const light = parts.group(deck, 'launch-guide');
			const lampZ = MathUtils.lerp(h + 10, apronEdge - 9, i / 5);
			for (const side of sides) {
				const lampX = x + side * (w - 5 * marking);
				parts.box(deck, 'lamp-recess', parts.dark, lampX, .45, lampZ, 9 * marking, .9, 10);
				parts.box(light, 'launch-lamp', parts.glass, lampX, 1.3, lampZ, 7 * marking, .8, 8);
			}
			return light;
		});
		departures.push(function (seconds) {
			const time = seconds - sortieIndex * departureInterval;
			const lift = depart(body, berth, time - LAUNCH_TIMING.release);
			vehicle.setThrust(lift);
			const progress = (time - LAUNCH_TIMING.deck) / (LAUNCH_TIMING.release - LAUNCH_TIMING.deck);
			for (const [i, light] of lamps.entries()) light.visible = progress > i / lamps.length;
		});
		return ship;
	});
	parts.batch(deck);
	const setLaunchTime = function (seconds: number) {
		for (const update of departures) update(seconds);
	};
	setLaunchTime(0);
	return {
		ships, lead: ships.find(function (ship) { return ship.sortieIndex === 0; }),
		setLaunchTime,
		dispose: function () { for (const ship of ships) ship.vehicle.dispose(); root.removeFromParent(); root.clear(); parts.dispose(); },
	};
};
