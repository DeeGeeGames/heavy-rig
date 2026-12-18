import {
	BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, NearestFilter, Mesh, MeshBasicMaterial,
	PlaneGeometry, RGBAFormat, ShaderMaterial, Sprite, SpriteMaterial, UniformsLib, UniformsUtils, type Group,
} from 'three';
import { stagePoint } from './frontier-life-art';
import type { WaterMainSite } from './frontier-life-sites';
import type { FieldTerrain } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';

const tau = Math.PI * 2;
const wrap = function (value: number) { return value - Math.floor(value); };
const soft = function (value: number) {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
};
const bell = function (value: number) { return Math.exp(-value * value); };
const envelope = function (age: number, rise: number, fade: number) { return soft(age / rise) * soft((1 - age) / fade); };

const hash = function (x: number, y: number, variant: number) {
	const v = Math.imul(x + variant * 11, 374761393) ^ Math.imul(y + variant * 23, 668265263);
	return ((Math.imul(v ^ v >>> 13, 1274126177) ^ v >>> 16) >>> 0) / 4294967296;
};
const noise = function (x: number, y: number, variant: number) {
	const a = Math.floor(x), b = Math.floor(y), u = soft(x - a), v = soft(y - b);
	const low = hash(a, b, variant) * (1 - u) + hash(a + 1, b, variant) * u;
	const high = hash(a, b + 1, variant) * (1 - u) + hash(a + 1, b + 1, variant) * u;
	return low * (1 - v) + high * v;
};
const wispTexture = function (variant: number) {
	const n = 48, rgbAlpha = new Uint8Array(n * n * 4).fill(255);
	for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) {
		const x = (col + .5) / n * 2 - 1, y = (row + .5) / n * 2 - 1;
		const r = Math.hypot(x, y), cloud = noise(x * 2.75, y * 3.25, variant);
		const tooth = noise(x * 7, y * 8.1, variant + 3), fold = noise(x * 4.25, y * 5.2, variant + 7);
		const eddy = soft((1 - r * (.83 + cloud * .22)) / .78);
		const core = (.32 + cloud * .68) * (.49 + tooth * .51) * (.57 + fold * .43) * (1.07 - r * .18);
		rgbAlpha[(row * n + col) * 4 + 3] = Math.round(15 * eddy * core * soft((.99 - r) / .14)) * 17;
	}
	const tex = new DataTexture(rgbAlpha, n, n, RGBAFormat);
	tex.minFilter = NearestFilter;
	tex.magFilter = NearestFilter;
	tex.needsUpdate = true;
	return tex;
};

type Random = () => number;

const wisps = function (root: Group, terrain: FieldTerrain) {
	const maps = [wispTexture(1), wispTexture(4), wispTexture(9)] as const;
	let plate: PlaneGeometry | undefined;
	const flat = function (color: number, variant: number) {
		plate ??= new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
		const item = new Mesh(plate, new MeshBasicMaterial({ color, map: maps[variant] ?? maps[0],
			transparent: true, depthWrite: false, opacity: 0 }));
		root.add(item);
		return item;
	};
	const puff = function (color: number, variant: number) {
		const item = new Sprite(new SpriteMaterial({ color, map: maps[variant] ?? maps[0], transparent: true, depthWrite: false, opacity: 0 }));
		root.add(item);
		return item;
	};
	const drift = function (mesh: Mesh<PlaneGeometry, MeshBasicMaterial>, from: Point, to: Point, lift: number, length: number, width: number, opacity: number) {
		mesh.position.set(from.x, groundHeight(terrain, from) + lift, from.y);
		mesh.rotation.y = Math.atan2(from.y - to.y, to.x - from.x);
		mesh.scale.set(length, 1, width);
		mesh.material.opacity = opacity;
	};
	return { flat, puff, drift };
};

export const makeDustVeil = function (root: Group, terrain: FieldTerrain, { at, side, span }: WaterMainSite, random: Random) {
	root.name = 'Meridian shoulder dust veil';
	const { flat, puff, drift } = wisps(root, terrain);
	const colors = [0xccb186, 0xc0a27a, 0xdfbf95] as const;
	const dust = Array.from({ length: 11 }, function (_, i) {
		const mesh = flat(colors[i % 3] ?? colors[0], i % 3);
		return { mesh, phase: i / 11, beat: random() * tau, jitter: (random() - .5) * 132,
			length: 40 + random() * 76, width: 13 + random() * 27 };
	});
	// Several overlapping filaments lift and cross the pipe as one warm veil.
	const veil = Array.from({ length: 6 }, function (_, i) {
		const color = i % 2 ? 0xd8b385 : 0xe2be92;
		return { mesh: flat(color, i % 3), spray: puff(color, i % 3), step: (i - 2.5) / 10, bend: random() * tau, size: 69 + random() * 48 };
	});
	return function (seconds: number) {
		const p = seconds * tau / 6;
		const gust = .12 + .88 * soft((Math.cos(p - 2.22) + .22) / 1.16);
		for (const { mesh, phase, beat, jitter, length, width } of dust) {
			const age = wrap(seconds / 6 + phase);
			const trail = function (u: number) {
				return at((-325 + 650 * u) * span, -side * (120 - 400 * u + jitter + Math.sin(3.2 * u + p + beat) * 12));
			};
			const streak = Math.sin(beat) ** 2;
			drift(mesh, trail(age), trail(age + .015), 3 + 5 * streak, length, width,
				(.21 + .16 * streak) * gust * envelope(age, .16, .18));
		}
		const age = wrap(seconds / 6 + .137);
		const swell = soft((age - .14) / .20) * soft((.86 - age) / .32);
		for (const { mesh, spray, step, bend, size } of veil) {
			const path = function (t: number) {
				return at((-195 + 388 * t + step * 120) * span, -side * (104 - 431 * t + step * 122 + Math.sin(p + bend) * 5 - step * step * 22));
			};
			const near = path(age), gust = Math.sin(bend) ** 2;
			drift(mesh, near, path(age + .014), 8 + 3 * gust, size * (1.24 + age * .9), size * .62, swell * (.55 + .13 * gust));
			spray.position.set(near.x, groundHeight(terrain, near) + 12 + 10 * gust + age * 9, near.y);
			spray.scale.set(size * (1.35 + age * .26), size * .34, 1);
			spray.material.rotation = -.19 + Math.sin(p + bend) * .12;
			spray.material.opacity = swell * (.85 + .15 * Math.sin(p + bend)) * (.48 - Math.abs(step) * .6);
		}
	};
};

export const makeVentSteam = function (root: Group, terrain: FieldTerrain, origin: Point, random: Random) {
	root.name = 'Cinder fissure steam';
	const { puff } = wisps(root, terrain);
	const ground = groundHeight(terrain, origin);
	const stream = Array.from({ length: 21 }, function (_, i) {
		const sprite = puff(i % 3 === 1 ? 0xc8c7c1 : 0xebe8df, i % 3);
		return { sprite, phase: (i + random() * .3) / 21, bend: random() * tau, energy: .72 + random() * .48, side: random() * 2 - 1 };
	});
	return function (seconds: number) {
		const clock = seconds * tau / 6;
		for (const { sprite, phase, bend, energy, side } of stream) {
			const age = wrap(seconds / 3 + phase);
			const right = age ** 1.37 * (64 + 22 * Math.sin(clock * 2 + age * 5)) + age * 15 * Math.sin(age * 12 + bend);
			const near = age * (8 + 10 * side + 7 * Math.sin(clock + bend));
			const at = stagePoint(origin, right, near);
			const rise = 145 * age + Math.sin(clock * 2 + phase * tau) * 3.8 * age;
			sprite.position.set(at.x, ground + 3 + rise, at.y);
			const size = (7.2 + age * 35) * energy;
			sprite.scale.set(size * (.72 + age * .64), size * (1.64 - age * .38), 1);
			sprite.material.rotation = -.13 - age * .57 + age * .5 * Math.sin(bend + clock);
			sprite.material.opacity = (.45 + .13 * Math.sin(bend) ** 2) * envelope(age, .065, .55);
		}
	};
};

const snowPath = function (origin: Point, age: number, lane: number, clock: number) {
	const right = -306 + age * 635;
	const near = 72 + lane + 58 * bell((right + 23) / 106) - 77 * bell((right - 146) / 79)
		+ 12 * Math.sin(clock + age * 8) * bell((right - 150) / 180);
	return stagePoint(origin, right, near);
};

const snowCurl = function (root: Group, terrain: FieldTerrain, origin: Point) {
	const clock = { value: 0 };
	for (const [start, end, lane, breadth, strength] of [[-118, 211, 14, 31, 1], [-33, 267, 49, 23, .69]] as const) {
		const positions: number[] = [], uv: number[] = [], index: number[] = [];
		const path = function (u: number) {
			const right = start + (end - start) * u;
			const near = 86 + lane + 45 * bell((right + 18) / 99) - 67 * bell((right - 135) / 82) + 6 * Math.sin(9 * u + lane);
			return stagePoint(origin, right, near);
		};
		for (let i = 0; i <= 30; i++) {
			const t = i / 30, p = path(t), q = path(t + .015);
			const dx = q.x - p.x, dy = q.y - p.y, length = Math.hypot(dx, dy);
			const width = breadth * (.75 + .25 * Math.sin(Math.PI * t) + .17 * Math.sin(t * 16));
			for (const [side, across] of [[-1, 0], [1, 1]] as const) {
				const x = p.x - dy / length * width * side, y = p.y + dx / length * width * side;
				const lift = 3 + 8 * bell((t - .63) / .24) * (1 - across * .57);
				positions.push(x - origin.x, groundHeight(terrain, { x, y }) + lift, y - origin.y);
				uv.push(t, across);
			}
			if (i < 30) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
		}
		const shape = new BufferGeometry();
		shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
		shape.setAttribute('uv', new Float32BufferAttribute(uv, 2));
		shape.setIndex(index);
		const mat = new ShaderMaterial({
			transparent: true, depthWrite: false, side: DoubleSide, fog: true,
			uniforms: {
				...UniformsUtils.clone(UniformsLib.fog), clock, strength: { value: strength },
				iceShade: { value: new Color(0x598295) }, glint: { value: new Color(0xeff8f5) },
			},
			vertexShader: `
				#include <fog_pars_vertex>
				varying vec2 filament;
				void main() {
					filament = uv;
					vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
					gl_Position = projectionMatrix * mvPosition;
					#include <fog_vertex>
				}
			`,
			fragmentShader: `
				#include <fog_pars_fragment>
				varying vec2 filament;
				uniform float clock;
				uniform float strength;
				uniform vec3 iceShade;
				uniform vec3 glint;
				void main() {
					vec2 cell = (floor(filament * vec2(156., 18.)) + .5) / vec2(156., 18.);
					float t = cell.x;
					float slip = 36.0 * t - clock * 3.0;
					float curl = cell.y + .09 * sin(slip) * sin(t * 12.0 + clock);
					float edge = smoothstep(.04, .35, curl) * (1.0 - smoothstep(.62, .96, curl));
					float taper = smoothstep(0.0, .3, t) * (1.0 - smoothstep(.65, 1.0, t));
					float rough = .57 + .24 * sin(slip + curl * 19.0) + .15 * sin(93.6 * t - 8.0 * clock + curl * 32.0);
					float core = (curl - .59 + .055 * sin(18.0 * t - 2.0 * clock)) * 5.25;
					float shine = exp(-core * core);
					float alpha = strength * taper * edge * (.13 + rough * (.26 + shine * .28));
					gl_FragColor = vec4(mix(iceShade, glint, .18 + .40 * min(2., floor(shine * 3.))), floor(alpha * 16. + .5) / 16.);
					#include <tonemapping_fragment>
					#include <colorspace_fragment>
					#include <fog_fragment>
				}
			`,
		});
		const ribbon = new Mesh(shape, mat);
		ribbon.position.set(origin.x, 0, origin.y);
		ribbon.name = 'snow curling into the lee of the shelter';
		root.add(ribbon);
	}
	return clock;
};

export const makeSpindrift = function (root: Group, terrain: FieldTerrain, origin: Point, random: Random) {
	root.name = 'Borealis shelter spindrift';
	const { flat, puff, drift } = wisps(root, terrain);
	const leeClock = snowCurl(root, terrain, origin);
	const trails = Array.from({ length: 17 }, function (_, i) {
		const mesh = flat(i % 3 === 1 ? 0xd6e9ed : 0xf2f7f4, i % 3);
		return { mesh, phase: (i + random() * .5) / 17, lane: -18 + random() * 60,
			swell: random() * tau, length: 34 + random() * 78, width: 14 + random() * 28 };
	});
	const grains = Array.from({ length: 14 }, function (_, i) {
		const grain = puff(i % 2 ? 0xfbfcf6 : 0xd7ecec, i % 3);
		return { grain, phase: random(), lane: -24 + random() * 74, salt: random() * tau, size: 2 + random() * 3.4 };
	});
	return function (seconds: number) {
		const clock = seconds * tau / 6;
		leeClock.value = clock;
		for (const { mesh, phase, lane, swell, length, width } of trails) {
			const age = wrap(seconds / 3 + phase), right = -306 + age * 635;
			const eddy = bell((right - 110) / 122);
			const ripple = .37 + .63 * (Math.sin(clock + swell) * .5 + .5);
			const opacity = envelope(age, .12, .24) * (.39 + eddy * .61) * (.39 + .36 * Math.sin(swell + 1) ** 2);
			drift(mesh, snowPath(origin, age, lane, clock), snowPath(origin, age + .014, lane, clock),
				2 + eddy * (3 + 8 * Math.sin(swell) ** 2), length, width, ripple * opacity);
		}
		for (const { grain, phase, lane, salt, size } of grains) {
			const age = wrap(seconds / 3 + phase), right = -306 + age * 635;
			const at = snowPath(origin, age, lane, clock), eddy = bell((right - 122) / 115);
			const lift = 1.5 + (1.5 + eddy * 21) * Math.sin(age * 8 + salt) ** 2;
			grain.position.set(at.x, groundHeight(terrain, at) + lift, at.y);
			grain.scale.set(size * 1.45, size * .75, 1);
			grain.material.rotation = -.24 + .32 * Math.sin(clock + salt);
			grain.material.opacity = envelope(age, .14, .22) * (.19 + eddy * .43) * (1 + .24 * Math.sin(clock * 3 + salt));
		}
	};
};
