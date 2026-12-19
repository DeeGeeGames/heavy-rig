import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createCombatRuntime } from '../src/combat-runtime';
import { createEscapeBay } from '../src/escape-bay';
import { createTouchFacing, createTouchDrive, createTouchTargeting, visibleTouchContacts, type TouchContact } from '../src/touch-controls';
import { createMissionState, createState, movementStep, type Point } from '../src/simulation';
import { FACILITY_TARGET_ID } from '../src/missions';

const contact = function (id: number, x: number): TouchContact { return { id, point: { x, y: 100 }, screen: { x, y: 100 }, label: 'SCOUT' }; };

test('touch lock follows identity, clears on empty ground or contact loss, and never transfers silently', function () {
	const targeting = createTouchTargeting();
	targeting.select({ x: 100, y: 100 }, [contact(1, 100), contact(2, 150)]);
	expect(targeting.resolve([contact(1, 140), contact(2, 100)])?.point.x).toBe(140);
	expect(targeting.resolve([contact(2, 100)])).toBeUndefined();
	expect(targeting.resolve([contact(1, 100), contact(2, 150)])).toBeUndefined();
	targeting.cycle([contact(1, 100), contact(2, 150)], { x: 0, y: 100 });
	expect(targeting.resolve([contact(1, 100), contact(2, 150)])?.id).toBe(1);
	targeting.cycle([contact(1, 100), contact(2, 150)], { x: 0, y: 100 });
	expect(targeting.resolve([contact(1, 100), contact(2, 150)])?.id).toBe(2);
	targeting.select({ x: 350, y: 350 }, [contact(1, 100)]);
	expect(targeting.resolve([contact(1, 100)])).toBeUndefined();
	targeting.cycle([], { x: 0, y: 0 });
	expect(targeting.resolve([])).toBeUndefined();
});

test('touch acquisition excludes dead, offscreen and HUD-obscured contacts, and picks aircraft at their visible elevation', function () {
	const state = createMissionState({ id: 'touch-facility', seed: 123, planetId: 'meridian', kind: 'demolition', employer: 'freeholds', opponent: 'combine', title: 'Facility', briefing: '', reward: 100, favor: 1, hostility: 1, tier: 1, requiredReputation: 0 });
	state.player.x = 350; state.player.y = 300;
	state.enemies = [
		{ id: 1, x: 100, y: 200, angle: 0, hp: 100, maxHp: 100, cooldown: 1, heavy: false, kind: 'helicopter' },
		{ id: 2, x: 200, y: 200, angle: 0, hp: 0, maxHp: 100, cooldown: 1, heavy: false, kind: 'scout' },
		{ id: 3, x: 300, y: 200, angle: 0, hp: 100, maxHp: 100, cooldown: 1, heavy: false, kind: 'scout' },
		{ id: 4, x: 600, y: 200, angle: 0, hp: 100, maxHp: 100, cooldown: 1, heavy: false, kind: 'scout' },
	];
	const facility = state.mission?.structure;
	if (!facility) throw new Error('Expected demolition facility');
	facility.x = 400; facility.y = 200;
	const project = function (point: Point, elevation: number) { return { x: point.x, y: point.y - elevation }; };
	const obstructions = [{ left: 270, right: 330, top: 120, bottom: 200 }];
	const contacts = visibleTouchContacts(state, project, 500, 400, obstructions);
	expect(contacts.map(function (entry) { return entry.id; }).sort()).toEqual([FACILITY_TARGET_ID, 1].sort());
	expect(contacts.find(function (entry) { return entry.id === 1; })?.screen).toEqual({ x: 100, y: 88 });
	const targeting = createTouchTargeting(); targeting.select({ x: 400, y: 155 }, contacts);
	expect(targeting.resolve(contacts)?.id).toBe(FACILITY_TARGET_ID);
	facility.hp = 0;
	expect(targeting.resolve(visibleTouchContacts(state, project, 500, 400, obstructions))).toBeUndefined();
});

test('a second touch cannot take over or release the drive stick, and cancellation clears its demand', function () {
	const drive = createTouchDrive();
	expect(drive.start(10)).toBe(true); drive.move(10, .6, -1);
	expect(drive.read().drive).toBeGreaterThan(0); expect(drive.read().turn).toBeGreaterThan(0);
	expect(drive.start(20)).toBe(false); drive.move(20, -1, 1); drive.release(20);
	expect(drive.read().drive).toBeGreaterThan(0); expect(drive.read().turn).toBeGreaterThan(0);
	drive.release(10); expect(drive.read()).toEqual({ drive: 0, turn: 0 });
	expect(drive.start(20)).toBe(true); drive.move(20, -1, 1); drive.reset();
	drive.move(20, 1, -1); expect(drive.read()).toEqual({ drive: 0, turn: 0 });
});

test('touch stick preserves diagonal heading with a radial dead zone and proportional speed', function () {
	const stick = createTouchDrive(); stick.start(1);
	stick.move(1, .1, -.1); expect(stick.read()).toEqual({ drive: 0, turn: 0 });
	stick.move(1, .3, -.4);
	const half = stick.read();
	expect(Math.hypot(half.turn, half.drive)).toBeCloseTo((.5 - .18) / .82);
	expect(half.turn / half.drive).toBeCloseTo(.75);
	stick.move(1, 3, -4);
	const full = stick.read();
	expect(Math.hypot(full.turn, full.drive)).toBeCloseTo(1);
	expect(full.turn / full.drive).toBeCloseTo(.75);
	stick.move(1, 0, 1); expect(stick.read()).toEqual({ drive: -1, turn: 0 });
	stick.move(1, 0, 0); expect(stick.read()).toEqual({ drive: 0, turn: 0 });
});

// Distance ordering must ignore spawn IDs and screen projection, and refresh as contacts move.
test('nearest and next use current world distance with wraparound and stable ties', function () {
	const targeting = createTouchTargeting(); const origin = { x: 0, y: 100 };
	const contacts = [contact(1, 300), contact(9, 100), contact(3, 200)];
	targeting.nearest(contacts, origin); expect(targeting.resolve(contacts)?.id).toBe(9);
	targeting.cycle(contacts, origin); expect(targeting.resolve(contacts)?.id).toBe(3);
	targeting.cycle(contacts, origin); expect(targeting.resolve(contacts)?.id).toBe(1);
	targeting.cycle(contacts, origin); expect(targeting.resolve(contacts)?.id).toBe(9);
	const moved = [contact(1, 50), contact(9, 250), contact(3, 200)];
	targeting.cycle(moved, origin); expect(targeting.resolve(moved)?.id).toBe(1);
	targeting.cycle([contact(9, 100), contact(3, 100)], origin); expect(targeting.resolve(contacts)?.id).toBe(3);
	targeting.nearest([], origin); expect(targeting.resolve(contacts)).toBeUndefined();
});

test('disabling throttle decay retains demand after release, supports adjustment, and stop prevents resuming stale movement', function () {
	const stick = createTouchDrive(); stick.start(1); stick.move(1, .6, -.8);
	stick.toggleDecay(); const held = stick.read();
	expect(stick.readHeld()).toEqual(held);
	stick.release(1); expect(stick.read()).toEqual(held);
	expect(stick.readHeld()).toEqual({ drive: 0, turn: 0 });
	stick.release(2); expect(stick.read()).toEqual(held);
	stick.start(2); stick.move(2, -1, 0); stick.release(2); expect(stick.read().turn).toBe(-1); expect(stick.read().drive).toBeCloseTo(0);
	stick.stop(); expect(stick.read()).toEqual({ turn: 0, drive: 0 }); expect(stick.decay).toBe(false);
	stick.move(2, 0, -1); expect(stick.read()).toEqual({ turn: 0, drive: 0 });
	stick.start(3); stick.move(3, 0, -1); stick.release(3); stick.toggleDecay(); expect(stick.read()).toEqual({ turn: 0, drive: 0 });
	stick.start(4); stick.move(4, 0, -1); stick.toggleDecay(); stick.reset();
	expect(stick.decay).toBe(true); expect(stick.read()).toEqual({ turn: 0, drive: 0 });
});

test('only the owning pointer can reset throttle decay while driving', function () {
	const stick = createTouchDrive(); stick.start(1); stick.move(1, 0, -1); stick.toggleDecay();
	stick.cancel(2); expect(stick.decay).toBe(false); expect(stick.read().drive).toBe(1);
	stick.cancel(1); expect(stick.decay).toBe(true); expect(stick.read()).toEqual({ drive: 0, turn: 0 });
});

test('Tank direct fire holds a heading through translation until explicitly cleared', function () {
	const facing = createTouchFacing();
	facing.select({ x: 100, y: 100 }, { x: 0, y: 100 });
	const rig = { x: 200, y: 300, angle: Math.PI };
	expect(facing.resolve(rig)).toEqual({ x: 800, y: 300 });
	expect(facing.anchor()).toEqual({ x: 100, y: 100 });
	facing.clear();
	expect(facing.resolve(rig)).toBeUndefined();
});

test('Arcade returns to face the tapped ground marker after walking across its line of sight', function () {
	const state = createState();
	const p = state.player;
	const marker = { x: p.x, y: p.y - 140 };
	const facing = createTouchFacing();
	facing.select(marker, p);
	const move = function (throttleTarget: number) {
		const aim = facing.resolve(p, true);
		if (!aim) throw new Error('Lost the ground marker');
		movementStep(state, { aim, faceAim: true, heading: 0, throttleTarget, drive: 0, turn: 0, stop: false,
			fire: [false, false, false, false], coolant: false }, 1 / 60);
	};
	for (let tick = 0; tick < 120; tick++) move(1);
	expect(p.x).toBeGreaterThan(marker.x + 30);
	expect(p.angle).toBeGreaterThan(-Math.PI / 2);
	for (let tick = 0; tick < 180; tick++) move(0);
	const bearing = Math.atan2(marker.y - p.y, marker.x - p.x);
	expect(p.angle).toBeCloseTo(bearing);
	expect(p.turret).toBeCloseTo(bearing);
	facing.clear();
	expect(facing.resolve(p, true)).toBeUndefined();
});

test('touch tracking follows a live world contact and clears on retap or destruction without switching targets', function () {
	const targeting = createTouchTargeting();
	const tapped = contact(1, 100);
	const live = { id: 1, point: { x: 300, y: 100, hp: 20 } };
	const other = { id: 2, point: { x: 70, y: 100, hp: 20 } };
	const worldContacts = [live, other];
	targeting.select(tapped.screen, [tapped]);
	expect(targeting.resolve(worldContacts)).toBe(live);
	expect(targeting.select(tapped.screen, [tapped])).toBe('released');
	expect(targeting.resolve(worldContacts)).toBeUndefined();

	targeting.select(tapped.screen, [tapped]);
	live.point.hp = 0;
	expect(targeting.resolve(worldContacts)).toBeUndefined();
	live.point.hp = 20;
	expect(targeting.resolve(worldContacts)).toBeUndefined();
});

test('combat lock clears when a tank dies between fixed steps in the same frame', async function () {
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	await world.initialize();
	try {
		const initial = createEscapeBay('kestrel');
		initial.player.angle = initial.player.turret = 0;
		const targetPoint = { x: initial.player.x + 100, y: initial.player.y };
		const tank = { ...targetPoint, id: 41, angle: 0, hp: 1, maxHp: 1, cooldown: Infinity, heavy: true, kind: 'tank', unmanned: true, stationary: true } as const;
		initial.enemies = [tank, { ...tank, id: 42, y: tank.y + 120 }];
		const state = combat.attach(initial);
		const targeting = createTouchTargeting();
		targeting.track(tank.id);
		const original = targeting.resolveCombat(state);
		expect(original?.id).toBe(tank.id);
		const samples: (number | undefined)[] = [];
		combat.setControls(function () {
			const tracked = targeting.resolveCombat(state);
			samples.push(tracked?.id);
			if (samples.length === 1) {
				// Model lethal damage after sampling aim. The deaths system
				// removes the target before the next fixed step in this frame.
				const doomed = state.enemies.find(function (enemy) { return enemy.id === tank.id; });
				if (!doomed) throw new Error('Expected the locked practice tank');
				doomed.hp = 0;
			}
			return { drive: 0, turn: 0, stop: true, aim: tracked?.point ?? targetPoint, fire: [false, false, false, false], coolant: false };
		});
		combat.setEnabled(true);
		world.update(1 / 12);
		expect(state.enemies.map(function (enemy) { return enemy.id; })).toEqual([42]);
		expect(samples[0]).toBe(tank.id);
		expect(samples.at(-1)).toBeUndefined();
		expect(original?.point).toEqual(targetPoint);
	} finally { await world.dispose(); }
});
