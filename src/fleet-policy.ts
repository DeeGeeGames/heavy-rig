import { isFactionId } from './universe';
import { isContainment } from './infestation';
import { isLocalDispatch } from './lifeline';
import { getFaction, reserveReplacement, type Campaign } from './campaign';
import type { Contract, FactionId } from './campaign-types';
import { carrierIds, isCarrierId, type CarrierId } from './carriers';

export type PolicyAxis = 'employer' | 'opponent';
export type PolicyScope = 'company' | CarrierId;
export type FleetRules = Partial<Record<PolicyAxis, Partial<Record<FactionId, boolean>>>>;
export type FleetPolicy = Partial<Record<PolicyScope, FleetRules>>;

export const ruleValue = function (campaign: Campaign, scope: PolicyScope, axis: PolicyAxis, faction: FactionId) {
	return campaign.factionPolicy?.[scope]?.[axis]?.[faction];
};
export const permitsFaction = function (campaign: Campaign, id: CarrierId, axis: PolicyAxis, faction: FactionId): boolean {
	return ruleValue(campaign, id, axis, faction) ?? ruleValue(campaign, 'company', axis, faction) ?? true;
};
export const contractPolicyIssue = function (campaign: Campaign, id: CarrierId, contract: Contract): string | undefined {
	if (isLocalDispatch(contract)) return id === 'wayfarer' ? undefined : 'Local dispatch requires the Wayfarer.';
	if (!permitsFaction(campaign, id, 'employer', contract.employer)) return `Faction policy bars work for the ${getFaction(contract.employer).name}.`;
	if (!contract.nonState && !isContainment(contract) && !permitsFaction(campaign, id, 'opponent', contract.opponent)) return `Faction policy protects the ${getFaction(contract.opponent).name} from attack.`;
	return undefined;
};
export const setFactionRule = function (campaign: Campaign, scope: PolicyScope, axis: PolicyAxis, faction: FactionId, value: boolean | undefined): Campaign {
	if (scope !== 'company' && !carrierIds(campaign).includes(scope) || ruleValue(campaign, scope, axis, faction) === value) return campaign;
	const policy = { ...campaign.factionPolicy }, rules = { ...policy[scope] }, factions = { ...rules[axis] };
	if (value === undefined) delete factions[faction];
	else factions[faction] = value;
	if (Object.keys(factions).length) rules[axis] = factions;
	else delete rules[axis];
	if (Object.keys(rules).length) policy[scope] = rules;
	else delete policy[scope];
	if (Object.keys(policy).length) return reserveReplacement({ ...campaign, factionPolicy: policy });
	const { factionPolicy: _old, ...remaining } = campaign;
	return reserveReplacement(remaining);
};

const record = function (raw: unknown): raw is Record<string, unknown> { return typeof raw === 'object' && raw !== null && !Array.isArray(raw); };
export const parseFleetPolicy = function (raw: unknown, campaign: Campaign): FleetPolicy | undefined {
	if (!record(raw)) return;
	const policy: FleetPolicy = {};
	const ids = carrierIds(campaign);
	for (const [scope, entries] of Object.entries(raw)) {
		if (scope !== 'company' && (!isCarrierId(scope) || !ids.includes(scope)) || !record(entries)) return;
		const rules: FleetRules = {};
		for (const [axis, factions] of Object.entries(entries)) {
			if (axis !== 'employer' && axis !== 'opponent' || !record(factions)) return;
			const values: Partial<Record<FactionId, boolean>> = {};
			for (const [faction, value] of Object.entries(factions)) {
				if (!isFactionId(faction) || typeof value !== 'boolean') return;
				values[faction] = value;
			}
			rules[axis] = values;
		}
		policy[scope] = rules;
	}
	return policy;
};
