import { Group } from 'three';
import { DROPSHIP_WIDTH, podBerthZ, shuttleBeamScale } from './launch-berths';
import { createShipParts } from './launch-ship-parts';
import { createCompanyTransport } from './launch-ships';
import { TRANSPORTS, type OwnedTransport, type TransportId, type TransportKind } from './transports';

const ORBITAL_TRANSPORT_SCALE = .4;
const rowWidth = 780;
const frontZ = 225, rearZ = -125, shelfHeight = 99;
const apronEdge = 439;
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
	readonly yaw: number;
	readonly scale: number;
}

const placeRow = function (row: readonly OwnedTransport[], upper: boolean, scale: number, assigned: ReadonlyMap<TransportId, number>): TransportBerth[] {
	const footprint = function (hull: OwnedTransport, yaw: number) {
		const { width, length } = dimensions[hull.kind];
		return scale * (width * Math.cos(yaw) + length * Math.sin(yaw));
	};
	const parkingAngle = function (hull: OwnedTransport) { return assigned.has(hull.id) ? 0 : .16; };
	// Relax the angle for dense rows so the landers' feet and closed hatches
	// clear their neighbors and the service galleries on both sides of the bay.
	const angledWidth = row.reduce(function (sum, hull) { return sum + footprint(hull, parkingAngle(hull)); }, 0);
	const canAngle = angledWidth + (row.length - 1) * 20 * scale <= rowWidth;
	const slots = row.map(function (hull) {
		const yaw = canAngle ? parkingAngle(hull) : 0;
		return { hull, yaw, width: footprint(hull, yaw) };
	});
	const beam = slots.reduce(function (sum, slot) { return sum + slot.width; }, 0);
	const gap = Math.min(row.length === 3 ? 90 : 64, (rowWidth - beam) / Math.max(1, row.length - 1));
	let edge = -(beam + Math.max(0, row.length - 1) * gap) / 2;
	return slots.map(function ({ hull, yaw, width }) {
		const x = edge + width / 2;
		edge += width + gap;
		return { hull, sortieIndex: assigned.get(hull.id), x, y: (upper ? shelfHeight : 2) + 2.2, z: upper ? rearZ : frontZ, yaw, scale };
	});
};

const planTransportBerths = function (owned: readonly OwnedTransport[], sortie: readonly OwnedTransport[]): TransportBerth[] {
	const assigned = new Map(sortie.map(function (hull, index) { return [hull.id, index] as const; }));
	const featured = sortie[0] ?? owned[0];
	if (!featured) return [];
	const ready = sortie.length ? sortie : [featured];
	// Within the twelve-seat purchase limit, any four-rig sortie fits abreast,
	// even with two four-seat dropships and two two-seat shuttles.
	const frontCount = owned.length <= 3 ? owned.length : Math.max(ready.length, Math.floor(owned.length / 2));
	const reserve = owned.filter(function (hull) { return hull.id !== featured.id && !assigned.has(hull.id); })
		.sort(function (a, b) {
			return Number(a.kind === featured.kind) - Number(b.kind === featured.kind) || TRANSPORTS[a.kind].seats - TRANSPORTS[b.kind].seats;
		});
	const front = [...ready.slice(1), ...reserve.slice(0, frontCount - ready.length)];
	front.splice(Math.floor((frontCount - 1) / 2), 0, featured);
	const rear = reserve.slice(frontCount - ready.length);
	// Move the widest hull away from the side gantries for the exterior shot.
	rear.sort(function (a, b) { return dimensions[b.kind].width - dimensions[a.kind].width; });
	const widest = rear.shift();
	if (widest) rear.splice(Math.floor(rear.length / 2), 0, widest);
	// Migrated companies may own more than today's twelve-seat purchase limit.
	// Leave fifteen hull-space units per gap in the wider row and use that
	// scale for both rows and their passengers.
	const minimumBeam = function (row: readonly OwnedTransport[]) {
		return row.reduce(function (sum, hull) { return sum + dimensions[hull.kind].width; }, 0) + 15 * Math.max(0, row.length - 1);
	};
	const scale = Math.min(ORBITAL_TRANSPORT_SCALE, rowWidth / Math.max(minimumBeam(front), minimumBeam(rear)));
	return [...placeRow(front, false, scale, assigned), ...placeRow(rear, true, scale, assigned)];
};

type ShipParts = ReturnType<typeof createShipParts>;

const buildFlightDeck = function (parts: ShipParts, deck: Group) {
	const { box, steel, trim, dark, glass } = parts;
	// Cover the coincident tops of the carrier's raft and walking surface.
	box(deck, 'apron', steel, 0, 1.35, -8, 913, 1, 896);
	for (const side of sides) {
		box(deck, 'edge-stripe', trim, side * 377, 2.24, 36, 3, .6, 779);
		for (const z of [-275, -174, -73, 28, 129, 230, 331]) {
			box(deck, 'tie-down-pocket', dark, side * 364, 2.3, z, 9, .6, 17);
			box(deck, 'tie-down-bar', trim, side * 364, 2.9, z, 7, 1, 3);
		}
	}
	box(deck, 'upper-deck', steel, 0, shelfHeight - 5, rearZ, 782, 10, 257);
	box(deck, 'deck-nosing', dark, 0, shelfHeight - 11, rearZ + 124.5, 784, 16, 11);
	for (const x of [-368, -180, 0, 180, 368]) {
		box(deck, 'pillar', dark, x, 44, rearZ + 84, 12, 88, 18);
		parts.beam(deck, 'deck-knee', trim, [x - 34, 0, rearZ + 84], [x, 68, rearZ + 84], 7, 8);
	}
	for (const x of [-354, -227, -92, 92, 227, 354]) box(deck, 'rim-marker', glass, x, shelfHeight - 9, rearZ + 131.5, 23, 3, 2);
};

export const createTransportBay = function (bay: Group, owned: readonly OwnedTransport[], sortie: readonly OwnedTransport[]) {
	const parts = createShipParts('#566775', '#f4be67');
	const root = parts.group(bay, 'transport-bay'), deck = parts.group(root, 'berth-fixtures');
	const berths = planTransportBerths(owned, sortie);
	buildFlightDeck(parts, deck);
	const lamps: Group[] = [];
	const movingShadows: { body: Group; shadow: Group; width: number; length: number }[] = [];
	const ships = berths.map(function (berth) {
		const { hull, x, y, z, sortieIndex, scale } = berth;
		const vehicle = createCompanyTransport(hull.kind), body = parts.group(root, hull.id);
		const shape = dimensions[hull.kind], width = shape.width * scale, length = shape.length * scale;
		body.position.set(x, y, z); body.rotation.y = berth.yaw; body.add(vehicle.root);
		vehicle.root.scale.setScalar(scale); vehicle.root.rotation.y = Math.PI;
		vehicle.root.position.z = shape.centerZ * scale;
		const marking = scale / ORBITAL_TRANSPORT_SCALE;
		const w = width / 2 + 2 * marking, h = length / 2 + 7 * marking;
		parts.box(deck, 'berth-pad', parts.steel, x, y - 1.5, z, 2 * w, 1.2, 2 * h);
		for (const side of sides) for (const end of sides) {
			parts.box(deck, 'toe-mark', parts.trim, x + side * (w - 6 * marking), y - .6, z + end * (h - 2 * marking), 11 * marking, 1, 2.5 * marking);
			parts.box(deck, 'edge-mark', parts.trim, x + side * (w - 2 * marking), y - .6, z + end * (h - 5 * marking), 2.5 * marking, 1, 9 * marking);
		}
		if (sortieIndex === undefined) {
			const shadow = parts.cylinder(deck, 'parked-shadow', 1, .6, parts.dark, x, y - .5, z);
			shadow.scale.set(width * .43, .6, length * .44); shadow.rotation.y = berth.yaw;
		} else {
			const shadow = parts.group(deck, 'departing-shadow');
			shadow.position.set(x, y - .5, z); shadow.scale.set(width * .43, 1, length * .44);
			parts.cylinder(shadow, 'contact-shadow', 1, .6, parts.dark, 0, 0, 0);
			movingShadows.push({ body, shadow, width, length });
		}
		if (sortieIndex === 0) {
			for (let i = 0; i < 6; i++) {
				const light = parts.group(deck, 'launch-guide');
				const lampZ = z + h + 8 + (436 - z - h - 8) * i / 5;
				for (const side of sides) {
					const lampX = x + side * (w - 5 * marking);
					parts.box(deck, 'lamp-recess', parts.dark, lampX, 3.3, lampZ, 9 * marking, 2.8, 10);
					parts.box(light, 'launch-lamp', parts.accent, lampX, 4.9, lampZ, 7 * marking, 1, 8);
				}
				light.visible = false; lamps.push(light);
			}
		}
		return { hull, body, vehicle, berth, sortieIndex };
	});
	parts.batch(deck);
	return {
		ships, lead: ships.find(function (ship) { return ship.sortieIndex === 0; }),
		setLaunchProgress: function (progress: number) {
			for (const [i, light] of lamps.entries()) light.visible = progress > i / 6;
			for (const { body, shadow, width, length } of movingShadows) {
				const near = body.position.z - length * .44, far = Math.min(apronEdge, body.position.z + length * .44);
				shadow.visible = near < far;
				if (!shadow.visible) continue;
				shadow.position.x = body.position.x; shadow.position.z = (near + far) / 2;
				const lift = Math.min(1, Math.max(0, (body.position.y - 4.2) / 28));
				shadow.scale.set(width * (.43 + .06 * lift), 1, (far - near) / 2);
			}
		},
		dispose: function () { for (const ship of ships) ship.vehicle.dispose(); root.removeFromParent(); root.clear(); parts.dispose(); },
	};
};
