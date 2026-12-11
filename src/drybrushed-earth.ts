import { Color, MeshStandardMaterial, RepeatWrapping, Texture, Vector2, Vector4 } from 'three';
import { DRY_EARTH_PALETTES } from './biome-ground';
import type { MissionMap } from './campaign-types';
import type { MissionGroundPaint } from './mission-ground-paint';
import { randomSource } from './universe';

const detail: { value: Texture | null } = { value: null };

// Each kilometer of soil uses the same amount of texture detail at combat zoom.
// Share the decoded pigment mask across sorties and retain the clay if it fails to load.
export const loadDrybrushedEarth = async function (url = './assets/terrain/drybrushed-earth.png') {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
		if (!response.ok) throw new Error(`Ground texture returned ${response.status}`);
		const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
		const texture = new Texture(bitmap);
		texture.wrapS = texture.wrapT = RepeatWrapping;
		texture.anisotropy = 4;
		texture.needsUpdate = true;
		detail.value = texture;
		return function () {
			if (detail.value === texture) detail.value = null;
			texture.dispose(); bitmap.close();
		};
	} catch (error: unknown) {
		console.warn('Drybrushed ground detail unavailable.', error);
		return undefined;
	}
};

export const applyDrybrushedEarth = function (material: MeshStandardMaterial, map: MissionMap, markings: MissionGroundPaint) {
	const paint = DRY_EARTH_PALETTES[map.biome];
	const phase = randomSource(map.seed ^ 0x134bbe76);
	const offset = new Vector2(phase() * 17, phase() * 17);
	// The field painters composite in sRGB. Keep their premultiplied coverage
	// through filtering, then convert the completed ground color for Three's lights.
	const pigments = [paint.clay, paint.stone, paint.wash, paint.chalk].map(function (hex) {
		return new Color(hex).convertLinearToSRGB();
	});
	const { prints } = markings;
	material.customProgramCacheKey = function () { return prints ? 'drybrushed-earth/prints' : 'drybrushed-earth'; };
	material.onBeforeCompile = function (shader) {
		shader.uniforms['earthDetail'] = detail;
		shader.uniforms['earthOffset'] = { value: offset };
		shader.uniforms['earthPigments'] = { value: pigments };
		shader.uniforms['fieldSize'] = { value: new Vector2(map.width, map.height) };
		if (prints) {
			shader.uniforms['fieldPrint'] = { value: prints.atlas };
			shader.uniforms['printIndex'] = { value: prints.lookup };
			shader.uniforms['printLayout'] = { value: new Vector4(prints.cellMeters, prints.pitch, prints.inner, prints.gutter) };
		}
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 earthPoint;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nearthPoint = (modelMatrix * vec4(transformed, 1.)).xyz;');
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>
		varying vec3 earthPoint;
		uniform sampler2D earthDetail;
		uniform vec2 earthOffset, fieldSize;
		uniform vec3 earthPigments[4];
		${prints ? 'uniform sampler2D fieldPrint, printIndex; uniform vec4 printLayout;' : ''}`)
			.replace('#include <map_fragment>', `
		vec2 tile = earthPoint.xz * .001 + earthOffset;
		vec2 drift = sin(vec2(tile.x * 2.1 + tile.y * 1.3, tile.y * 2.6 - tile.x * 1.7));
		float field = dot(drift, vec2(.61, .39));
		vec2 alternate = mat2(.966, .259, -.259, .966) * tile * .87 + vec2(.39, .61);
		vec3 mask = mix(texture2D(earthDetail, tile + .055 * drift).rgb,
			texture2D(earthDetail, alternate).rgb, smoothstep(-.32, .32, field));
		vec3 soil = mix(earthPigments[0], earthPigments[1], mask.b);
		soil = mix(soil, earthPigments[2], mask.g);
		soil = mix(soil, earthPigments[3], mask.r);
		soil *= 1. + .025 * field + .014 * clamp(earthPoint.y / 100., -1., 1.);
		// Carry markings that touch the seam briefly into the scenery without
		// stretching the last texel or repeating the playable field's roads.
		vec2 overflow = vMapUv - clamp(vMapUv, 0., 1.);
		vec2 fieldUv = vMapUv - 2. * overflow;
		vec4 markings = texture2D(map, fieldUv);
		${prints ? `
		vec2 grid = vec2(textureSize(printIndex, 0));
		vec2 cell = clamp(vec2(fieldUv.x, 1. - fieldUv.y) * fieldSize / printLayout.x, vec2(0.), grid - .0001);
		vec2 dx = dFdx(cell) * printLayout.z, dy = dFdy(cell) * printLayout.z;
		float footprint = max(length(dx), length(dy));
		vec2 slot = round(texelFetch(printIndex, ivec2(cell), 0).rg * 255.);
		if (slot.x > 0. && footprint < 4.) {
			vec2 atlasSize = vec2(textureSize(fieldPrint, 0));
			vec2 address = ((slot - 1.) * printLayout.y + printLayout.w + fract(cell) * printLayout.z) / atlasSize;
			vec2 grad = vec2(1., -1.) / atlasSize;
			vec4 ink = textureGrad(fieldPrint, vec2(address.x, 1. - address.y), dx * grad, dy * grad);
			markings = mix(ink, markings, smoothstep(2.5, 4., footprint));
		}` : ''}
		markings *= 1. - smoothstep(0., 64., length(overflow * fieldSize));
		diffuseColor.rgb *= sRGBTransferEOTF(vec4(markings.rgb + soil * (1. - markings.a), 1.)).rgb;`);
	};
};
