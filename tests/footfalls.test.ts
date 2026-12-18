import { expect, test } from 'bun:test';
import { footfallSurface } from '../src/footfall-effects';
import { createFootfallSampler } from '../src/footfalls';
import { advanceGaits, createGait, createGaits } from '../src/gait';
import { createEscape } from '../src/intro';

test('a slow authored stride straddling a road uses each planted foot once, including between draws', function () {
	const state = createEscape('kestrel');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing escape map');
	map.biome = 'tundra';
	map.terrain = { roads: [[{ x: 500, y: 600 }, { x: 1400, y: 600 }]], obstacles: [] };
	const body = { x: 900, y: 655, angle: 0 };
	Object.assign(state.player, body);
	const fallback = createGaits(state);
	const surfaces: string[] = [];
	const sample = createFootfallSampler(function (state, { foot }) { surfaces.push(footfallSurface(state.mission?.map, foot)); });
	const pose = function (lifted?: 0 | 1, reset = false) {
		const gait = createGait(body);
		gait.travelSpeed = 1.125; gait.motion.impact = .047;
		if (lifted !== undefined) gait.feet[lifted].lift = .2;
		state.time += 1 / 60;
		state.authoredPose = { body, gait, selected: 'walk', time: state.time, clips: [] };
		return sample(state, fallback, reset);
	};
	expect(pose(0)).toBe(false);
	expect(pose(1)).toBe(true);
	expect(pose()).toBe(true);
	expect(pose()).toBe(false);
	pose(1);
	expect(pose(undefined, true)).toBe(false);
	expect(surfaces).toEqual(['pavement', 'tundra']);
});

test('an unseen walker leaves no trail and a spotted walker never triggers player audio', function () {
	const state = createEscape('kestrel');
	const [near, far] = state.enemies;
	if (!near || !far) throw new Error('Missing patrol');
	state.enemies = [near, far];
	Object.assign(near, { x: 550, y: 220, angle: 0 });
	Object.assign(far, { x: 3600, y: 220, angle: 0 });
	const contacts: number[] = [];
	const sample = createFootfallSampler(function (_state, { foot }) { contacts.push(foot.x); });
	let gaits = createGaits(state);
	for (let i = 0; i < 120; i++) {
		state.time += 1 / 60;
		near.x++; far.x++;
		gaits = advanceGaits(gaits, state);
		expect(sample(state, gaits, false)).toBe(false);
	}
	expect(contacts.length).toBeGreaterThan(0);
	expect(Math.max(...contacts)).toBeLessThan(1000);
});
