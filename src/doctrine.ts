import type { WeaponModelId } from './arsenal';
import type { FactionId, MissionKind } from './campaign-types';
import type { ChassisId } from './frames';
import type { EnhancementKind } from './rigs';
import type { Economy } from './universe';

interface Doctrine {
	readonly insignia: string;
	readonly objective: Economy;
	readonly ambition: number;
	readonly chassis: readonly ChassisId[];
	readonly weapons: readonly WeaponModelId[];
	readonly gear: readonly EnhancementKind[];
	readonly missions: readonly MissionKind[];
}

// Preferences weight supply, local work and military planning. They never
// restrict the chassis or equipment a mercenary can buy or encounter.
export const DOCTRINES: Readonly<Record<FactionId, Doctrine>> = {
	freeholds: {
		insignia: '✦', objective: 'settlement', ambition: 2,
		chassis: ['kestrel', 'rook'], weapons: ['machine-gun', 'scattergun', 'stream-rockets'],
		gear: ['boost', 'ammo'], missions: ['defend', 'recovery', 'raid'],
	},
	combine: {
		insignia: '⬢', objective: 'resource', ambition: 4,
		chassis: ['bastion', 'maul'], weapons: ['autocannon', 'cluster-rockets-4', 'cluster-rockets-6'],
		gear: ['plating', 'stabilizers'], missions: ['demolition', 'clearance', 'defend'],
	},
	accord: {
		insignia: '◈', objective: 'relay', ambition: 3,
		chassis: ['specter', 'longbow'], weapons: ['laser', 'ppc', 'stream-missiles'],
		gear: ['ecm', 'radar', 'targeting'], missions: ['recovery', 'acquisition', 'assassination'],
	},
	directorate: {
		insignia: '▲', objective: 'industry', ambition: 6,
		chassis: ['warden', 'harrow', 'morrow'], weapons: ['autocannon', 'cluster-missiles-4', 'cluster-rockets'],
		gear: ['guidance', 'ammo'], missions: ['raid', 'demolition', 'assassination'],
	},
	exchange: {
		insignia: '◎', objective: 'trade', ambition: 2,
		chassis: ['rook', 'morrow', 'sidelifter'], weapons: ['stream-missiles-4', 'cluster-missiles', 'machine-gun'],
		gear: ['radar', 'guidance'], missions: ['escort', 'recovery', 'clearance'],
	},
	covenant: {
		insignia: '✶', objective: 'remote', ambition: 1,
		chassis: ['blackstep', 'bastion', 'longbow'], weapons: ['ppc', 'pulse-laser', 'plasma-cannon'],
		gear: ['coolant', 'sinks'], missions: ['defend', 'acquisition', 'clearance'],
	},
};
