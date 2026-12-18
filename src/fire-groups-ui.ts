import { html, nothing, render, type TemplateResult } from 'lit-html';
import { CHAIN_LIMIT, GROUPS, type FireGroups, type GroupIndex } from './fire-groups';
import { getFrame } from './frames';
import { getHardpoints } from './hardpoints';

export const renderFireGroups = function (
	root: HTMLElement, groups: FireGroups, prompt: (number: number) => TemplateResult | undefined,
	apply: (preferred?: GroupIndex) => void, close: () => void, storage: () => string | null,
) {
	const { rows } = groups;
	const frame = getFrame(groups.frame);
	const sockets = getHardpoints(groups.frame);
	const change = function (index?: GroupIndex) {
		apply(index);
		draw();
	};
	const draw = function () {
		render(html`
			<header class="dialog-heading"><span class="eyebrow">${frame.chassisName} ${frame.variant} / Fire control</span><h2>Fire groups</h2></header>
			<div class="dialog-body">
				<p>Assign each weapon to one or more groups. Select weapons in firing order for <strong>Chain</strong>.</p>
				<div class="group-table">
					<div class="group-row group-head"><span>Weapon / mount</span>
						${GROUPS.map(function (index) { return html`<span>Group ${index + 1}${prompt(index + 1) ?? nothing}</span>`; })}
					</div>
					${rows.map(function ({ slot, number, name, heat, weapon }) {
						const unassigned = !GROUPS.some(function (index) { return groups.members(index).includes(slot); });
						return html`<div class="group-row">
							<div class="group-weapon">
								<b>${number} · ${name} <small>${Number(heat.toFixed(2))} heat${weapon.kind === 'laser' ? '/s' : ''}</small></b>
								<small>${sockets[slot]?.name}${unassigned ? html` <strong>· Unassigned</strong>` : nothing}</small>
							</div>
							${GROUPS.map(function (index) {
								const position = groups.members(index).indexOf(slot);
								return html`<button ?data-menu-initial=${rows[0]?.slot === slot && index === 0} aria-pressed=${position >= 0}
									aria-label="Group ${index + 1} · Weapon ${number} · ${name}"
									@click=${function () { groups.toggle(index, slot); change(index); }}>${position < 0 ? '–' : groups.group(index).mode === 'chain' ? position + 1 : '✓'}</button>`;
							})}
						</div>`;
					})}
					<div class="group-row">
						<strong>Firing mode</strong>
						${GROUPS.map(function (index) {
							const { members, mode } = groups.group(index);
							const label = members.length > 1 ? mode : members.length ? 'solo' : 'empty';
							return html`<button class="group-mode" ?disabled=${members.length < 2} aria-label="Group ${index + 1} mode · ${label}"
								@click=${function () { groups.switchMode(index); change(index); }}>${label}</button>`;
						})}
					</div>
				</div>
				<p><strong>Link</strong> fires ready weapons together. <strong>Chain</strong> staggers them while held, skipping shots that would exceed ${CHAIN_LIMIT} heat. Both wait for a clear shot on tracked targets.</p>
				<small>${storage()}</small>
			</div>
			<footer class="dialog-actions">
				<button class="secondary" @click=${function () { groups.reset(); change(); }}>RESET GROUPS</button>
				<button class="primary" @click=${close}>DONE</button>
			</footer>`, root);
	};
	draw();
};
