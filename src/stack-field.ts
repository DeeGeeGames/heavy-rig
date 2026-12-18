import { MeshStandardMaterial } from 'three';
import type { TerrainBakeSource } from './terrain-bake';

// Keep the mission's road and signage atlas, terrain relief and shadow map.
// Stamp the soil in fixed world cells so the specks travel with the ground.
const groundInk = `
	vec2 grainCell = floor(earthPoint.xz / 2.4);
	float chip = paintHash(grainCell);
	float stripe = paintHash(floor(grainCell / vec2(3., 1.)));
	float grainPatch = paintWash(floor(grainCell / 2.) * vec2(.083, .12));
	float luma = dot(earth, vec3(.27,.58,.15));
	float strata = floor((luma + .044 * (grainPatch - .5) + .013 * (stripe - .5)) * 19. + .5) / 19.;
	// Use the planet's own pigments. Preserve Cinder's deep purple shadows
	// while keeping snow, grasses and crystal fields distinct.
	vec3 substrate = earthPigments[0];
	float rust = smoothstep(.10, .15, substrate.r - substrate.g);
	vec3 lo = mix(earthPigments[2] * .74, vec3(.28,.20,.255), rust);
	vec3 hi = mix(earthPigments[3] * 1.08, vec3(.865,.574,.375), rust);
	float middle = dot(substrate, vec3(.27,.58,.15));
	vec3 clay = mix(lo, hi, clamp(.5 + (strata - middle) * 2.42, 0., 1.));
	clay += .47 * (earth - soil);
	if (stripe > .979 && chip > .13) clay += vec3(.085,.067,.038);
	if (stripe < .028 && chip > .28) clay *= vec3(.80,.80,.86);
	if (chip > .994) clay += vec3(.125,.09,.06);
	vec3 asphalt = vec3(.76,.965,1.075) * floor(earth * 21. + .5) / 21.;
	vec3 paint = mix(clay, asphalt, markings.a * (1. - smoothstep(.028,.115,earth.r - earth.g)));
	paint = mix(paint, floor(earth * 18. + .5) / 18., smoothstep(.43,.56,luma) * markings.a);
	// Preserve the lettering and paint runs when the road atlas recedes.
	float stripeInk = smoothstep(.415,.57,max(earth.g, earth.b));
	vec3 roadInk = earth.r > earth.b ? vec3(.95,.78,.49) : vec3(.60,.83,.82);
	paint = mix(paint,roadInk, stripeInk * .76 * step(.88,markings.a));
	#ifdef USE_COLOR
		paint *= .55 + .45 * vColor.rgb;
	#endif
	// Bands of cool reflected light under the sun-facing castings.
	float light = getShadowMask();
	vec3 shade = mix(vec3(.56, .62, .80), vec3(.76,.81,.88), step(.36,light));
	paint *= mix(shade, vec3(1.), step(.74,light));
	outgoingLight = sRGBTransferEOTF(vec4(paint * daylight, 1.)).rgb;
	#include <opaque_fragment>`;

export const createStackGround = function () {
	const daylight = { value: 1 };
	let terrain: TerrainBakeSource | undefined;
	let original: MeshStandardMaterial | undefined;
	let painted: MeshStandardMaterial | undefined;
	const release = function () { painted?.dispose(); painted = undefined; terrain = undefined; original = undefined; };
	return {
		show: function (source: TerrainBakeSource | undefined, key: number) {
			if (terrain !== source) release();
			if (!source?.paintGround || !source.ground.material.map) return;
			if (!painted) {
				terrain = source;
				original = source.ground.material;
				painted = new MeshStandardMaterial({ map: original.map, vertexColors: original.vertexColors, toneMapped: false });
				source.paintGround(painted);
				const prepare = painted.onBeforeCompile, cacheKey = painted.customProgramCacheKey();
				painted.customProgramCacheKey = function () { return cacheKey + '/stacked'; };
				painted.onBeforeCompile = function (shader, renderer) {
					prepare.call(this, shader, renderer);
					shader.uniforms['daylight'] = daylight;
					shader.fragmentShader = shader.fragmentShader
						.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nuniform float daylight;')
						.replace('#include <opaque_fragment>', groundInk);
				};
			}
			daylight.value = Math.min(1, .48 + key * .15);
			source.ground.material = painted;
		},
		release,
		hide: function () { if (terrain && original) terrain.ground.material = original; },
		dispose: release,
	};
};

// Use the same unfiltered depth as fog and headlights for one-pixel external
// contours. Preserve luminous tracers, muzzle flashes and aiming marks.
export const fieldInk = `
	vec3 inkField(vec3 color, float depth) {
		vec2 texel = 1. / vec2(textureSize(fieldDepth, 0));
		vec2 x = vec2(texel.x,0.), y = vec2(0.,texel.y);
		vec4 nearDepth = vec4(textureLod(fieldDepth, uvScreen-x, 0.).r, textureLod(fieldDepth, uvScreen+x, 0.).r,
			textureLod(fieldDepth, uvScreen-y, 0.).r, textureLod(fieldDepth, uvScreen+y, 0.).r);
		// Opposite samples cancel the slope of a continuous surface even
		// when a screen pixel covers several meters of rising ground.
		vec2 crease = depth * 2. - nearDepth.xz - nearDepth.yw;
		float delta = max(crease.x, crease.y) * 2. * length(clipToWorld[2].xyz);
		float edge = smoothstep(5., 14., delta);
		float luma = dot(color,vec3(.25,.62,.13));
		vec3 tint = mix(vec3(.026,.038,.082), vec3(.035,.012,-.022), smoothstep(.14,.72,luma));
		color = clamp(mix(vec3(luma),color,1.095) + tint * .56, 0., 1.);
		color = floor(color * 31. + .5) / 31.;
		return mix(color,vec3(.062,.087,.145), edge * .83 * (1. - smoothstep(.55,.79,luma)));
	}`;
