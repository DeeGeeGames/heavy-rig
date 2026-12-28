import { expect, test } from 'bun:test';
import { briefingContent } from '../src/briefing';
import { abandonContract, acceptContract, createCampaign, getContracts, getTransmission, parseSavedCompany, signForLater, travelTo } from '../src/campaign';
import { getAuthoredStep } from '../src/contract-chains';
import { RESERVE_BRIEFING } from '../src/recovery-reserve';

test('a relayed offer keeps its speaker and original employer after withdrawal and reload', function () {
	const start = travelTo({ ...createCampaign(317, 'campaign'), introComplete: true, events: { nextDay: 13 } }, 'cinder');
	const offer = getTransmission(start)?.offers[0];
	if (!offer) throw new Error('Missing Cinder signal');
	const retry = abandonContract(acceptContract(start, offer.contract.id));
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(retry)));
	const job = saved && getTransmission(saved)?.offers[0]?.contract;
	if (!saved || !job) throw new Error('Missing retry after reload');
	const brief = briefingContent(job, getAuthoredStep(saved.story, job));
	expect(brief.transmission.contact.id).toBe('iona');
	expect(brief.transmission.pitch).toBe(offer.pitch);
	expect(job.employer).toBe('accord');
	expect(saved.story?.committed).toBe(job.id);
});

test('a signed cache keeps its sender, extraction rules and field intel separate from personal messages', function () {
	const company = createCampaign(19, 'career');
	const offer = getContracts(company).find(function (job) { return job.reserveFlight; });
	if (!offer?.nonState) throw new Error('Missing alarmed cache');
	const initial = briefingContent(offer);
	const signed = signForLater(company, offer);
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(signed)))?.signed?.contract;
	if (!restored) throw new Error('Lost signed contract');
	const brief = briefingContent(restored);
	expect(brief.transmission).toEqual(initial.transmission);
	expect(brief.transmission.contact.faction).toBe(offer.employer);
	expect(brief.orders.steps.join(' ')).toBe(RESERVE_BRIEFING);
	expect(brief.intel).toContain(offer.nonState);
	expect(brief.transmission.pitch).not.toContain(RESERVE_BRIEFING);
	const original = 'A previous agreement requires pickup at the outer pad.';
	expect(briefingContent({ ...restored, briefing: original }).intel).toBe(original);
});
