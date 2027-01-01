import type { Group } from 'three';
import type { createShipParts } from './launch-ship-parts';

type Parts = ReturnType<typeof createShipParts>;
const sides = [-1, 1] as const;

// A raised duct with a dark well and crossed stators. The Ox inlet is
// offset outboard of its bell to clear the lifting arch.
export const liftIntake = function (parts: Parts, root: Group, x: number, y: number, z: number, radius: number) {
	const { cylinder, box, dark, piston, recess, steel } = parts;
	cylinder(root, 'duct-seat', radius, 8, dark, x, y, z);
	cylinder(root, 'duct-rim', radius * .91, 3, piston, x, y + 4, z);
	cylinder(root, 'duct-well', radius * .8, 2, recess, x, y + 5, z);
	for (let i = 0; i < 3; i++) {
		box(root, 'stator', steel, x, y + 6.5, z, radius * 1.56, 1.5, radius * .13).rotation.y = Math.PI * i / 3;
	}
	cylinder(root, 'impeller', radius * .32, 4, dark, x, y + 7, z);
	cylinder(root, 'impeller-cap', radius * .2, 3, piston, x, y + 9, z);
};

// The liner is visible from the aisle as the door closes. The outside has
// two stiffened plates with paired catches and a central locking spindle.
// Taper both faces towards the toe so the lowered ramp sits on the ground.
export const buildFerryRamp = function (parts: Parts, ramp: Group, half: number, length: number) {
	const { box, hull, cylinder, steel, accent, dark, recess, piston } = parts;
	hull(ramp, 'ramp-armature', dark, 'z', 0, [[0, -2, 2, half], [length - 29, -2, 2, half], [length, -.3, .3, half - 4]]);
	box(ramp, 'walkway', steel, 0, 0, length / 2, 2 * half - 16, .8, length - 5);
	for (const side of sides) {
		const center = side * half / 2;
		box(ramp, 'ramp-edge', accent, side * (half - 8), .6, length / 2, 5, 1, length - 9);
		box(ramp, 'inset-track', dark, center, .5, length / 2, half * .65, .5, length - 11);
		for (let z = 13; z < length - 5; z += 14) box(ramp, 'tread', piston, center, 1, z, half * .54, .8, 5);
		const width = half * .5 - 5;
		hull(ramp, 'door-plate', steel, 'z', center, [[7, -4, 1, width - 9], [16, -4, 1.5, width],
			[length - 32, -4, 1.5, width], [length - 13, -1.7, .9, width - 9]]);
		// Side latches sit at the ends of the diagonal load paths.
		for (const sign of sides) {
			const dz = sign * 27;
			box(ramp, 'stiffener', dark, center, -5.6, 63 + dz * .72, half * .62, 1.8, 7).rotation.y = -sign * side * .38;
			box(ramp, 'lock', recess, side * (half - 23), -6, 63 + dz * 1.34, 25, 2, 16);
			box(ramp, 'lock-handle', piston, side * (half - 23), -7, 63 + dz * 1.34, 15, 1.5, 6);
		}
		box(ramp, 'latch-rail', dark, center, -5.8, 63, half - 16, 2.6, 17);
		box(ramp, 'ram', piston, center, -7.5, 63, half * .42, 2, 6);
		box(ramp, 'latch-jaw', accent, side * half * .76, -7, 63, 21, 4, 13);
		box(ramp, 'jack-seat', dark, side * half * .7, -5.5, 14, 46, 3, 16);
		for (const dx of [-12, 0, 12]) {
			box(ramp, 'caution', accent, side * (half * .7 + dx), -7.5, 14, 6, 1.5, 13).rotation.y = side * .45;
		}
	}
	box(ramp, 'spindle-socket', dark, 0, -6, 63, 35, 3, 34);
	cylinder(ramp, 'spindle', 14, 2, accent, 0, -7.5, 63);
	cylinder(ramp, 'spindle-hub', 9, 1.5, recess, 0, -8.5, 63);
	box(ramp, 'release-handle', piston, 0, -9.5, 63, 5, 1, 15);
};
