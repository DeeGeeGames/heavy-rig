import { Group, Mesh, type PerspectiveCamera } from 'three';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';

// The controller watches the pod lanes from behind a low instrument shelf.
// Mount the foreground on the camera so the sill stays below the flight line.
export const createLaunchBooth = function (camera: PerspectiveCamera) {
	const parts = createShipParts('#4c5963', '#dc702a');
	const { beam, box, cylinder, steel, trim, dark, recess, glass, accent, piston } = parts;
	trim.color.set('#dec7a1'); glass.color.set('#ffa54c'); glass.emissive.set('#ffa54c');
	piston.color.setRGB(.31, 2.5, 1.75);
	const root = new Group(); root.name = 'launch-control'; camera.add(root);
	const frame = parts.group(root, 'windshield');
	beam(frame, 'mullion', dark, [-23, 128, 0], [19, -86, 0], 9, 8);
	beam(frame, 'gasket', recess, [-18, 128, 0], [24, -86, 0], 2, 7);
	beam(frame, 'sill-brace', dark, [-12, -87, 0], [10, -51, 0], 7, 8);
	for (let i = 0; i < 7; i++) cylinder(frame, 'bolt', 1.2, 1, steel, 15 - 5.9 * i, -65 + 30 * i, 4, 'z');
	box(root, 'sill', recess, 0, -98, 0, 920, 33, 8);
	box(root, 'sill-trim', steel, 0, -83, 3, 920, 2, 5);
	box(root, 'sill-piping', accent, 0, -85, 4, 920, 1, 5);
	const desk = parts.group(root, 'console');
	desk.position.set(0, -94, 5); desk.rotation.x = -.63;
	box(desk, 'fascia', dark, 0, -13, 0, 920, 38, 9);
	for (const x of [-164, -118, -26, 20, 66, 112, 158]) {
		box(desk, 'bank', recess, x, -3, 5, 43, 14, 2);
		for (let i = 0; i < 4; i++) {
			box(desk, 'indicator', i === 3 ? piston : glass, x - 16 + i * 5, 1, 6, 3.5, 2.5, 1);
			box(desk, 'switch', steel, x - 16 + i * 5, -5, 7, 2, 5, 3);
		}
		cylinder(desk, 'dial', 4.5, 3, steel, x + 10, -2, 7, 'z');
		box(desk, 'pointer', trim, x + 11, -1, 9, 1, 3, 1).rotation.z = -.6;
	}
	const cup = parts.group(root, 'crew-flask');
	cup.position.set(-72, -80, 6);
	cylinder(cup, 'holder', 7.3, 8, dark, 0, -6, 0);
	cylinder(cup, 'enamel', 6.4, 15, trim, 0, 3, 0);
	cylinder(cup, 'stripe', 6.5, 2, accent, 0, 6, 0);
	cylinder(cup, 'lid', 6.8, 2, dark, 0, 11, 0);
	box(cup, 'handle', trim, -9, 3, 0, 1.4, 9, 2);
	for (const y of [-1, 7]) box(cup, 'lug', trim, -7, y, 0, 4, 1.3, 2);
	parts.batch(root);
	finishMiniature(root, 'structure');
	root.traverse(function (part) {
		if (part instanceof Mesh) { part.castShadow = false; part.receiveShadow = false; }
	});
	const setVisible = function (visible: boolean) {
		root.visible = visible;
		if (!visible) return;
		root.position.z = -40;
		root.scale.setScalar(.4 * Math.tan(camera.fov * Math.PI / 360));
		root.rotation.z = -.026;
		frame.position.x = -90 * camera.aspect;
		frame.visible = camera.aspect > 1.28;
		cup.visible = camera.aspect > 1;
	};
	return { setVisible, dispose: function () { root.removeFromParent(); parts.dispose(); } };
};
