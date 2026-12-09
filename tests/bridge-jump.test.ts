import { expect, test } from 'bun:test';
import { bridgeJumpFrame, JUMP_BRIDGE_CUT, JUMP_DURATION, JUMP_ORBIT_START } from '../src/bridge-jump';

test('the destination starts growing only after the two-second streak shot', function () {
	const changeover = JUMP_BRIDGE_CUT + 2;
	const lastStreaks = bridgeJumpFrame(changeover - .04);
	expect(lastStreaks.streak).toBeGreaterThan(0);
	expect(lastStreaks.growth).toBe(0);
	expect(bridgeJumpFrame(changeover).streak).toBe(0);
	const firstApproach = bridgeJumpFrame(changeover + .1);
	expect(firstApproach.growth).toBeGreaterThan(0);
	expect(firstApproach.growth).toBeLessThan(.25);
	expect(firstApproach.streak).toBe(0);
	expect(firstApproach.planetSettle).toBe(0);
});

test('station labels come in after the bridge and planet are in their final positions', function () {
	const approach = bridgeJumpFrame(JUMP_ORBIT_START + 1);
	expect(approach.growth).toBeGreaterThan(0);
	expect(approach.stations).toBe(0);

	const reveal = bridgeJumpFrame(JUMP_DURATION - .65);
	expect(reveal.stations).toBeGreaterThan(0);
	expect(reveal.stations).toBeLessThan(1);
	expect(reveal.pullback).toBe(1);
	expect(reveal.planetSettle).toBe(1);
	expect(reveal.growth).toBe(1);
	expect(bridgeJumpFrame(JUMP_DURATION - .25).stations).toBe(1);
});
