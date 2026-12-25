import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { acceptContract, createCampaign, getContracts, getTransmission, parseCampaign, parseSavedCompany } from '../src/campaign';
import { createCombatRuntime } from '../src/combat-runtime';
import { beginDeployment } from '../src/company';
import { createDialogue, narrativeFrame } from '../src/dialogue';
import { createBayLesson, createEscapeBay, type BayStep } from '../src/escape-bay';
import { stockPackage } from '../src/hardpoints';
import { completeEscape, createEscape, INTRO_FRAMES, INTRO_LINES } from '../src/intro';
import { distance } from '../src/simulation';

test('narrative finishes typing before its full hold and fade, then starts the next line empty', function () {
	const first = INTRO_LINES[0];
	const typedAt = first.length / 10;
	expect(narrativeFrame(INTRO_LINES, 0).text).toBe('');
	expect(narrativeFrame(INTRO_LINES, 1).text).toBe(first.slice(0, 10));
	expect(narrativeFrame(INTRO_LINES, typedAt + 1.99)).toMatchObject({ text: first, opacity: 1, done: false });
	expect(narrativeFrame(INTRO_LINES, typedAt + 2.5)).toMatchObject({ text: first, opacity: 0.5 });
	expect(narrativeFrame(INTRO_LINES, typedAt + 3)).toMatchObject({ index: 1, text: '', opacity: 1 });
	const duration = INTRO_LINES.reduce(function (sum, line) { return sum + line.length / 10 + 3; }, 0);
	expect(narrativeFrame(INTRO_LINES, duration + 0.01).done).toBe(true);
});

test('manual dialogue holds each line until the player advances it', function () {
	const dialogue = createDialogue(['Borrowed rig.', 'Borrowed time.'], 'manual');
	expect(dialogue.update(1, false).view.text).toBe('Borrowed r');
	expect(dialogue.update(0, true).view).toMatchObject({ text: 'Borrowed rig.', action: 'NEXT LINE' });
	expect(dialogue.update(60, false).view).toMatchObject({ text: 'Borrowed rig.', opacity: 1, done: false });
	expect(dialogue.update(0, true).view).toMatchObject({ index: 1, text: '', action: 'REVEAL TEXT' });
	expect(dialogue.update(60, false).view).toMatchObject({ text: 'Borrowed time.', opacity: 1, done: false, action: 'CONTINUE' });
	expect(dialogue.update(0, true).view.done).toBe(true);
});

test('current companies preserve escape completion and earlier campaign versions are ignored', function () {
	const fresh = createCampaign(123);
	expect(fresh.introComplete).toBe(false);
	expect(parseCampaign(JSON.stringify(fresh)).introComplete).toBe(false);
	const completed = { ...fresh, introComplete: true };
	expect(parseCampaign(JSON.stringify(completed))).toEqual(completed);
	const incompatible = { ...completed, version: 8, credits: 9000 };
	expect(parseSavedCompany(incompatible)).toBeUndefined();
	const oldCompany = parseCampaign(JSON.stringify(incompatible));
	expect(oldCompany.version).toBe(fresh.version);
	expect(oldCompany.introComplete).toBe(false);
	expect(oldCompany.credits).toBe(fresh.credits);
});

test('the escaped rig survives save and reload and leads the first company deployment', function () {
	for (const frame of INTRO_FRAMES) {
		const fresh = createCampaign(317, 'campaign');
		const saved = completeEscape(fresh, frame);
		const restored = parseSavedCompany(JSON.parse(JSON.stringify(saved)));
		if (!restored) throw new Error('Escape completion must produce a valid company save');
		expect(restored.fleet).toEqual([{
			frameId: frame, integrity: 100, ...stockPackage(frame),
			build: { rarity: 'Common', points: 3, slots: 1, tuning: { armor: 0, cooling: 0, mobility: 0, fireRate: 0 }, equipment: [] },
		}]);
		expect(restored.selectedFrame).toBe(frame);
		expect(restored.credits).toBe(fresh.credits);
		expect(getTransmission(restored)?.offers).toHaveLength(1);
		const [contract] = getContracts(restored);
		if (!contract) throw new Error('Missing opening company contract');
		expect(beginDeployment(acceptContract(restored, contract.id)).deployed?.frameId).toBe(frame);
	}
});

for (const meridian of [false, true]) for (const frame of INTRO_FRAMES) test(`${frame} can escape ${meridian ? 'Meridian at night' : 'the practice bay'} without killing the guards`, async function () {
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	await world.initialize();
	try {
		if (meridian) {
			const bay = combat.attach(createEscapeBay(frame, true));
			const lesson = createBayLesson('breakout');
			const gate = bay.mission?.map.extraction;
			if (!gate || !bay.mission?.bayExitOpen) throw new Error('The stolen rig must have a clear exit');
			let crossed = false, before: BayStep | undefined;
			combat.setEnabled(true);
			combat.setControls(function () {
				const drive = { drive: 1, turn: 0, stop: false };
				before = { time: bay.time, turret: bay.player.turret, fire: [], sprint: false, drive, aimX: 0, manualAim: false, device: 'keyboard' };
				return lesson.prepare({ ...drive, aim: gate, fire: [], coolant: false });
			});
			combat.setHooks({ afterStep: function () {
				if (before && lesson.finishStep(bay, before) === 'leave-bay') crossed = true;
			} });
			for (let tick = 0; tick < 60 * 10 && !crossed; tick++) world.update(1 / 60);
			expect(crossed).toBe(true);
			combat.setHooks({});
		}
		const state = combat.attach(createEscape(frame, meridian));
		expect(state.player.headlightsOn).toBe(meridian);
		expect(state.enemies.every(function (guard) { return guard.crew && guard.crew.rank !== 'veteran'; })).toBe(true);
		const mission = state.mission;
		if (!mission) throw new Error('Escape must have an evacuation point');
		expect(mission.map.width * mission.map.height).toBeCloseTo(2600 * 2000 * 3, 5);
		expect(state.player.x).toBeLessThan(mission.map.width / 4);
		expect(state.player.y).toBeLessThan(mission.map.height / 4);
		expect(mission.map.extraction.x).toBeGreaterThan(mission.map.width * 0.75);
		expect(mission.map.extraction.y).toBeGreaterThan(mission.map.height * 0.75);
		combat.setEnabled(true);
		combat.setControls(function () {
			return { drive: 0, turn: 0, throttleTarget: Math.min(1, distance(state.player, mission.map.extraction) / 170), stop: distance(state.player, mission.map.extraction) < 70, aim: mission.map.extraction, fire: [false, false, false, false], coolant: false };
		});
		for (let tick = 0; tick < 60 * 70 && state.outcome === 'playing'; tick++) {
			world.update(1 / 60);
			if (state.time < 7) {
				expect(state.enemies.every(function (enemy) { return !enemy.engaged; })).toBe(true);
				expect(state.stats.damageTaken).toBe(0);
			}
		}
		expect(state.outcome).toBe('won');
		expect(state.kills).toBe(0);
		expect(state.spawned).toBe(0);
		expect(state.stats.shotsFired).toBe(0);
		expect(state.player.hp).toBeGreaterThan(0);
		const time = state.time;
		combat.setEnabled(false); world.update(1);
		expect(state.time).toBe(time);
	} finally { await world.dispose(); }
});
