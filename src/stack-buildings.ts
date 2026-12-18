import { Box3, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type DirectionalLight, type Object3D, type Scene } from 'three';
import type { BuildingCover } from './player-cover-contour';

// One fixed world grid for masonry, pipework, tanks and roof furniture. The
// mobile rig stacks use finer detail and keep all sides for independent yaw.
export const stackShadowLayer = 30;
const pitch = 1.6;
interface Part { shape: BufferGeometry; transform: Matrix4; tint: Color; lit: boolean }

// alignCamera always looks down the (1,1,1) diagonal. For an integer texel
// (x,z) on layer y, the pair (x-z,y-z) identifies all texels directly behind
// it. Keep only the front one per building. Its full xyz still participates in
// depth testing against rigs, other buildings, slopes, shot trails and lamps.
const bake = function (parts: Part[]) {
	const bounds = new Box3(), box = new Box3();
	for (const { shape, transform } of parts) {
		if (!shape.boundingBox) shape.computeBoundingBox();
		if (shape.boundingBox) bounds.union(box.copy(shape.boundingBox).applyMatrix4(transform));
	}
	if (bounds.isEmpty()) return;
	const { min, max } = bounds;
	const left = Math.floor((min.x - max.z) / pitch), bottom = Math.floor((min.y - max.z) / pitch);
	const width = Math.ceil((max.x - min.z) / pitch) - left + 1;
	const height = Math.ceil((max.y - min.z) / pitch) - bottom + 1;
	const depth = new Float32Array(width * height).fill(-Infinity);
	const pigment = new Uint32Array(depth.length);
	const normals = new Int8Array(depth.length * 3);
	const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), paint = new Color();
	let count = 0;
	for (const { shape, transform, tint, lit } of parts) {
		const xyz = shape.getAttribute('position'), rgb = shape.getAttribute('color');
		const read = function (target: Vector3, i: number) {
			return target.fromBufferAttribute(xyz, shape.index?.getX(i) ?? i).applyMatrix4(transform).divideScalar(pitch);
		};
		for (let i = 0; i < (shape.index?.count ?? xyz.count); i += 3) {
			read(a, i); read(b, i + 1).sub(a); read(c, i + 2).sub(a);
			const x0 = a.x - a.z - left, y0 = a.y - a.z - bottom;
			const bx = b.x - b.z, by = b.y - b.z, cx = c.x - c.z, cy = c.y - c.z;
			const det = bx * cy - by * cx;
			if (det <= 1e-7) continue;
			const firstX = Math.ceil(x0 + Math.min(0, bx, cx)), lastX = Math.floor(x0 + Math.max(0, bx, cx));
			const firstY = Math.ceil(y0 + Math.min(0, by, cy)), lastY = Math.floor(y0 + Math.max(0, by, cy));
			const color = rgb ? paint.fromBufferAttribute(rgb, shape.index?.getX(i) ?? i).multiply(tint) : tint;
			const hex = color.getHex() | (lit ? 0x1000000 : 0);
			n.crossVectors(b, c).normalize().multiplyScalar(127).round();
			for (let y = firstY; y <= lastY; y++) for (let x = firstX; x <= lastX; x++) {
				const s = ((x - x0) * cy - (y - y0) * cx) / det;
				const t = ((y - y0) * bx - (x - x0) * by) / det;
				if (s < -.000001 || t < -.000001 || s + t > 1.000001) continue;
				const z = a.z + s * b.z + t * c.z;
				const index = y * width + x, previous = depth[index];
				if (previous === undefined || previous >= z) continue;
				if (previous === -Infinity) count++;
				depth[index] = z; pigment[index] = hex;
				normals[3 * index] = n.x; normals[3 * index + 1] = n.y; normals[3 * index + 2] = n.z;
			}
		}
	}
	if (!count) return;
	const position = new Int16Array(3 * count), color = new Uint8Array(4 * count), normal = new Int8Array(3 * count);
	let next = 0;
	for (let i = 0; i < depth.length; i++) {
		const z = depth[i];
		if (z === undefined || z === -Infinity) continue;
		const at = Math.round(z), hex = pigment[i] ?? 0;
		const column = i % width;
		position[next * 3] = left + column + at;
		position[next * 3 + 1] = bottom + Math.floor(i / width) + at;
		position[next * 3 + 2] = at;
		// Retain a thin sun-catching lip on the leading edges of each roof.
		const rim = (normals[i * 3 + 1] ?? 0) > 97 && (z - (depth[i - width] ?? -Infinity) > 2
			|| column === 0 || z - (depth[i - 1] ?? -Infinity) > 2);
		color[next * 4] = hex >> 16 & 255;
		color[next * 4 + 1] = hex >> 8 & 255;
		color[next * 4 + 2] = hex & 255;
		color[next * 4 + 3] = hex > 0xffffff ? 255 : rim ? 128 : 0;
		normal[next * 3] = normals[i * 3] ?? 0;
		normal[next * 3 + 1] = normals[i * 3 + 1] ?? 0;
		normal[next * 3 + 2] = normals[i * 3 + 2] ?? 0;
		next++;
	}
	const stack = new BufferGeometry();
	stack.setAttribute('position', new BufferAttribute(position, 3));
	stack.setAttribute('normal', new BufferAttribute(normal, 3, true));
	stack.setAttribute('pigment', new BufferAttribute(color, 4, true));
	stack.computeBoundingSphere();
	return stack;
};

export const createStackBuildings = function (scene: Scene, sun: DirectionalLight) {
	const sunward = new Vector3();
	const daylight = { value: 1 }, viewport = { value: 1 };
	const material = new ShaderMaterial({
		toneMapped: false, fog: true, lights: true,
		uniforms: { ...UniformsUtils.merge([UniformsLib.lights, UniformsLib.fog]), sunward: { value: sunward }, daylight, viewport },
		vertexShader: `
			#include <common>
			#include <fog_pars_vertex>
			#include <shadowmap_pars_vertex>
			uniform vec3 sunward;
			uniform float daylight, viewport;
			attribute vec4 pigment;
			varying vec4 ink;
			void main() {
				vec4 worldPosition = modelMatrix * vec4(position, 1.);
				vec4 mvPosition = viewMatrix * worldPosition;
				vec3 transformedNormal = mat3(viewMatrix) * normal;
				#include <shadowmap_vertex>
				#include <fog_vertex>
				gl_Position = projectionMatrix * mvPosition;
				// Adjacent projected columns are .707 cells apart, rows .816.
				gl_PointSize = max(1.05, viewport * projectionMatrix[0].x * .5 * ${pitch} * .86);
				float key = dot(normal, sunward);
				float tone = .71 + .19 * normal.y + .39 * max(key, 0.) + .14 * min(key, 0.);
				vec3 surface = pigment.rgb * tone + vec3(0.,.022,.09) * max(0.,1.-tone);
				if (pigment.a > .25) surface += vec3(.15,.134,.09);
				ink = pigment.a > .75 ? vec4(pigment.rgb, 1.) : vec4(surface * daylight, 0.);
			}`,
		fragmentShader: `
			#include <common>
			#include <fog_pars_fragment>
			#include <bsdfs>
			#include <lights_pars_begin>
			#include <shadowmap_pars_fragment>
			#include <shadowmask_pars_fragment>
			varying vec4 ink;
			void main() {
				float shadow = max(ink.a, step(.5, getShadowMask()));
				gl_FragColor = vec4(ink.rgb * mix(.72, 1., shadow), 1.);
				#include <fog_fragment>
			}`,
	});
	material.onBeforeRender = function (renderer) { viewport.value = renderer.domElement.width; };
	const sources = new Map<Mesh, number>();
	const stacks: { owner: Object3D; cloud: Points }[] = [];
	let terrain: readonly BuildingCover[] | undefined;
	const hide = function () {
		for (const [mesh, mask] of sources) mesh.layers.mask = mask;
		for (const { cloud } of stacks) cloud.removeFromParent();
	};
	const release = function () {
		hide(); terrain = undefined;
		for (const { cloud } of stacks) cloud.geometry.dispose();
		sources.clear(); stacks.length = 0;
	};
	// Use the actual cover batches and their per-building bounds. Keep each
	// destructible target and its rubble under its original visibility switch.
	const prepare = function (owners: readonly Object3D[], bounds: readonly Box3[]) {
		const groups = new Map<Box3 | string, Part[]>();
		const center = new Vector3();
		for (const owner of owners) {
			owner.updateWorldMatrix(true, true);
			owner.traverse(function (mesh) {
				if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial || mesh.material instanceof MeshBasicMaterial)) return;
				sources.set(mesh, mesh.layers.mask);
				const instanced = mesh instanceof InstancedMesh;
				for (let i = 0; i < (instanced ? mesh.count : 1); i++) {
					const tint = new Color(), transform = new Matrix4();
					if (instanced) {
						mesh.getMatrixAt(i, transform);
						if (mesh.instanceColor) mesh.getColorAt(i, tint);
					}
					transform.premultiply(mesh.matrixWorld);
					center.setFromMatrixPosition(transform);
					// Unbounded trim must not join distant compounds into one
					// map-sized depth buffer. Keep those pieces in local batches.
					const key = bounds.find(function (box) { return box.containsPoint(center); })
						?? `${Math.floor(center.x / 256)},${Math.floor(center.z / 256)}`;
					const parts = groups.get(key) ?? [];
					parts.push({ shape: mesh.geometry, transform, tint: tint.multiply(mesh.material.color), lit: mesh.material instanceof MeshBasicMaterial });
					groups.set(key, parts);
				}
			});
		}
		const first = owners[0];
		if (!first) return;
		const owner = first instanceof Mesh ? first.parent ?? first : first;
		for (const parts of groups.values()) {
			const shape = bake(parts);
			if (!shape) continue;
			const cloud = new Points(shape, material);
			cloud.name = 'industrial-stack'; cloud.receiveShadow = true;
			cloud.matrixAutoUpdate = false;
			cloud.matrix.copy(owner.matrixWorld).invert().scale(new Vector3(pitch, pitch, pitch));
			stacks.push({ owner, cloud });
		}
	};
	return {
		show: function (cover: readonly BuildingCover[] | undefined) {
			if (terrain !== cover) {
				release(); terrain = cover;
				for (const building of cover ?? []) {
					prepare(building.roots, building.parent ? [] : building.bounds);
					const rubble = building.parent?.getObjectByName('facility-rubble');
					if (rubble) prepare([rubble], []);
				}
				const crane = scene.getObjectByName('ore-crane');
				if (crane) prepare([crane], []);
			}
			sunward.copy(sun.position).sub(sun.target.position).normalize();
			daylight.value = Math.min(1, .48 + sun.intensity * .15);
			for (const mesh of sources.keys()) mesh.layers.set(stackShadowLayer);
			for (const { owner, cloud } of stacks) owner.add(cloud);
		},
		hide, release,
		dispose: function () { release(); material.dispose(); },
	};
};
