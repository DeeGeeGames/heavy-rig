import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, commitOperations, createCampaign, createMeridianCampaign, getContracts, parseSavedCompany, settleContract, signForLater, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { createOpeningProgress, storyOffers } from '../src/contract-chains';
import { leadDestination, missionLeads, trackedLead, trackLead } from '../src/mission-leads';
import { answerDecision } from './company-fixture';

const reload = function (company: Campaign) {
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(company)));
	if (!restored) throw new Error('Could not restore the company');
	return restored;
};

// Controlled overlap: the shipped openings remain separate.
const twoLeads = function () {
	return reload({ ...createCampaign(515, 'career'), signals: [createOpeningProgress()] });
};

test('a deferred lead survives switching, a signed detour and a completed charter without committing another story', function () {
	const company = twoLeads();
	const job = getContracts(company)[0];
	if (!job) throw new Error('Missing local job');
	const signed = signForLater(company, job);
	expect(signed.signed?.contract.id).toBe(job.id);
	const first = trackLead(signed, 'charter');
	const switched = reload(trackLead(first, 'cinder-signal'));
	expect(switched).toEqual({ ...signed, trackedLead: 'cinder-signal' });
	expect(missionLeads(switched).map(leadDestination)).toEqual(['meridian', 'cinder']);
	const detour = reload(settleContract(acceptContract(switched, job.id), true));
	expect(detour.trackedLead).toBe('cinder-signal');
	expect(detour.signed).toBeUndefined();
	const yard = trackLead(detour, 'charter');
	const recovered = reload(settleContract(commitOperations(stageOperation(yard, 'charter:recovery')), true));
	expect(trackedLead(recovered)?.offers.map(function (offer) { return offer.contract.id; })).toEqual(['charter:freeholds', 'charter:accord']);
	expect(missionLeads(recovered)).toHaveLength(2);
	const cleared = reload(trackLead(recovered, undefined));
	expect(cleared.trackedLead).toBeUndefined();
	expect(cleared.charter).toBe('recovered');
	const complete = settleContract(acceptContract(recovered, 'charter:accord'), true);
	expect(complete.trackedLead).toBeUndefined();
	expect(reload(complete).signals).toEqual(company.signals);
	expect(missionLeads(reload(complete)).map(leadDestination)).toEqual(['cinder']);
});

test('a committed signal keeps only its retry through tracking changes, and clears focus at the ending', function () {
	const start = trackLead(twoLeads(), 'cinder-signal');
	const local = answerDecision(travelTo(start, 'cinder'));
	const recovery = storyOffers(local)[0];
	if (!recovery) throw new Error('Missing courier');
	const recovered = reload(settleContract(acceptContract(local, recovery.contract.id), true));
	const [choice, alternative] = storyOffers(recovered);
	if (!choice || !alternative) throw new Error('Missing competing bids');
	const launched = reload(commitOperations(stageOperation(recovered, choice.contract.id)));
	expect(launched.active?.id).toBe(choice.contract.id);
	const failed = reload(trackLead(abandonContract(launched), 'charter'));
	expect(storyOffers(failed)).toEqual([choice]);
	expect(acceptContract(failed, alternative.contract.id)).toBe(failed);
	const retry = reload(trackLead(failed, 'cinder-signal'));
	expect(trackedLead(retry)?.retry).toBe(true);
	const finished = reload(settleContract(acceptContract(answerDecision(retry), choice.contract.id), true));
	expect(finished.trackedLead).toBeUndefined();
	expect(missionLeads(finished).map(leadDestination)).toEqual(['meridian']);
	expect(reload({ ...finished, trackedLead: 'cinder-signal' }).trackedLead).toBeUndefined();
});

test('older campaign saves retain their branch and cannot duplicate a continuation as a separate lead', function () {
	const legacy = { ...createCampaign(515, 'campaign'), introComplete: true };
	const local = answerDecision(travelTo(legacy, 'cinder'));
	const recovered = settleContract(acceptContract(local, 'story:cinder-signal:recorder'), true);
	const committed = abandonContract(acceptContract(recovered, 'story:cinder-signal:relay'));
	expect(committed.story?.committed).toBe('story:cinder-signal:relay');
	expect(reload(trackLead(reload(committed), 'cinder-signal')).story).toEqual(committed.story);
	const signal = createOpeningProgress();
	expect(parseSavedCompany({ ...twoLeads(), signals: [signal, signal] })).toBeUndefined();
	expect(parseSavedCompany({ ...legacy, signals: [signal] })).toBeUndefined();
	const meridian = { ...createMeridianCampaign(515), introComplete: true, meridian: { starter: 'specter' } };
	expect(parseSavedCompany(meridian)).toBeDefined();
	expect(parseSavedCompany({ ...meridian, signals: [signal] })).toBeUndefined();
});
