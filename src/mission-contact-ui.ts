import { html, nothing } from 'lit-html';
import type { CampaignResult } from './campaign';
import { getAuthoredStep, type ChainProgress } from './contract-chains';
import type { MissionContact } from './mission-contacts';
import { missionTransmission } from './mission-transmissions';
import { bindPilotPortrait } from './pilot-portraits/portrait';

export const contactPortrait = function (sender: MissionContact) {
	return html`<span class="pilot-portrait"><img data-contact=${sender.id} ${bindPilotPortrait(sender)} alt=""></span>`;
};

export const contactMessage = function (sender: MissionContact, message: string) {
	return html`<div class="contact-message">
		${contactPortrait(sender)}
		<div><small><b>${sender.name} · </b>${sender.role}</small><blockquote>“${message}”</blockquote></div>
	</div>`;
};

export const contactReply = function (story: ChainProgress | undefined, { contract, won, aborted }: CampaignResult) {
	if (aborted) return nothing;
	const transmission = missionTransmission(contract, getAuthoredStep(story, contract));
	const message = won ? transmission.onWin : transmission.onLoss;
	return message ? contactMessage(transmission.contact, message) : nothing;
};
