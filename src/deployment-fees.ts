import { storyOffers } from './contract-chains';
import { forecastArrival, getContracts, meetsContractTerms, reconciliationOffer, reviewOperations, type Campaign } from './campaign';
import type { PlanetId } from './campaign-types';
import { charterOffers } from './charter';
import { frameWeight, loadedMounts } from './combat-resources';
import { canDeploySquad, deploymentIssue, getOwnedMech, type OwnedMech, type RepairPayment } from './company';
import { fleetOrderIssue, setFleetOrder } from './fleet-orders';
import { contractPolicyIssue } from './fleet-policy';
import type { PilotAssignment } from './pilots';
import { rigFrameId } from './rigs';
import { localShipFunds } from './ship-finances';
import { getJumpRoute, isPlanetId, tripDays } from './universe';

const CREDITS_PER_TON = 5;

// Bill the entire sortie once, rounding only after combining all carried loads.
export const equippedQuote = function (rigs: readonly OwnedMech[]) {
	const mass = rigs.reduce(function (total, rig) {
		const mounts = loadedMounts(rig.loadout, rig.reserves, rig.build);
		return total + frameWeight(rigFrameId(rig.frameId), mounts).total;
	}, 0);
	const tons = Math.round(mass * 1000) / 1000;
	return { tons, fee: Math.round(tons * CREDITS_PER_TON) };
};
export const deploymentQuote = function (campaign: Campaign, lineup: readonly PilotAssignment[]) {
	return equippedQuote(lineup.flatMap(function ({ pilotId, frameId }) {
		return pilotId && frameId ? getOwnedMech(campaign, frameId) ?? [] : [];
	}));
};

// Prepaid transport belongs to the commander. It cannot pay upkeep, be
// withdrawn as cash, or subsidize a second crew dispatched on the same day.
export const deploymentPayment = function (campaign: Campaign, lineup: readonly PilotAssignment[]) {
	const { tons, fee } = deploymentQuote(campaign, lineup);
	const live = lineup.some(function (seat) { return seat.pilotId === 'player'; });
	const sponsored = live && campaign.sponsorship?.kind === 'full';
	const prepaid = live && !sponsored ? Math.min(fee, campaign.launchCredit ?? 0) : 0;
	return { tons, fee, sponsored, prepaid, due: sponsored ? 0 : fee - prepaid };
};

export const deploymentFee = function (campaign: Campaign, lineup: readonly PilotAssignment[]): number {
	return deploymentPayment(campaign, lineup).due;
};

export const deploymentSummary = function (campaign: Campaign, lineup: readonly PilotAssignment[]): string {
	const { tons, fee, due, prepaid, sponsored } = deploymentPayment(campaign, lineup);
	const terms = sponsored ? ' · Sponsor covers launch' : prepaid ? ` · ${prepaid.toLocaleString()} CR prepaid · ${due.toLocaleString()} CR due` : ' upfront';
	return `${tons} t × ${CREDITS_PER_TON} CR/t · ${fee.toLocaleString()} CR${terms}`;
};

export const loanTerms = function (principal: number) {
	const premium = Math.round(principal / 5);
	return { principal, premium, total: principal + premium };
};

export const repairLoanTerms = function ({ deferred, launch = 0 }: RepairPayment) {
	return loanTerms(deferred + launch);
};

export const loanSummary = function ({ principal, premium, total }: ReturnType<typeof loanTerms>): string {
	return `Borrow ${principal.toLocaleString()} CR + ${premium.toLocaleString()} CR premium (20%). Repay ${total.toLocaleString()} CR from 20% of contract earnings or pay early in Engineering.`;
};

export const canBorrow = function (campaign: Campaign): boolean {
	return !campaign.repairDebt && !localShipFunds(campaign) && !campaign.events?.pending && !campaign.deployed && !campaign.transit
		&& !campaign.workOrders.some(function (order) { return order.kind === 'repair' && order.payment.deferred; });
};

export const repayLoan = function (campaign: Campaign, amount: number): Campaign {
	const debt = campaign.repairDebt ?? 0;
	if (campaign.deployed || campaign.events?.pending || localShipFunds(campaign)
		|| !Number.isSafeInteger(amount) || amount <= 0 || amount > debt || amount > campaign.credits) return campaign;
	return { ...campaign, repairDebt: debt - amount, credits: campaign.credits - amount };
};

export const launchLoanQuote = function (campaign: Campaign) {
	if (!canBorrow(campaign)) return;
	const operation = campaign.operations?.find(function (op) {
		return op.shipId === 'wayfarer' && op.lineup.some(function (seat) { return seat.pilotId === 'player'; });
	});
	const lineup = campaign.active ? campaign.lineup : operation?.lineup;
	if (!lineup) return;
	const fee = deploymentFee(campaign, lineup);
	const shortfall = fee - campaign.credits;
	if (shortfall <= 0) return;
	const funded = { ...campaign, launchCredit: (campaign.launchCredit ?? 0) + shortfall };
	if (campaign.active ? !canDeploySquad(funded) : reviewOperations(funded).issues.length > 0) return;
	return { ...loanTerms(shortfall), fee, paid: campaign.credits };
};

export const financeLaunch = function (campaign: Campaign): Campaign {
	const quote = launchLoanQuote(campaign);
	return quote ? { ...campaign, repairDebt: quote.total, launchCredit: (campaign.launchCredit ?? 0) + quote.principal } : campaign;
};

export const travelLoanQuote = function (campaign: Campaign, destination: PlanetId) {
	if (!canBorrow(campaign) || campaign.active || campaign.sponsorship || !isPlanetId(destination) || destination === campaign.planetId) return;
	const { fare } = getJumpRoute(campaign.planetId, destination);
	if (fare <= campaign.credits || fleetOrderIssue({ ...campaign, credits: fare }, 'wayfarer', { kind: 'travel', destination })) return;
	const arrival = forecastArrival(campaign, destination);
	if (arrival.planetId !== destination) return;
	const reconciliation = reconciliationOffer(arrival, destination);
	const postings = [...getContracts(arrival), ...charterOffers(arrival, destination), ...(reconciliation ? [reconciliation] : []),
		...storyOffers(arrival).map(function ({ contract }) { return contract; })];
	if (!postings.some(function (contract) {
		return contract.planetId === destination && meetsContractTerms(arrival, contract) && !contractPolicyIssue(arrival, 'wayfarer', contract);
	})) return;
	const fees = arrival.fleet.flatMap(function ({ frameId }) {
		return deploymentIssue(arrival, frameId) ? [] : [deploymentFee(arrival, [{ pilotId: 'player', frameId }])];
	});
	const launch = fees.length ? Math.min(...fees) : 0;
	return { ...loanTerms(fare - campaign.credits + launch), fare, paid: campaign.credits, launch, ready: fees.length > 0 };
};

// Pay the selected leg immediately. Cancelling an uncommitted fleet order
// must never release the lender's advance as unrestricted company funds.
export const financeTravel = function (campaign: Campaign, destination: PlanetId): Campaign {
	const quote = travelLoanQuote(campaign, destination);
	if (!quote) return campaign;
	const ordered = setFleetOrder({ ...campaign, credits: quote.fare }, 'wayfarer', { kind: 'travel', destination });
	return { ...ordered, credits: 0, repairDebt: quote.total, launchCredit: (campaign.launchCredit ?? 0) + quote.launch,
		transit: { destination, fare: quote.fare, remainingDays: tripDays(campaign.planetId, destination) } };
};
