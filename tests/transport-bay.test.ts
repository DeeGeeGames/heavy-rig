import { expect, test } from 'bun:test';
import { Box3, Group, Vector3 } from 'three';
import { createTransportBay } from '../src/transport-bay';
import type { OwnedTransport } from '../src/transports';

const inventory = function (pods: number, shuttles: number, dropships: number): OwnedTransport[] {
	const fleet: OwnedTransport[] = [];
	for (const [kind, count] of [['dropship', dropships], ['shuttle', shuttles], ['pod', pods]] as const) {
		for (let i = 0; i < count; i++) fleet.push({ id: `transport-${fleet.length + 1}`, kind });
	}
	return fleet;
};

test('full and grandfathered carrier loads fit between the galleries and leave every assigned hull a clear exit', function () {
	// Use the real meshes, including landing feet, lift modules and the lead's
	// extended ramp. Z grows out through the starboard portal at 453.
	const interior = new Box3(new Vector3(-391.5, 0, -283), new Vector3(391.5, 286, 439));
	for (const fleet of [inventory(12, 0, 0), inventory(10, 1, 0), inventory(4, 2, 1), inventory(0, 2, 2), inventory(20, 0, 0)]) {
		const sortie = [...fleet].reverse().slice(0, 4);
		const parent = new Group(), bay = createTransportBay(parent, fleet, sortie);
		try {
			expect(bay.lead?.hull.id).toBe(sortie[0]?.id);
			const scales = new Set(bay.ships.map(function (ship) { return ship.vehicle.root.scale.x; }));
			expect(scales.size).toBe(1);
			if (fleet.length <= 12) expect(scales.has(.4)).toBe(true);
			expect(bay.ships.map(function (ship) { return ship.hull.id; }).sort()).toEqual(fleet.map(function (hull) { return hull.id; }).sort());
			bay.lead?.vehicle.setRamp(1, 1);
			const hulls = bay.ships.map(function (ship) { return { ship, bounds: new Box3().setFromObject(ship.body, true) }; });
			for (const { ship, bounds } of hulls) {
				expect(interior.containsBox(bounds)).toBe(true);
				const swept = bounds.clone();
				if (ship.sortieIndex !== undefined) {
					expect(sortie[ship.sortieIndex]?.id).toBe(ship.hull.id);
					swept.max.z = 650;
				}
				expect(hulls.some(function (other) { return other.ship !== ship && swept.intersectsBox(other.bounds); })).toBe(false);
			}
		} finally { bay.dispose(); }
		expect(parent.children).toHaveLength(0);
	}
});

test('travel displays only the carrier’s inventory, including an empty bay', function () {
	for (const fleet of [inventory(0, 0, 0), inventory(4, 2, 1)]) {
		const bay = createTransportBay(new Group(), fleet, []);
		try {
			expect(bay.ships).toHaveLength(fleet.length);
			expect(bay.lead).toBeUndefined();
			expect(bay.ships.every(function (ship) { return ship.sortieIndex === undefined; })).toBe(true);
		} finally { bay.dispose(); }
	}
});
