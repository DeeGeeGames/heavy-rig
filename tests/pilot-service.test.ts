import { expect, test } from 'bun:test';
import { assignOperationSlot, commitOperations, createCampaign, getContracts, meetsContractTerms, parseSavedCompany, settleContract, stageOperation, type Campaign } from '../src/campaign';
import { carrierCompany, commissionCarrier, transferAsset } from '../src/carriers';
import { advanceDays, checkpointDeployment, forecastCalendar } from '../src/company';
import { resolveCompanyEvent } from '../src/company-events';
import { forecastCrew, resolveCrew } from '../src/crew-resolution';
import { getRelationship, pilotCoordination } from '../src/pilot-relationships';
import { serviceOf } from '../src/pilot-service';
import { dismissPilot, getPilotStats, hirePilot } from '../src/pilots';
import { answerDecision, withPilots, withPods, withRigs } from './company-fixture';

const crew = function (wins: number): Campaign {
	const start = { ...forecastCalendar(createCampaign(8, 'career'), 6), credits: 50_000, pilotWins: { flint: wins }, events: { nextDay: 8 } };
	return withPilots(withRigs(withPods(start, 2), 'warden'), 'flint', 'kite');
};
const launch = function (campaign: Campaign) {
	const job = getContracts(campaign).find(function (contract) { return meetsContractTerms(campaign, contract); });
	if (!job) throw new Error('Expected an eligible local contract');
	const staged = stageOperation(campaign, job.id);
	const active = commitOperations(assignOperationSlot(staged, job.id, 1, { pilotId: 'flint', frameId: 'warden' }));
	if (!active.deployed) throw new Error('Expected a live mission');
	return active;
};
const reload = function (campaign: Campaign) {
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!restored) throw new Error('Expected the campaign to survive reload');
	return restored;
};
const nextDecision = function (campaign: Campaign) {
	if (!campaign.events) throw new Error('Missing event schedule');
	return advanceDays(campaign, campaign.events.nextDay - campaign.day);
};

test('a second win earns a permanent course choice that travels with the pilot and changes a dispatch without rerolling it', function () {
	const pending = reload(settleContract(launch(crew(1)), true));
	expect(pending.events?.pending).toEqual({ kind: 'field-school', pilot: 'flint' });
	const record = serviceOf(pending, 'flint');
	if (!record) throw new Error('Expected a service record');
	expect(parseSavedCompany({ ...pending, pilotService: [record, record] })).toBeUndefined();
	expect(parseSavedCompany({ ...pending, pilotWins: { flint: 1 } })).toBeUndefined();
	expect(parseSavedCompany({ ...pending, events: { ...pending.events, pending: { kind: 'field-school', pilot: 'kite' } } })).toBeUndefined();

	const trained = resolveCompanyEvent(pending, pending.day, 'spotter');
	const spotter = reload(hirePilot(reload(dismissPilot(trained, 'flint')), 'flint'));
	expect(spotter.pilots).toContain('flint');
	expect(getPilotStats(spotter, 'flint')).toMatchObject({ gunnery: 5, maneuver: 2, bonus: 1, nextMilestone: 3 });
	const scout = reload(resolveCompanyEvent(pending, pending.day, 'pathfinder'));
	expect(getPilotStats(scout, 'flint')).toMatchObject({ gunnery: 4, maneuver: 3, bonus: 0, nextMilestone: 3 });
	const [contract] = getContracts(scout);
	if (!contract) throw new Error('Expected a local contract');
	const seat = [{ pilotId: 'flint', frameId: 'warden' }] as const;
	const fire = resolveCrew(spotter, contract, seat, 'flint');
	const run = resolveCrew(scout, contract, seat, 'flint');
	expect(fire.objective.roll).toBe(run.objective.roll);
	expect(fire.objective.chance).toBeGreaterThan(run.objective.chance);
	expect(run.squad[0]?.integrity).toBeGreaterThan(fire.squad[0]?.integrity ?? 100);
});

test('a hard landing temporarily impairs an available pilot, and only a later shared win completes a chosen rescue drill', function () {
	// The front reaches Meridian before the final sortie, raising local tiers.
	const company = { ...crew(0), companyReputation: 4_000 };
	const rough = checkpointDeployment(launch(company), 100, 0, [{ frameId: 'warden', hp: 55 }]);
	const returned = reload(settleContract(rough, false));
	const pending = returned.events?.pending;
	if (pending?.kind !== 'hard-landing') throw new Error('Expected the crew to discuss the landing');
	expect(dismissPilot(returned, 'flint')).toBe(returned);
	expect(parseSavedCompany({ ...returned, events: { ...returned.events, pending: { ...pending, pair: ['flint', 'kite'] } } })).toBeUndefined();
	const paid = resolveCompanyEvent(returned, returned.day, 'settle');
	expect(paid.credits - returned.credits).toBe(300);
	expect(serviceOf(settleContract(launch(paid), true), 'flint')?.pickup?.reunion).toBeUndefined();

	const drill = reload(resolveCompanyEvent(returned, returned.day, 'drill'));
	expect(getRelationship(drill, 'player', 'flint').affinity).toBe(1);
	expect(getPilotStats(drill, 'flint')).toMatchObject({ bonus: -1, recovery: drill.day + 3 });
	expect(serviceOf(settleContract(launch(drill), false), 'flint')?.pickup?.reunion).toBeUndefined();
	const healed = advanceDays(drill, 3);
	expect(getPilotStats(healed, 'flint').bonus).toBe(0);
	const victory = reload(settleContract(launch(healed), true));
	const pause = nextDecision(victory);
	expect(pause.events?.pending?.kind).not.toBe('second-pickup');
	const ceremony = reload(nextDecision(answerDecision(pause)));
	expect(ceremony.events?.pending).toMatchObject({ kind: 'second-pickup', pair: ['flint', 'player'] });
	const pins = reload(resolveCompanyEvent(ceremony, ceremony.day, 'insignia'));
	expect(serviceOf(pins, 'flint')?.pickup).toMatchObject({ day: returned.day, reunion: { day: victory.day }, award: 'insignia' });
	expect(getRelationship(pins, 'player', 'flint').affinity).toBe(2);
	expect(resolveCompanyEvent(pins, pins.day, 'license')).toBe(pins);
	const hitAgain = checkpointDeployment(launch(pins), 100, 0, [{ frameId: 'warden', hp: 0 }]);
	const decorated = reload(settleContract(hitAgain, false));
	expect(getPilotStats(decorated, 'flint').recovery).toBe(decorated.day + 2);
});

test('senior decisions follow a newly commissioned commander and apply only with their own deployed squad or lead seat', function () {
	const course = { day: 4, mission: 'raid', planetId: 'meridian', specialty: 'pathfinder' } as const;
	const start: Campaign = { ...crew(7), events: { nextDay: 9 }, leadWins: { flint: 3 },
		pilotService: [{ pilot: 'flint', last: course, school: course }] };
	const won = settleContract(launch(start), true);
	const remote = commissionCarrier(won, 'flint');
	const pending = reload(nextDecision(remote));
	expect(pending.events).toMatchObject({ shipId: 'carrier-1', pending: { kind: 'senior-watch', pilot: 'flint' } });
	const aboard = function (choice: string) {
		const appointed = reload(resolveCompanyEvent(pending, pending.day, choice));
		const transferred = transferAsset(transferAsset(appointed, 'wayfarer', 'carrier-1', { kind: 'pilot', id: 'kite' }),
			'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' });
		const local = carrierCompany(reload(transferred), 'carrier-1');
		if (!local) throw new Error('Missing remote carrier');
		return local;
	};
	const instructor = aboard('instructor');
	const chief = aboard('chief');
	const solo = [{ pilotId: 'flint', frameId: 'warden' }] as const;
	const duo = [...solo, { pilotId: 'kite', frameId: 'kestrel' }] as const;
	expect(pilotCoordination(instructor, 'kite', duo)).toBe(4);
	expect(pilotCoordination(instructor, 'flint', duo)).toBe(0);
	expect(pilotCoordination(instructor, 'kite', [duo[1]])).toBe(0);
	expect(pilotCoordination(chief, 'kite', duo)).toBe(0);
	const [job] = getContracts(chief);
	if (!job) throw new Error('Expected a local contract');
	const baseline = forecastCrew(instructor, job, solo, 'flint').objectiveChance;
	expect(forecastCrew(chief, job, solo, 'flint').objectiveChance).toBe(baseline + 5);
});
