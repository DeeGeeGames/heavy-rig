import { html, nothing } from 'lit-html';
import { FACTIONS, MAX_CREDITS, type Campaign } from './campaign';
import { carrierName, type CarrierId } from './carriers';
import { permitsFaction, ruleValue, type PolicyAxis } from './fleet-policy';
import type { FleetActions } from './fleet-ui';
import { fundTransferIssue, shipAccount, shipProfit, type PayoutPolicy, type ShipMonth } from './ship-finances';
import { selectWorkspacePane, type WorkspacePane } from './workspace';

const credits = function (value: number) { return `${value.toLocaleString()} CR`; };
const expenseNames = [
	['repairs', 'Repairs'], ['payroll', 'Payroll'], ['rigUpkeep', 'Rig maintenance'], ['transportUpkeep', 'Transport upkeep'],
	['travel', 'Route fares'], ['deployment', 'Deployment fees'], ['hires', 'Hiring'], ['equipment', 'Equipment'], ['rigs', 'Rig purchases'], ['transports', 'Transport purchases'], ['other', 'Other expenses'],
] as const;

const monthLedger = function (month: ShipMonth, closingCash: number, closingArrears: number) {
	const expenses = Object.values(month.expenses).reduce(function (sum, value) { return sum + value; }, 0);
	return html`<dl class="frame-specifications fleet-ledger">
		<dt>Opening cash</dt><dd>${credits(month.openingCash)}</dd>
		<dt>Operating revenue</dt><dd>${credits(month.revenue)}</dd>
		${expenseNames.filter(function ([key]) { return month.expenses[key] !== 0; }).map(function ([key, name]) {
			return html`<dt>${name}</dt><dd>${month.expenses[key] < 0 ? '+' : '−'}${credits(Math.abs(month.expenses[key]))}</dd>`;
		})}
		<dt>Operating expenses</dt><dd>${credits(expenses)}</dd><dt>Operating profit</dt><dd>${credits(shipProfit(month))}</dd>
		<dt>Player grants</dt><dd>+${credits(month.grants)}</dd><dt>Player withdrawals</dt><dd>−${credits(month.withdrawals)}</dd>
		<dt>Policy payouts</dt><dd>−${credits(month.payouts)}</dd><dt>Cash balance</dt><dd>${credits(closingCash)}</dd>
		${month.openingArrears || closingArrears ? html`<dt>Unpaid expenses</dt><dd>${credits(month.openingArrears)} → ${credits(closingArrears)}</dd>` : nothing}
	</dl>`;
};

const amountInput = function (event: Event): HTMLInputElement | undefined {
	event.preventDefault();
	if (!(event.currentTarget instanceof HTMLFormElement)) return;
	const input = event.currentTarget.elements.namedItem('amount');
	return input instanceof HTMLInputElement && input.reportValidity() && Number.isSafeInteger(input.valueAsNumber) ? input : undefined;
};

const returnToFleet = function (root: HTMLElement) {
	return html`<button class="secondary" type="button" @click=${function () { selectWorkspacePane(root, 'fleet'); }}>← FLEET COMMAND</button>`;
};

interface PayoutDraft {
	readonly ship: CarrierId;
	readonly company: Campaign;
	readonly policy: PayoutPolicy;
	readonly kind: PayoutPolicy['kind'];
	readonly limit: number;
	readonly percent: number;
}
const payoutDrafts = new WeakMap<HTMLElement, PayoutDraft>();

export const financePane = function (root: HTMLElement, company: Campaign, actions: FleetActions, refresh: () => void): WorkspacePane | undefined {
	const ship = actions.shipId;
	const account = shipAccount(company, ship);
	if (!account) return;
	const policy = account.policy;
	const previous = payoutDrafts.get(root);
	const draft: PayoutDraft = previous?.ship === ship && (previous.company === company || previous.policy === policy) ? previous : {
		ship, company, policy, kind: policy.kind, limit: policy.kind === 'limit' ? policy.limit : 5000, percent: policy.kind === 'share' ? policy.percent : 20,
	};
	payoutDrafts.set(root, draft);
	const closed = account.lastMonth;
	const transfer = function (event: SubmitEvent) {
		const input = amountInput(event);
		const direction = event.submitter instanceof HTMLButtonElement ? event.submitter.value : 'grant';
		if (!input || direction !== 'grant' && direction !== 'withdraw') return;
		const issue = fundTransferIssue(company, ship, direction, input.valueAsNumber);
		if (issue) { input.setCustomValidity(issue); input.reportValidity(); input.setCustomValidity(''); return; }
		actions.transferFunds(ship, direction, input.valueAsNumber);
	};
	const payoutControl = function () {
		const cap = draft.kind === 'limit';
		const update = function (event: SubmitEvent) {
			const input = amountInput(event);
			if (input) actions.setPayoutPolicy(ship, cap ? { kind: 'limit', limit: input.valueAsNumber } : { kind: 'share', percent: input.valueAsNumber });
		};
		const rememberAmount = function (event: Event) {
			const input = event.currentTarget;
			if (!(input instanceof HTMLInputElement) || !input.validity.valid || !Number.isSafeInteger(input.valueAsNumber)) return;
			payoutDrafts.set(root, { ...draft, ...(cap ? { limit: input.valueAsNumber } : { percent: input.valueAsNumber }) });
		};
		return html`<form class="fleet-cash-form" @submit=${update}>
			<label>${cap ? 'Cash reserve (CR)' : 'Monthly profit share (%)'}
				<input type="number" name="amount" data-payout-amount=${draft.kind} min="0" max=${cap ? MAX_CREDITS : 100} step="1" required
					.value=${String(cap ? draft.limit : draft.percent)} @input=${rememberAmount}></label>
			<button type="submit" class="secondary" data-set-payout=${draft.kind}>Apply payout policy</button></form>`;
	};
	return { id: 'ship-finance', label: `${carrierName(ship)} finances`, scrollable: true, items: [
		html`<dl class="frame-specifications"><dt>Company treasury</dt><dd data-company-cash>${credits(company.credits)}</dd><dt>Ship operating cash</dt><dd data-ship-cash>${credits(account.cash)}</dd>
			${account.arrears ? html`<dt>Unpaid operating costs</dt><dd>${credits(account.arrears)}</dd>` : nothing}</dl>`,
		html`<form class="fleet-cash-form" @submit=${transfer}><label>Transfer amount (CR)<input type="number" name="amount" data-transfer-cash min="1" max=${MAX_CREDITS} step="1" required value="1000"></label>
			<button type="submit" class="secondary" data-fund-direction="grant" value="grant">Transfer to ship →</button>
			<button type="submit" class="secondary" data-fund-direction="withdraw" value="withdraw">Transfer to company →</button></form>`,
		html`<h3>Payout policy</h3><p class="workspace-copy" data-payout-policy>${policy.kind === 'limit'
			? `Current policy: keep ${credits(policy.limit)} aboard and transfer excess cash to the company treasury at daily settlement.`
			: `Current policy: transfer ${policy.percent}% of positive operating profit to the company treasury at month end.`}</p>`,
		actions.picker.field('fleet-payout-method', 'Payout method', draft.kind, [
			{ value: 'limit' as const, label: 'Keep a cash reserve', detail: 'Transfer excess cash at daily settlement.' },
			{ value: 'share' as const, label: 'Share monthly profit', detail: 'Transfer a percentage of positive operating profit at month end.' },
		], function (kind) { payoutDrafts.set(root, { ...(payoutDrafts.get(root) ?? draft), kind }); refresh(); }),
		payoutControl(),
		html`<p class="workspace-copy">Only one payout method is active. Apply the policy to save changes.</p>`,
		html`<h3>Current month · from day ${account.current.startDay}</h3>${monthLedger(account.current, account.cash, account.arrears)}`,
		...(closed ? [html`<h3 data-closed-month>Closed month · days ${closed.startDay}–${closed.endDay}</h3>${monthLedger(closed, closed.closingCash, closed.closingArrears)}`] : []),
	], actions: returnToFleet(root) };
};

const ruleSection = function (company: Campaign, scope: 'company' | CarrierId, axis: PolicyAxis, actions: FleetActions) {
	return html`<div class="fleet-rule-group"><h3>${axis === 'employer' ? 'Work for' : 'Fight against'}</h3>
		${FACTIONS.map(function (faction) {
			const explicit = ruleValue(company, scope, axis, faction.id);
			const mode = explicit === undefined ? 'inherit' : explicit ? 'allow' : 'deny';
			const fallback = scope === 'company' ? true : ruleValue(company, 'company', axis, faction.id) ?? true;
			const effective = scope === 'company' ? explicit ?? true : permitsFaction(company, scope, axis, faction.id);
			return html`<div class="fleet-faction-rule" data-faction-rule=${`${scope}/${axis}/${faction.id}`}>
				<span><b>${faction.shortName}</b><small>${effective ? 'Permitted' : 'Prohibited'}</small></span>
				${actions.picker.field(`policy-${scope}-${axis}-${faction.id}`, axis === 'employer' ? 'Employer' : 'Opponent', mode, [
					{ value: 'inherit' as const, label: `${scope === 'company' ? 'Default' : 'Use company rule'} · ${fallback ? 'allow' : 'deny'}` },
					{ value: 'allow' as const, label: 'Allow' }, { value: 'deny' as const, label: 'Deny' },
				], function (value) { actions.setFactionRule(scope, axis, faction.id, value === 'inherit' ? undefined : value === 'allow'); },
				`${scope === 'company' ? 'Company' : carrierName(scope)} · ${axis === 'employer' ? 'Work for' : 'Fight against'} ${faction.name}`)}
			</div>`;
		})}</div>`;
};

export const policyPane = function (root: HTMLElement, company: Campaign, actions: FleetActions, companyRules: boolean): WorkspacePane {
	const scope = companyRules ? 'company' : actions.shipId;
	const label = companyRules ? 'Company faction rules' : `${carrierName(actions.shipId)} faction rules`;
	return { id: companyRules ? 'company-rules' : 'ship-rules', label, scrollable: true,
		items: [ruleSection(company, scope, 'employer', actions), ruleSection(company, scope, 'opponent', actions)], actions: returnToFleet(root) };
};
