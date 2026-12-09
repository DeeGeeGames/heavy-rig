import { Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, type Material, type OrthographicCamera, type Scene, type WebGLRenderer } from 'three';

interface DepthMaterial { readonly value: MeshDepthMaterial; readonly release: () => void }

export const createSceneDepth = function (renderer: WebGLRenderer) {
	const cache = new Map<Material, DepthMaterial>();
	const hidden = new MeshBasicMaterial({ visible: false });
	const originals = new Map<Mesh, Material | Material[]>();
	const depthMaterial = function (source: Material) {
		if (!source.visible || !source.depthWrite) return hidden;
		// Keep exact material semantics for cutouts, displacement, and custom
		// shaders. Ordinary opaque paint does not need to evaluate light or fog.
		if (!(source instanceof MeshStandardMaterial || source instanceof MeshBasicMaterial)
			|| source.transparent || source.alphaTest > 0 || source.alphaHash || source.alphaToCoverage
			|| (source instanceof MeshStandardMaterial && source.displacementMap)) return source;
		let entry = cache.get(source);
		if (!entry) {
			const value = new MeshDepthMaterial({ colorWrite: false });
			const release = function () {
				cache.delete(source);
				source.removeEventListener('dispose', release);
				value.dispose();
			};
			entry = { value, release };
			cache.set(source, entry);
			source.addEventListener('dispose', release);
		}
		const depth = entry.value;
		depth.side = source.side;
		depth.depthTest = source.depthTest; depth.depthFunc = source.depthFunc;
		depth.polygonOffset = source.polygonOffset;
		depth.polygonOffsetFactor = source.polygonOffsetFactor; depth.polygonOffsetUnits = source.polygonOffsetUnits;
		depth.clippingPlanes = source.clippingPlanes; depth.clipIntersection = source.clipIntersection;
		depth.wireframe = source.wireframe;
		return depth;
	};
	return {
		draw: function (scene: Scene, camera: OrthographicCamera) {
			const background = scene.background;
			try {
				scene.background = null;
				scene.traverseVisible(function (node) {
					if (!(node instanceof Mesh)) return;
					originals.set(node, node.material);
					node.material = Array.isArray(node.material) ? node.material.map(depthMaterial) : depthMaterial(node.material);
				});
				renderer.render(scene, camera);
			} finally {
				for (const [mesh, material] of originals) mesh.material = material;
				originals.clear();
				scene.background = background;
			}
		},
		dispose: function () { for (const entry of cache.values()) entry.release(); hidden.dispose(); },
	};
};
