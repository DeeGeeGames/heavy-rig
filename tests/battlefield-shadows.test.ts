import { expect, test } from 'bun:test';
import { DirectionalLight, OrthographicCamera, Raycaster, Vector2, Vector3 } from 'three';
import { createBattlefieldShadowFit } from '../src/battlefield-shadows';
import { missionLighting } from '../src/mission-lighting';

test('live shadows cover a wide, offset view and casters outside it at dusk', function () {
	const view = new OrthographicCamera(-1500, 1500, 760, -700, 0.1, 6000);
	view.position.set(4200, 1200, 5300);
	view.lookAt(3000, 0, 4100);
	view.setViewOffset(1600, 900, -120, 80, 1600, 900);
	view.updateMatrixWorld(true);
	const sun = new DirectionalLight();
	sun.shadow.mapSize.set(1024, 1024);
	sun.shadow.camera.near = 10;
	const towardSun = new Vector3(...missionLighting('dusk').direction).normalize();
	const fit = createBattlefieldShadowFit(sun);
	fit(view, missionLighting('dusk').direction, -80, 300);
	sun.updateMatrixWorld(true);
	sun.target.updateMatrixWorld(true);
	sun.shadow.updateMatrices(sun);

	const ray = new Raycaster();
	const expectInShadowMap = function (point: Vector3) {
		const { x, y, z } = point.clone().applyMatrix4(sun.shadow.matrix);
		for (const value of [x, y, z]) {
			expect(value).toBeGreaterThan(0);
			expect(value).toBeLessThan(1);
		}
	};
	for (const x of [-1, 1]) for (const y of [-1, 1]) {
		ray.setFromCamera(new Vector2(x, y), view);
		for (const elevation of [-80, 300]) {
			expectInShadowMap(ray.ray.at((elevation - ray.ray.origin.y) / ray.ray.direction.y, new Vector3()));
		}
	}
	ray.setFromCamera(new Vector2(-1, 0), view);
	const receiver = ray.ray.at(-ray.ray.origin.y / ray.ray.direction.y, new Vector3());
	const caster = receiver.clone().addScaledVector(towardSun, 250 / towardSun.y);
	expect(Math.abs(caster.clone().project(view).x)).toBeGreaterThan(1);
	expectInShadowMap(caster);
});
