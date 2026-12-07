import { Box3, Vector3, type DirectionalLight, type OrthographicCamera } from 'three';
import type { MissionLighting } from './mission-lighting';

const minimumSpan = 1360;
const minimumDepth = 2190;

export const createBattlefieldShadowFit = function (sun: DirectionalLight) {
	const shadow = sun.shadow;
	const camera = shadow.camera;
	const sunOffset = new Vector3(), towardSun = new Vector3(), right = new Vector3(), up = new Vector3(), ray = new Vector3();
	const point = new Vector3(), projected = new Vector3();
	const bounds = new Box3();
	return function (view: OrthographicCamera, direction: MissionLighting['direction'], low: number, high: number) {
		sunOffset.set(...direction);
		towardSun.copy(sunOffset).normalize();
		right.crossVectors(camera.up, towardSun).normalize();
		up.crossVectors(towardSun, right);
		view.getWorldDirection(ray);
		bounds.makeEmpty();
		let nearestCaster = -Infinity;
		// Slice the view at the lowest ground and highest scenery. Project into
		// light space so an off-screen caster can still shade a visible receiver.
		for (let x = -1; x <= 1; x += 2) for (let y = -1; y <= 1; y += 2) {
			point.set(x, y, 0).unproject(view);
			point.addScaledVector(ray, (low - point.y) / ray.y);
			projected.set(point.dot(right), point.dot(up), point.dot(towardSun));
			bounds.expandByPoint(projected);
			nearestCaster = Math.max(nearestCaster, projected.z + (high - low) / towardSun.y);
			point.addScaledVector(ray, (high - low) / ray.y);
			projected.set(point.dot(right), point.dot(up), point.dot(towardSun));
			bounds.expandByPoint(projected);
		}
		const spanX = Math.max(minimumSpan, bounds.max.x - bounds.min.x);
		const spanY = Math.max(minimumSpan, bounds.max.y - bounds.min.y);
		// Leave a guard band for the normal bias and filter, then snap the
		// center to shadow texels so camera translation doesn't crawl the grid.
		const width = spanX * (1 + 8 / shadow.mapSize.x) + 8;
		const height = spanY * (1 + 8 / shadow.mapSize.y) + 8;
		const texelX = width / shadow.mapSize.x, texelY = height / shadow.mapSize.y;
		const centerX = Math.round((bounds.min.x + bounds.max.x) / (2 * texelX)) * texelX;
		const centerY = Math.round((bounds.min.y + bounds.max.y) / (2 * texelY)) * texelY;
		const lightDepth = Math.max(nearestCaster, bounds.max.z) + camera.near + 8;
		sun.position.copy(right).multiplyScalar(centerX).addScaledVector(up, centerY).addScaledVector(towardSun, lightDepth);
		sun.target.position.copy(sun.position).sub(sunOffset);
		camera.left = -width / 2; camera.right = width / 2;
		camera.bottom = -height / 2; camera.top = height / 2;
		camera.far = Math.max(camera.near + minimumDepth, lightDepth - bounds.min.z + 8);
		shadow.bias = -0.0003 * minimumDepth / (camera.far - camera.near);
		camera.updateProjectionMatrix();
	};
};
