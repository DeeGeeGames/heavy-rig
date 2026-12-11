import type { Campaign, CampaignResult } from './campaign';
import { MISSION_NAMES, type MissionKind, type PlanetId } from './campaign-types';
import type { DeployedPilot } from './company';
import { isCompanyPilotId, type PilotId } from './pilots';
import { getPlanet, isPlanetId } from './universe';

export const SPECIALIST_WINS = 2;
export const VETERAN_WINS = 8;
export const RECOVERY_DAYS = 3;
export const PATHFINDER_DAMAGE_REDUCTION = 20;
export const LEAD_OBJECTIVE_BONUS = 5;

export type Specialty = 'spotter' | 'pathfinder';
export type Appointment = 'instructor' | 'chief';
export const QUALIFICATIONS = {
	spotter: { title: 'Spotter', effect: '+1 Gunnery and +6% tracking and dispatch effectiveness' },
	pathfinder: { title: 'Pathfinder', effect: `+1 Maneuver and ${PATHFINDER_DAMAGE_REDUCTION}% less rig damage on crew-only jobs` },
	instructor: { title: 'Instructor', effect: '+4% coordination for other hired squadmates, up to +8% total' },
	chief: { title: 'Mission chief', effect: `+${LEAD_OBJECTIVE_BONUS} points to objective odds as crew lead, up to 97%` },
} as const;

interface Assignment {
	readonly day: number;
	readonly planetId: PlanetId;
	readonly mission: MissionKind;
}
interface Pickup extends Assignment {
	readonly partner: PilotId;
	readonly decision?: 'drill' | 'settle';
	readonly reunion?: Assignment;
	readonly award?: 'insignia' | 'license';
}

// One record per hire, with fixed slots for the actual jobs that shaped their career.
// Keep it with the pilot, including when they change ships or leave the payroll.
export interface PilotService {
	readonly pilot: PilotId;
	readonly last: Assignment;
	readonly shockDay?: number;
	readonly school?: Assignment & { readonly specialty?: Specialty };
	readonly senior?: Assignment & { readonly appointment?: Appointment };
	readonly pickup?: Pickup;
}

export const serviceOf = function (campaign: Campaign, id: PilotId): PilotService | undefined {
	return campaign.pilotService?.find(function (record) { return record.pilot === id; });
};
export const hasRescuePin = function (campaign: Campaign, pilot: PilotId): boolean {
	return Boolean(campaign.pilotService?.some(function (record) {
		return record.pickup?.award === 'insignia' && (record.pilot === pilot || record.pickup.partner === pilot);
	}));
};
const recoveryDay = function (campaign: Campaign, pilot: PilotId, incident: number): number {
	return incident + RECOVERY_DAYS - Number(hasRescuePin(campaign, pilot));
};
export const recoveringUntil = function (campaign: Campaign, record: PilotService | undefined): number | undefined {
	if (record?.shockDay === undefined) return;
	const recovered = recoveryDay(campaign, record.pilot, record.shockDay);
	return recovered > campaign.day ? recovered : undefined;
};
export const assignmentName = function (assignment: Assignment): string {
	return `${MISSION_NAMES[assignment.mission]} at ${getPlanet(assignment.planetId).name} on day ${assignment.day}`;
};

const hardLanding = function (member: DeployedPilot) {
	return member.integrity === 0 || member.startingIntegrity - member.integrity >= 45;
};

export const recordPilotService = function (campaign: Campaign, results: readonly CampaignResult[]): Campaign {
	const records = new Map(campaign.pilotService?.map(function (record) { return [record.pilot, record]; }));
	let changed = false;
	for (const { squad, contract, day, won } of results) {
		if (!squad?.length) continue;
		const assignment = { day, planetId: contract.planetId, mission: contract.kind };
		const companion = squad.find(function (member) { return !hardLanding(member); });
		for (const member of squad) {
			const pilot = member.pilotId;
			if (pilot === 'player') continue;
			const prior = records.get(pilot);
			if (prior && prior.last.day >= day) continue;
			const wins = campaign.pilotWins?.[pilot] ?? 0;
			const shaken = hardLanding(member);
			const pickup = prior?.pickup;
			const reunion = won && pickup?.decision === 'drill' && !pickup.reunion
				&& squad.some(function (member) { return member.pilotId === pickup.partner; });
			records.set(pilot, {
				...prior, pilot, last: assignment,
				...(shaken ? { shockDay: day } : {}),
				...(won && wins >= SPECIALIST_WINS && !prior?.school ? { school: assignment } : {}),
				...(won && wins >= VETERAN_WINS && prior?.school?.specialty && !prior.senior ? { senior: assignment } : {}),
				...(shaken && !pickup && companion ? { pickup: { ...assignment, partner: companion.pilotId } } : {}),
				...(reunion ? { pickup: { ...pickup, reunion: assignment } } : {}),
			});
			changed = true;
		}
	}
	return changed ? { ...campaign, pilotService: [...records.values()] } : campaign;
};

export const pilotServiceReport = function (campaign: Campaign, pilotId: PilotId, day: number): string {
	const record = serviceOf(campaign, pilotId);
	if (!record || record.last.day !== day) return '';
	const notes: string[] = [];
	if (record.shockDay === day) notes.push(`Shaken until day ${recoveryDay(campaign, pilotId, day)} · can fly with −6% tracking and dispatch effectiveness`);
	if (record.school?.day === day) notes.push('Qualified for specialist training');
	if (record.senior?.day === day) notes.push('Qualified for a senior post');
	if (record.pickup?.reunion?.day === day) notes.push('Joint rescue drill complete');
	return notes.join(' · ');
};

const object = function (value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
};
const isDay = function (value: unknown, latest: number): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 2 && value <= latest;
};
const isAssignment = function (value: unknown, latest: number): value is Assignment & Record<string, unknown> {
	return object(value) && isDay(value['day'], latest) && isPlanetId(value['planetId'])
		&& typeof value['mission'] === 'string' && Object.hasOwn(MISSION_NAMES, value['mission']);
};
const isRecord = function (value: unknown, campaign: Campaign): value is PilotService {
	if (!object(value)) return false;
	const { pilot, last, shockDay, school, senior, pickup } = value;
	if (!isCompanyPilotId(pilot, campaign) || pilot === 'player' || !isAssignment(last, campaign.day)) return false;
	const wins = campaign.pilotWins?.[pilot] ?? 0;
	if (shockDay !== undefined && !isDay(shockDay, last.day)) return false;
	if (school !== undefined && (!isAssignment(school, last.day) || wins < SPECIALIST_WINS
		|| school['specialty'] !== undefined && school['specialty'] !== 'spotter' && school['specialty'] !== 'pathfinder')) return false;
	if (senior !== undefined && (!isAssignment(senior, last.day) || wins < VETERAN_WINS || !school?.['specialty'] || senior.day <= school.day
		|| senior['appointment'] !== undefined && senior['appointment'] !== 'instructor' && senior['appointment'] !== 'chief')) return false;
	if (pickup === undefined) return true;
	if (!isAssignment(pickup, last.day) || shockDay === undefined || pickup.day > shockDay) return false;
	const { partner, decision, reunion, award } = pickup;
	if (!isCompanyPilotId(partner, campaign) || partner === pilot || decision !== undefined && decision !== 'drill' && decision !== 'settle') return false;
	if (reunion === undefined) return award === undefined;
	return decision === 'drill' && isAssignment(reunion, last.day) && reunion.day > pickup.day && wins > 0
		&& (award === undefined || award === 'insignia' || award === 'license');
};
export const parsePilotService = function (raw: unknown, campaign: Campaign): readonly PilotService[] | undefined {
	if (!Array.isArray(raw)) return;
	const records: PilotService[] = [];
	const seen = new Set<PilotId>();
	for (const record of raw) {
		if (!isRecord(record, campaign) || seen.has(record.pilot)) return;
		records.push(record);
		seen.add(record.pilot);
	}
	return records;
};
