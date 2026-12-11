import { html } from 'lit-html';
import type { PlannedOperation } from './campaign';
import type { ChoicePicker } from './choice-picker';
import { termsSummary, validContractTerms, type ContractTerms } from './contract-terms';

export interface ContractTermsActions {
	picker: ChoicePicker;
	setTerms: (contractId: string, terms: ContractTerms | undefined) => void;
}

export const contractTermsPicker = function (operation: PlannedOperation, actions: ContractTermsActions, view: 'squad' | 'operations') {
	const { contract, terms } = operation;
	if (!validContractTerms('salvage', contract)) return html`<span class="operation-kind">Fixed terms · ${termsSummary(operation)}</span>`;
	const id = view === 'squad' ? 'squad-terms' : `operation-terms-${contract.id}`;
	return html`<div data-contract-terms=${contract.id}>
		${actions.picker.field<ContractTerms | 'cash'>(id, 'Negotiate · Base pay on success', terms ?? 'cash', [
			{ value: 'cash', label: `Cash · ${termsSummary({ ...operation, terms: undefined })}`,
				detail: 'Full posted rate. The field lead fee stays separate under all terms.' },
			{ value: 'salvage', label: `Salvage · ${termsSummary({ ...operation, terms: 'salvage' })}`,
				detail: 'Take one item from the field. Recovered rigs come fitted. If the ship lacks space, you get the full cash rate.' },
			{ value: 'cover', label: `Cover · ${termsSummary({ ...operation, terms: 'cover' })}`,
				detail: '85% of posted pay plus half the standard repair cost of new squad damage. Order repairs in Engineering.' },
		], function (value) { actions.setTerms(contract.id, value === 'cash' ? undefined : value); }, 'Terms on success')}
	</div>`;
};
