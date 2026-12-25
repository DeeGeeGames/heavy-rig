import type { Campaign } from './campaign';
import { addTransport, rewindDeployment } from './company';
import { MERIDIAN_DEED, MERIDIAN_FREIGHT, MERIDIAN_RESCUE, MERIDIAN_TITLE, type ChainProgress } from './contract-chains';
import { addRecoveredRig } from './contract-terms';
import { getHardpoints } from './hardpoints';
import { B17_RIG_ID, isRigBuild, starterBuild, type RigBuild } from './rigs';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, transportSeats } from './transports';

export interface MeridianRecord {
	readonly starter: 'kestrel' | 'specter';
	readonly scene?: 'home' | 'rescue' | 'freight' | 'epilogue';
	readonly delivery?: { readonly rig: boolean; readonly pod: boolean };
	readonly verdict?: 'freeholds' | 'accord';
	readonly pendingBuild?: RigBuild;
	readonly b17?: 'pending' | 'recovered' | 'declined';
}

export const recordMeridianEscape = function (campaign: Campaign, starter: MeridianRecord['starter']): Campaign {
	if (campaign.story?.id !== 'meridian' || !campaign.introComplete || campaign.meridian) return campaign;
	return { ...campaign, meridian: { starter, scene: 'home' } };
};

export const settleMeridian = function (campaign: Campaign, id: string, won: boolean, b17Destroyed: boolean, build?: RigBuild): Campaign {
	const record = campaign.meridian;
	if (!record || campaign.story?.committed !== id) return campaign;
	if (id === MERIDIAN_RESCUE && !record.delivery) {
		// Keep actual battle damage in the sortie report. The yard restores only
		// the damage incurred on this deployment, including a failed extraction.
		const repaired = rewindDeployment(campaign);
		if (!won) return repaired;
		const recovered = addRecoveredRig(repaired, 'wayfarer', record.starter === 'kestrel' ? 'specter' : 'kestrel', 65);
		const pod = transportSeats(recovered.transports) < CARRIER_TRANSPORT_SEATS;
		return { ...(pod ? addTransport(recovered, 'pod') : recovered),
			meridian: { ...record, scene: 'rescue', delivery: { rig: recovered !== repaired, pod } } };
	}
	if (won && id === MERIDIAN_FREIGHT) return { ...campaign, meridian: { ...record, scene: 'freight' } };
	if (!won || record.verdict || (id !== MERIDIAN_DEED && id !== MERIDIAN_TITLE)) return campaign;
	return { ...campaign, meridian: { ...record, scene: 'epilogue', verdict: id === MERIDIAN_DEED ? 'freeholds' : 'accord',
		...(b17Destroyed && campaign.deployed ? { b17: 'pending', pendingBuild: build ?? starterBuild() } : {}) } };
};

export const resolveBlackstepSalvage = function (campaign: Campaign, recover: boolean): Campaign {
	const record = campaign.meridian;
	if (record?.b17 !== 'pending' || campaign.active || campaign.deployed) return campaign;
	const { pendingBuild, ...resolved } = record;
	if (!recover) return { ...campaign, meridian: { ...resolved, b17: 'declined' } };
	if (campaign.fleet.length >= CARRIER_RIG_BERTHS) return campaign;
	const mounts = getHardpoints('blackstep');
	const wreck = { frameId: B17_RIG_ID, build: pendingBuild ?? starterBuild(), integrity: 0, loadout: mounts.map(function () { return null; }), reserves: mounts.map(function () { return 0; }) } as const;
	return { ...campaign, meridian: { ...resolved, b17: 'recovered' }, fleet: [...campaign.fleet, wreck],
		selectedFrame: campaign.fleet.length ? campaign.selectedFrame : B17_RIG_ID };
};

export const parseMeridianRecord = function (value: unknown, story: ChainProgress): MeridianRecord | undefined {
	if (!value || typeof value !== 'object' || !('starter' in value) || (value.starter !== 'kestrel' && value.starter !== 'specter')) return;
	const delivery = 'delivery' in value ? value.delivery : undefined;
	const verdict = story.completed.includes(MERIDIAN_DEED) ? 'freeholds' : story.completed.includes(MERIDIAN_TITLE) ? 'accord' : undefined;
	if (verdict !== ('verdict' in value ? value.verdict : undefined)) return;
	const scene = verdict ? 'epilogue' : story.completed.includes(MERIDIAN_FREIGHT) ? 'freight' : story.completed.includes(MERIDIAN_RESCUE) ? 'rescue' : 'home';
	if ('scene' in value && value.scene !== scene) return;
	const record: MeridianRecord = { starter: value.starter, ...('scene' in value ? { scene } : {}) };
	const b17 = 'b17' in value ? value.b17 : undefined;
	const pending = 'pendingBuild' in value ? value.pendingBuild : undefined;
	if (b17 === 'pending' ? !isRigBuild(pending) : pending !== undefined) return;
	if (b17 !== undefined && (!verdict || (b17 !== 'pending' && b17 !== 'recovered' && b17 !== 'declined'))) return;
	if (!story.completed.includes(MERIDIAN_RESCUE)) return delivery === undefined ? record : undefined;
	if (!delivery || typeof delivery !== 'object' || !('rig' in delivery) || typeof delivery.rig !== 'boolean'
		|| !('pod' in delivery) || typeof delivery.pod !== 'boolean') return;
	return { ...record, delivery: { rig: delivery.rig, pod: delivery.pod }, ...(verdict ? { verdict } : {}), ...(b17 ? { b17 } : {}), ...(isRigBuild(pending) ? { pendingBuild: pending } : {}) };
};
