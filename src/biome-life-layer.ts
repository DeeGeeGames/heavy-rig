import { Group, InstancedMesh, Line, Mesh, Points, Sprite, Texture, type BufferGeometry, type Material } from 'three';
import type { Point } from './simulation';

export interface BiomeLife {
	readonly staticArt: Group;
	readonly liveArt: Group;
	update: (time: number, observer: Point, inSight: (point: Point) => boolean) => void;
	dispose: () => void;
}

// Both groups belong to one mission. The terrain atlas takes the stationary
// group, while the live group keeps its own depth-tested animation.
export const createBiomeLifeLayer = function () {
	const staticArt = new Group(), liveArt = new Group();
	const dispose = function () {
		const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), textures = new Set<Texture>();
		for (const group of [staticArt, liveArt]) {
			group.traverse(function (node) {
				if (node instanceof Mesh || node instanceof Line || node instanceof Points) geometries.add(node.geometry);
				else if (!(node instanceof Sprite)) return;
				// Three shares the quad geometry between sprites in every scene.
				for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
				if (node instanceof InstancedMesh) node.dispose();
			});
			group.removeFromParent();
			group.clear();
		}
		for (const material of materials) {
			for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
			material.dispose();
		}
		for (const geometry of geometries) geometry.dispose();
		for (const texture of textures) texture.dispose();
	};
	return { staticArt, liveArt, dispose };
};
