import { expect, test } from 'bun:test';
import { Box3, Group, Vector3 } from 'three';
import { LAUNCH_TIMING } from '../src/launch-timing';
import { createWayfarer } from '../src/launch-ships';
import { createPlateCache } from '../src/stack-plates';
import { createTransportBay } from '../src/transport-bay';
import type { OwnedTransport } from '../src/transports';

const inventory = function (pods: number, shuttles: number, dropships: number): OwnedTransport[] {
	const fleet: OwnedTransport[] = [];
	for (const [kind, count] of [['dropship', dropships], ['shuttle', shuttles], ['pod', pods]] as const) {
		for (let i = 0; i < count; i++) fleet.push({ id: `transport-${fleet.length + 1}`, kind });
	}
	return fleet;
};

const checkClearance = function (bay: ReturnType<typeof createTransportBay>) {
	const hulls: Box3[] = [];
	for (const { body, sortieIndex } of bay.ships) {
		const bounds = new Box3().setFromObject(body, true);
		if (sortieIndex === undefined) {
			const x = Math.sign(body.position.x) * 620;
			const garage = new Box3(new Vector3(x - 220, 0, -1450), new Vector3(x + 220, 135, -490));
			expect(garage.containsBox(bounds)).toBe(true);
		} else {
			if (bounds.min.z <= 1440) {
				expect(bounds.min.x).toBeGreaterThan(-400);
				expect(bounds.max.x).toBeLessThan(400);
			}
			if (bounds.min.z <= 360) {
				expect(bounds.min.y).toBeGreaterThanOrEqual(0);
				expect(bounds.min.z).toBeGreaterThan(-2050);
			}
		}
		expect(hulls.some(function (other) { return bounds.intersectsBox(other); })).toBe(false);
		hulls.push(bounds);
	}
};

test('carrier and transport hulls fit the sprite budget and repeat ships share their plates', function () {
	const carrier = createWayfarer();
	const fleet = inventory(2, 1, 1);
	const bay = createTransportBay(carrier.bay, fleet, []);
	const cache = createPlateCache();
	try {
		// An oversized hull silently falls back to the solid model, even
		// when all of its smaller parts still fit.
		const stacked = cache.parts(carrier.root).map(function (part) {
			const plate = cache.get(part);
			if (!plate) throw new Error('Missing stacked part for ' + part.source.name);
			return { name: part.source.name, plate };
		});
		const hulls = ['slipway', 'company-dropship-vehicle', 'company-shuttle-vehicle', 'capsule'];
		for (const hull of hulls) expect(stacked.some(function (part) { return part.name === hull + '-surfaces'; })).toBe(true);
		const pods = stacked.filter(function (part) { return part.name === 'capsule-surfaces'; });
		expect(pods).toHaveLength(2);
		expect(pods[0]?.plate).toBe(pods[1]?.plate);
	} finally {
		cache.dispose(); bay.dispose(); carrier.dispose();
	}
});

test('legal sorties stage abreast at full scale and migrated fleets share one scale with the garages', function () {
	for (const fleet of [inventory(12, 0, 0), inventory(10, 1, 0), inventory(4, 2, 1), inventory(0, 2, 2), inventory(20, 0, 0), inventory(28, 0, 0)]) {
		const sortie = [...fleet].reverse().slice(0, 4);
		const parent = new Group(), bay = createTransportBay(parent, fleet, sortie);
		try {
			expect(bay.lead?.hull.id).toBe(sortie[0]?.id);
			const scales = new Set(bay.ships.map(function (ship) { return ship.vehicle.root.scale.x; }));
			expect(scales.size).toBe(1);
			if (fleet.length <= 12) expect(scales.has(.4)).toBe(true);
			if (fleet.length === 28) expect(bay.lead?.berth.scale).toBeLessThan(.4);
			expect(bay.ships.map(function (ship) { return ship.hull.id; }).sort()).toEqual(fleet.map(function (hull) { return hull.id; }).sort());
			const staged = bay.ships.filter(function (ship) { return ship.sortieIndex !== undefined; });
			expect(staged.map(function (ship) { return ship.hull; })).toEqual(sortie);
			let edge = -400;
			for (const { body } of staged) {
				expect(body.position.z).toBe(0);
				expect(body.position.x).toBeGreaterThan(edge);
				edge = body.position.x;
			}
			for (const { body, berth } of bay.ships) {
				const bounds = new Box3().setFromObject(body, true);
				expect(bounds.max.y - berth.y).toBeLessThanOrEqual(276 * berth.scale + .001);
			}
			bay.lead?.vehicle.setRamp(1);
			checkClearance(bay);
		} finally { bay.dispose(); }
		expect(parent.children).toHaveLength(0);
	}
});

test('travel keeps the slipway empty even with a full or oversized inventory', function () {
	for (const fleet of [[], inventory(12, 0, 0), inventory(0, 6, 0), inventory(4, 2, 1), inventory(20, 0, 0)]) {
		const parent = new Group(), bay = createTransportBay(parent, fleet, []);
		try {
			bay.setLaunchTime(7);
			expect(bay.ships).toHaveLength(fleet.length);
			expect(bay.lead).toBeUndefined();
			expect(parent.getObjectByName('launch-guide')).toBeUndefined();
			for (const { sortieIndex, berth } of bay.ships) {
				expect(sortieIndex).toBeUndefined();
				if (fleet.length <= 12) expect(berth.scale).toBe(.4);
			}
			checkClearance(bay);
		} finally { bay.dispose(); }
	}
});

test('mixed launches use seat lanes, stagger lift and clear the floor before dropping', function () {
	const fleet = inventory(2, 1, 0);
	const parent = new Group(), bay = createTransportBay(parent, fleet, fleet);
	try {
		expect(bay.ships.map(function (ship) { return ship.berth.x; })).toEqual([-180, 90, 270]);
		const guides = parent.getObjectsByProperty('name', 'launch-guide');
		expect(guides).toHaveLength(18);
		bay.setLaunchTime(3.6);
		expect(guides.filter(function (light) { return light.visible; })).toHaveLength(3);
		const release = LAUNCH_TIMING.release;
		bay.setLaunchTime(release + .4);
		expect(bay.lead?.body.position.y).toBeGreaterThan(4.2);
		expect(bay.ships[1]?.body.position.y).toBe(4.2);
		bay.setLaunchTime(release + .86);
		bay.setLaunchTime(release + 2.06);
		expect(bay.ships[1]?.body.position.z).toBeCloseTo(555);
		expect(bay.ships[1]?.body.position.y).toBeCloseTo(32.2);
		expect(bay.lead?.body.position.z).toBeGreaterThan(1440);
		bay.setLaunchTime(release + 3.2);
		expect(bay.ships.every(function (ship) { return ship.body.position.y < 0; })).toBe(true);
		bay.setLaunchTime(0);
		expect(guides.every(function (light) { return !light.visible; })).toBe(true);
		expect(bay.lead?.body.rotation.x).toBe(0);
	} finally { bay.dispose(); }
});

test('pods and ferries clear adjacent hulls, deck and bow tips throughout departure', function () {
	for (const fleet of [inventory(2, 1, 0), inventory(0, 2, 2), inventory(0, 0, 5)]) {
		const bay = createTransportBay(new Group(), fleet, fleet);
		try {
			for (let frame = 0; frame <= 90; frame++) {
				bay.setLaunchTime(LAUNCH_TIMING.release + frame / 20);
				checkClearance(bay);
			}
		} finally { bay.dispose(); }
	}
});
