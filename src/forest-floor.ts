import { BufferGeometry, Color, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, ZeroFactor } from 'three';
import type { TerrainMap } from './biome-layout';
import { forestStation, type ForestClearing } from './forest-approach';
import { groundHeight } from './terrain-elevation';

// Ground washes follow the local slope all the way across a clearing. The outer
// ring fades into the underlying forest pigment and the open carriageway.
export const forestFloor = function (map: TerrainMap, clearing: ForestClearing, random: () => number) {
	const positions: number[] = [], colors: number[] = [], indices: number[] = [], tint = new Color();
	const patch = function (along: number, across: number, width: number, depth: number, color: number, opacity: number, tilt = 0) {
		const phase = random() * 5, samples = 20, bands = Math.max(2, Math.ceil(Math.max(width, depth) / 32));
		tint.setHex(color);
		const vertex = function (r: number, n: number, alpha: number) {
			const p = forestStation(clearing, r, n);
			const index = positions.length / 3;
			positions.push(p.x, groundHeight(map.terrain, p) + .65, p.y);
			colors.push(tint.r, tint.g, tint.b, alpha);
			return index;
		};
		const center = vertex(along, across, opacity), first = center + 1;
		for (let band = 1; band <= bands; band++) {
			const radius = band / bands;
			const alpha = opacity * (1 - .24 * radius) * Math.min(1, (1 - radius) / .38);
			for (let i = 0; i < samples; i++) {
				const a = i / samples * 2 * Math.PI;
				const wobble = 1 + .10 * Math.sin(3 * a + phase) + .08 * Math.cos(5 * a - phase) + .04 * Math.sin(9 * a);
				const x = width * radius * wobble * Math.cos(a), y = depth * radius * wobble * Math.sin(a);
				const at = vertex(along + x * Math.cos(tilt) - y * Math.sin(tilt), across + x * Math.sin(tilt) + y * Math.cos(tilt), alpha);
				const next = first + (band - 1) * samples + (i + 1) % samples;
				if (band === 1) indices.push(center, at, next);
				else indices.push(at - samples, at, next, at - samples, next, next - samples);
			}
		}
	};
	const mesh = function () {
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
		geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
		geometry.setIndex(indices);
		// Preserve the terrain atlas alpha, which identifies precise ground depth under a rig's feet.
		const result = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, forceSinglePass: true,
			blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
			side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
		result.name = 'elderholt-forest-floor-and-cutover';
		result.renderOrder = 1;
		return result;
	};
	return { patch, mesh };
};
