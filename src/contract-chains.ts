import type { Campaign } from './campaign';
import type { ContactId } from './mission-contacts';
import type { Contract } from './campaign-types';

export interface AuthoredStep {
	readonly contract: Readonly<Contract>;
	readonly contact: ContactId;
	readonly label: string;
	readonly pitch: string;
	readonly success: string;
	readonly reply?: string;
	readonly next: readonly string[];
}

interface ContractChain {
	readonly id: string;
	readonly title: string;
	readonly opening: string;
	readonly steps: readonly AuthoredStep[];
}

export interface ChainProgress {
	readonly id: string;
	readonly completed: readonly string[];
	readonly committed?: string;
}

const RECORDER = 'story:cinder-signal:recorder';
const RELAY = 'story:cinder-signal:relay';
const FUEL_WORKS = 'story:cinder-signal:fuel-works';

// Older Campaigns start here. Keep their published contract IDs and terms stable.
const openingChain: ContractChain = {
	id: 'cinder-signal',
	title: 'The Slagrun Signal',
	opening: RECORDER,
	steps: [
		{
			contract: {
				id: RECORDER, seed: 283191706, planetId: 'cinder', kind: 'recovery', employer: 'accord', opponent: 'combine',
				title: 'Recover the courier recorder', briefing: 'Find the courier cache. Hold inside its marker for five seconds, then extract with the recorder.',
				tier: 1, requiredReputation: -100, reward: 1500, favor: 8, hostility: 6,
			},
			contact: 'iona',
			label: 'Recovery',
			pitch: 'A courier went down on Slagrun. The Accord is paying for its recorder. I pinned the drop site on your chart.',
			success: 'Vale decoded the recorder. It holds an evacuation route and the coordinates of a Combine fuel works.',
			next: [RELAY, FUEL_WORKS],
		},
		{
			contract: {
				id: RELAY, seed: 551667118, planetId: 'cinder', kind: 'defend', employer: 'freeholds', opponent: 'combine',
				title: 'Keep the evacuation relay live', briefing: 'Hold the relay against the Combine assault. Keep it transmitting until the attackers are down, then extract.',
				tier: 1, requiredReputation: -100, reward: 1400, favor: 10, hostility: 6,
			},
			contact: 'abadi',
			label: 'Defense',
			reply: 'The last pilot asked me to pass along a message. All she could get out was “thank you.”',
			pitch: 'Keep the relay live and our evac ships can use the direct route off Slagrun.',
			success: 'Abadi confirms the last evac ship cleared Slagrun. The relay is still open for the next convoy.',
			next: [],
		},
		{
			contract: {
				id: FUEL_WORKS, seed: 802310449, planetId: 'cinder', kind: 'demolition', employer: 'accord', opponent: 'combine',
				title: 'Destroy the Combine fuel works', briefing: 'Destroy the marked fuel works and extract. You can bypass the garrison.',
				tier: 1, requiredReputation: -100, reward: 1800, favor: 8, hostility: 8,
			},
			contact: 'sen',
			label: 'Demolition',
			reply: 'Their patrols just went quiet. I’d say we have the lane to ourselves.',
			pitch: 'Destroy the fuel works and cut off Combine patrols. The evac ships will have to take the long route.',
			success: 'Sen confirms the works are down. The Accord secured the supply lane and the evac ships diverted.',
			next: [],
		},
	],
};

export const MERIDIAN_RESCUE = 'story:meridian:rescue';
export const MERIDIAN_FREIGHT = 'story:meridian:freight';
export const MERIDIAN_DEED = 'story:meridian:deed';
export const MERIDIAN_TITLE = 'story:meridian:title';
const meridian = { planetId: 'meridian', tier: 1, requiredReputation: -100, opponent: 'combine' } as const;
const meridianChain: ContractChain = {
	id: 'meridian',
	title: 'Stolen Freedom',
	opening: MERIDIAN_RESCUE,
	steps: [
		{
			contract: {
				...meridian, id: MERIDIAN_RESCUE, seed: 816742, kind: 'recovery', employer: 'freeholds',
				title: 'A Debt Owed', reward: 1200, favor: 6, hostility: 3,
				briefing: 'Destroy the damaged Jackleg hunting Flint. Hold at her beacon for five seconds, then extract. The yard covers all new damage, even on a failed run. Keep a rig berth and a pod bay free for her salvage.',
			},
			contact: 'iona',
			label: 'Rescue',
			pitch: 'Mara Venn opened your cell. She took the other rig and drew the patrol away from you. Her beacon just went stationary at the freight terminal.',
			success: 'Flint made it aboard. She saw the Blackstep fire on the convoy. The rig carried your test credentials, but someone else was in the seat.',
			next: [MERIDIAN_FREIGHT],
		},
		{
			contract: {
				...meridian, id: MERIDIAN_FREIGHT, seed: 212583, kind: 'escort', fieldLayout: 'spread-sites', employer: 'freeholds',
				title: 'Freight Run', reward: 1800, favor: 8, hostility: 6,
				briefing: 'Reach dispatch to release three haulers. Escort at least two to the landing yard and extract. Expect light rigs, armor and aircraft. Negotiate salvage for a T1 Rattler that fits either escape rig.',
			},
			contact: 'flint',
			label: 'Escort',
			pitch: 'Voss has the yard locked down. These drivers know a way through. Get them to the landing yard and they’ll tell us what happened to my recording.',
			success: 'The drivers got Flint’s recording onto a courier bound for Slagrun. Back on Drywell, the yard crews have one chance to file their deed before Voss seizes the registry.',
			next: [MERIDIAN_DEED, MERIDIAN_TITLE],
		},
		{
			contract: {
				...meridian, id: MERIDIAN_DEED, seed: 419619, kind: 'defend', employer: 'freeholds',
				title: 'Hold the Deed', reward: 1650, favor: 14, hostility: 8,
				briefing: 'Reach the uplink to start the filing. Keep it intact for 30 seconds, then extract. The yard grants 20% off repairs on Drywell. Lockjaw’s Blackstep B-17 is optional. Destroy it to claim the wreck.',
			},
			contact: 'abadi',
			label: 'Hold the Deed',
			reply: 'You should hear the shift whistle. Nobody wants to let go of the cord.',
			pitch: 'That deed has every shift worker’s name on it. Give us thirty seconds on the air and this yard belongs to the people who built it.',
			success: 'The registry accepted the deed. The crews own their yard and will repair your rigs at a discount on Drywell. Vale just picked up a distress call from Slagrun.',
			next: [RECORDER],
		},
		{
			contract: {
				...meridian, id: MERIDIAN_TITLE, seed: 739513, kind: 'demolition', employer: 'accord',
				title: 'Clear the Title', reward: 2700, favor: 8, hostility: 12,
				briefing: 'Destroy the registry and extract. Lockjaw’s Blackstep B-17 is an optional target. Bring it down to recover the wreck. The Accord opens its specialist energy stock on Drywell.',
			},
			contact: 'sen',
			label: 'Clear the Title',
			reply: 'Try looking up your warrant, Commander. You’ll find a very ordinary blank page.',
			pitch: 'The Accord needs that yard for a relay. Erase the workers’ claim and we’ll bury your warrant. Our weapons desk can supply energy arms a tier ahead of the local market.',
			success: 'The crews lost the yard. Sen suppressed the warrant and opened the Accord weapons desk on Drywell. Vale just picked up a distress call from Slagrun.',
			next: [RECORDER],
		},
		...openingChain.steps,
	],
};

const chains: readonly ContractChain[] = [openingChain, meridianChain];

export const createMeridianProgress = function (): ChainProgress {
	return { id: meridianChain.id, completed: [] };
};

export const createOpeningProgress = function (): ChainProgress {
	return { id: openingChain.id, completed: [] };
};

const findChain = function (id: string) {
	return chains.find(function (chain) { return chain.id === id; });
};

const findStep = function (chain: ContractChain, id: string) {
	return chain.steps.find(function (step) { return step.contract.id === id; });
};

export const isAuthoredContract = function (contract: Contract) { return contract.id.startsWith('story:'); };

export const getAuthoredStep = function (progress: ChainProgress | undefined, contract: Contract) {
	const chain = progress && isAuthoredContract(contract) ? findChain(progress.id) : undefined;
	return chain ? findStep(chain, contract.id) : undefined;
};

export const getChainStatus = function (progress: ChainProgress | undefined) {
	const chain = progress ? findChain(progress.id) : undefined;
	if (!chain || !progress) return undefined;
	const lastId = progress.completed.at(-1);
	const last = lastId ? findStep(chain, lastId) : undefined;
	const next = last ? last.next : [chain.opening];
	const offers = chain.steps.filter(function (step) {
		return next.includes(step.contract.id) && (!progress.committed || progress.committed === step.contract.id);
	});
	const title = next.includes(RECORDER) || progress.completed.includes(RECORDER) ? openingChain.title : chain.title;
	return { title, last, offers, committed: progress.committed };
};

export const parseChainProgress = function (value: unknown): ChainProgress | undefined {
	if (typeof value !== 'object' || value === null || !('id' in value) || typeof value.id !== 'string'
		|| !('completed' in value) || !Array.isArray(value.completed)) return undefined;
	const chain = findChain(value.id);
	if (!chain || value.completed.length > chain.steps.length) return undefined;
	const completed: string[] = [];
	let next: readonly string[] = [chain.opening];
	for (const id of value.completed) {
		if (typeof id !== 'string' || !next.includes(id)) return undefined;
		const step = findStep(chain, id);
		if (!step) return undefined;
		completed.push(id);
		next = step.next;
	}
	const committed = 'committed' in value ? value.committed : undefined;
	if (committed === undefined) return { id: chain.id, completed };
	if (typeof committed !== 'string' || !next.includes(committed) || !findStep(chain, committed)) return undefined;
	return { id: chain.id, completed, committed };
};

// The original Campaign chain keeps its save slot and its associated story scenes.
// Additional signals own disjoint contracts. In particular, a Slagrun continuation
// inside Stolen Freedom must never unlock a second copy of the same decision.
export const parseSignals = function (value: unknown, primary: ChainProgress | undefined) {
	if (!Array.isArray(value) || value.length > chains.length) return undefined;
	const taken = new Set(primary && findChain(primary.id)?.steps.map(function (step) { return step.contract.id; }));
	const signals: ChainProgress[] = [];
	for (const item of value) {
		const progress = parseChainProgress(item);
		const chain = progress && findChain(progress.id);
		if (!progress || !chain || chain === meridianChain) return undefined;
		for (const { contract } of chain.steps) {
			if (taken.has(contract.id)) return undefined;
			taken.add(contract.id);
		}
		signals.push(progress);
	}
	return signals;
};

type Stories = Pick<Campaign, 'story' | 'signals' | 'introComplete'>;

export const storyProgress = function (company: Stories) {
	if (!company.introComplete) return [];
	return [...(company.story ? [company.story] : []), ...(company.signals ?? [])];
};

export const storyFor = function (company: Stories, contract: Contract) {
	if (!isAuthoredContract(contract)) return undefined;
	for (const progress of storyProgress(company)) {
		const step = getAuthoredStep(progress, contract);
		if (step) return { progress, step };
	}
	return undefined;
};

export const storyOffers = function (company: Stories) {
	return storyProgress(company).flatMap(function (progress) { return getChainStatus(progress)?.offers ?? []; });
};

export const storyUpdate = function (company: Stories, contract: Contract, event: 'launch' | 'win'): Pick<Campaign, 'story' | 'signals'> {
	const progress = storyFor(company, contract)?.progress;
	if (!progress || event === 'win' && progress.committed !== contract.id) return {};
	const next = event === 'launch' ? { ...progress, committed: contract.id }
		: { id: progress.id, completed: [...progress.completed, contract.id] };
	if (progress === company.story) return { story: next };
	return { signals: company.signals?.map(function (signal) { return signal === progress ? next : signal; }) ?? [] };
};
