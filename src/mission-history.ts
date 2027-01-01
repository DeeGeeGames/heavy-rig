import type { Campaign, CampaignResult } from './campaign';
import type { Contract } from './campaign-types';
import { COMMAND_LEAD_WINS, type CarrierId } from './carriers';
import type { CrewCheck } from './crew-resolution';
import type { PilotId } from './pilots';

export const MISSION_HISTORY_LIMIT = 100;

export interface LeadRecord {
	readonly pilotId: Exclude<PilotId, 'player'>;
	readonly wins: number;
}

export interface MissionRecord extends Pick<CampaignResult, 'day' | 'squad' | 'crew' | 'companyReputation'> {
	readonly contract: Pick<Contract, 'id' | 'title' | 'kind' | 'tier' | 'planetId'>;
	readonly shipId: CarrierId;
	readonly outcome: 'won' | 'failed' | 'aborted';
	readonly netPay: number;
	readonly lead?: LeadRecord;
}

// A pilot can fly only once per day. Capture their settled total while this
// is still the latest report, before a later sortie changes their record.
export const reportedLead = function (company: Campaign, result: CampaignResult): LeadRecord | undefined {
	const pilotId = result.fieldLead?.pilotId;
	if (!result.crew || !pilotId || pilotId === 'player') return;
	const wins = company.leadWins?.[pilotId] ?? 0;
	if (result.won && !wins) return;
	return { pilotId, wins };
};

export const leadProgress = function (lead: LeadRecord, won: boolean) {
	const count = lead.wins >= COMMAND_LEAD_WINS ? `${lead.wins} total · Qualified for command` : `${lead.wins}/${COMMAND_LEAD_WINS} for command`;
	return (won ? '+1 lead win' : 'No lead win') + ' · ' + count;
};

export const netPayment = function (result: CampaignResult) { return result.payout - (result.repairRepayment ?? 0); };

export const rollText = function (check: CrewCheck) {
	return `${check.passed ? 'passed' : 'failed'} · rolled ${check.roll} / needed ${check.chance} or less`;
};

// Keep the current full debrief as the single source for the latest day.
// This also gives existing saves their last known missions without inventing older results.
export const missionHistory = function (company: Campaign): readonly MissionRecord[] {
	const reports = company.lastOperationDay ?? (company.lastResult ? [company.lastResult] : []);
	const latest = reports.map(function (report): MissionRecord {
		const { day, shipId, squad, crew, companyReputation, contract: { id, title, kind, tier, planetId } } = report;
		const lead = reportedLead(company, report);
		return {
			day, shipId: shipId ?? 'wayfarer', contract: { id, title, kind, tier, planetId },
			outcome: report.won ? 'won' : report.aborted ? 'aborted' : 'failed',
			netPay: netPayment(report), companyReputation,
			...(squad ? { squad } : {}), ...(crew ? { crew } : {}), ...(lead ? { lead } : {}),
		};
	});
	return [...latest, ...(company.previousMissions ?? [])].slice(0, MISSION_HISTORY_LIMIT);
};
