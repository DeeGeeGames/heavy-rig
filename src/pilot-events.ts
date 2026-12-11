import type { Campaign } from './campaign';
import type { EventScript } from './company-event-catalog';
import { isEventPair, orderedPair, type EventPair } from './company-event-families';
import { assignmentName, QUALIFICATIONS, serviceOf, type PilotService } from './pilot-service';
import { getPilot, isPilotId, type PilotId } from './pilots';

export type PilotEvent = { readonly pilot: PilotId; readonly variant?: never } & (
	| { readonly kind: 'field-school' | 'senior-watch'; readonly pair?: never }
	| { readonly kind: 'hard-landing' | 'second-pickup'; readonly pair: EventPair }
);

export const isPilotEventKind = function (kind: unknown): kind is PilotEvent['kind'] {
	return kind === 'field-school' || kind === 'senior-watch' || kind === 'hard-landing' || kind === 'second-pickup';
};
export const isPilotEvent = function (value: Record<string, unknown>): value is Record<string, unknown> & PilotEvent {
	const { kind, pilot, pair } = value;
	if (!isPilotEventKind(kind) || !isPilotId(pilot) || pilot === 'player' || 'variant' in value) return false;
	return kind === 'field-school' || kind === 'senior-watch' ? !('pair' in value) : isEventPair(pair) && pair.includes(pilot);
};

// The earliest unresolved story travels with its pilot. If two crewmates are
// separated, their joint story can wait without holding up either career.
export const nextPilotEvent = function (campaign: Campaign): PilotEvent | undefined {
	let first: { day: number; spec: PilotEvent } | undefined;
	const consider = function (day: number, spec: PilotEvent) {
		if (!first || day < first.day) first = { day, spec };
	};
	const aboard = new Set(campaign.pilots);
	for (const { pilot, school, senior, pickup } of campaign.pilotService ?? []) {
		if (!aboard.has(pilot)) continue;
		if (school && !school.specialty) consider(school.day, { kind: 'field-school', pilot });
		if (senior && !senior.appointment) consider(senior.day, { kind: 'senior-watch', pilot });
		if (!pickup || !aboard.has(pickup.partner)) continue;
		const pair = orderedPair(pilot, pickup.partner);
		if (!pickup.decision) consider(pickup.day, { kind: 'hard-landing', pilot, pair });
		if (pickup.reunion && !pickup.award) consider(pickup.reunion.day, { kind: 'second-pickup', pilot, pair });
	}
	return first?.spec;
};

export const canResolvePilotEvent = function (campaign: Campaign, spec: PilotEvent): boolean {
	const record = serviceOf(campaign, spec.pilot);
	if (!record || !campaign.pilots.includes(spec.pilot)) return false;
	if (spec.kind === 'field-school') return !!record.school && !record.school.specialty;
	if (spec.kind === 'senior-watch') return !!record.senior && !record.senior.appointment;
	const pickup = record.pickup;
	if (!pickup || !spec.pair?.includes(spec.pilot) || !spec.pair.includes(pickup.partner) || !campaign.pilots.includes(pickup.partner)) return false;
	return spec.kind === 'hard-landing' ? !pickup.decision : !!pickup.reunion && !pickup.award;
};

export const pilotEventScript = function (campaign: Campaign, spec: PilotEvent): EventScript {
	const record = serviceOf(campaign, spec.pilot);
	const name = getPilot(spec.pilot).callsign;
	if (record?.school && spec.kind === 'field-school') {
		const job = assignmentName(record.school);
		return {
			category: 'Crew', title: 'A patch for the jacket',
			body: `The academy watched ${name} fly ${job}. They’re offering a place on one of two specialist courses. The patch stays with ${name} for life.`,
			choices: [
				{ id: 'spotter', label: 'Train as a spotter', result: { qualification: 'spotter', story: `${name} spends the night marking targets frame by frame. At roll call there’s a silver eye on the jacket.` } },
				{ id: 'pathfinder', label: 'Train as a pathfinder', result: { qualification: 'pathfinder', story: `${name} comes back with a green compass patch and a field book full of alternate routes to pickup.` } },
			],
		};
	}
	if (record?.school?.specialty && record.senior && spec.kind === 'senior-watch') {
		const badge = QUALIFICATIONS[record.school.specialty];
		return {
			category: 'Crew', title: 'The senior watch',
			body: `${badge.title} ${name} still keeps the tape of that first course. Now the crew uses ${assignmentName(record.senior)} to teach new hires. Give ${name} a permanent post.`,
			choices: [
				{ id: 'instructor', label: 'Appoint a flight instructor', result: { qualification: 'instructor', story: `${name} takes the seat beside each trainee and calls out what the trainee can’t see yet.` } },
				{ id: 'chief', label: 'Appoint a mission chief', result: { qualification: 'chief', story: `${name} redraws the day’s route cards. Every objective now has a second approach.` } },
			],
		};
	}
	const pickup = record?.pickup;
	if (!pickup) throw new RangeError('Missing pickup record');
	const pair = pickup.partner === 'player' ? `you and ${name}` : `${name} and ${getPilot(pickup.partner).callsign}`;
	if (spec.kind === 'hard-landing') return {
		category: 'Crew', title: 'The last seat home',
		body: `${assignmentName(pickup)} left ${name} badly shaken. The flight recorder caught the last call between ${pair}. The insurer wants the original. The flight deck wants it for a rescue drill.`,
		choices: [
			{ id: 'drill', label: 'Practice the pickup together', result: { trust: 1, followUp: 'Win together to complete the drill', story: `${name} marks two names on the drill sheet. The last box stays open until both fly a successful contract together.` } },
			{ id: 'settle', label: 'File the insurance claim', result: { credits: 300, story: 'An adjuster collects the recorder. The ship receives a one-time settlement.' } },
		],
	};
	if (!pickup.reunion) throw new RangeError('Missing return flight');
	return {
		category: 'Crew', title: 'Both callsigns answered',
		body: `The drill that began after ${assignmentName(pickup)} is complete. On the tape of ${assignmentName(pickup.reunion)}, ${pair} call the pickup in perfect sync. A flight school wants both recordings.`,
		choices: [
			{ id: 'insignia', label: 'Keep the tapes and award rescue pins', result: { trust: 1, credits: 150, followUp: 'Decorated hires recover a day sooner', story: 'The rescue guild sends two brass wings and a small training grant. Both pins are worn at the next muster.' } },
			{ id: 'license', label: 'Sell the paired recordings', result: { credits: 475, story: 'The flight school puts both recordings on its simulators and pays the ship for the rights.' } },
		],
	};
};

// Only called with one of the eligible script's actual choices.
const signRecord = function (record: PilotService, choice: string): PilotService {
	if (record.school && (choice === 'spotter' || choice === 'pathfinder')) return { ...record, school: { ...record.school, specialty: choice } };
	if (record.senior && (choice === 'instructor' || choice === 'chief')) return { ...record, senior: { ...record.senior, appointment: choice } };
	if (record.pickup && (choice === 'drill' || choice === 'settle')) return { ...record, pickup: { ...record.pickup, decision: choice } };
	if (record.pickup?.reunion && (choice === 'insignia' || choice === 'license')) return { ...record, pickup: { ...record.pickup, award: choice } };
	throw new RangeError('Unknown pilot service decision');
};
export const signPilotRecord = function (campaign: Campaign, spec: PilotEvent, choice: string): Campaign {
	const pilotService = (campaign.pilotService ?? []).map(function (record) {
		return record.pilot === spec.pilot ? signRecord(record, choice) : record;
	});
	return { ...campaign, pilotService };
};
