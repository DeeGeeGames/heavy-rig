import { html, nothing, render, type TemplateResult } from 'lit-html';
import { CHAIN_LIMIT, type FireGroups } from './fire-groups';
import type { WeaponIndex } from './hardpoints';
import { getFrame } from './frames';

export const renderFireGroups = function (
	root: HTMLElement, groups: FireGroups, prompt: (number: number) => TemplateResult | undefined,
	apply: (preferred?: WeaponIndex) => void, close: () => void, storage: () => string | null,
) {
	const { rows } = groups;
	const frame = getFrame(groups.frame);
	const change = function (slot?: WeaponIndex) {
		apply(slot);
		draw();
	};
	const draw = function () {
		render(html`
			<header class="dialog-heading"><span class="eyebrow">${frame.chassisName} ${frame.variant} / Fire control</span><h2>Fire groups</h2></header>
			<div class="dialog-body">
				<p>Choose extra weapons for each trigger. Select <strong>Link</strong> to switch to <strong>Chain</strong>.</p>
				<div class="group-table" style="--mounts: ${rows.length}">
					<div class="group-head"><span>Trigger</span><span>Weapons</span><span>Mode</span></div>
					${rows.map(function ({ slot, number, name, heat, weapon }) {
						const group = groups.group(slot);
						return html`<div class="group-row">
							<div class="group-trigger">
								<span><b>${number} · ${name}</b><small>${Number(heat.toFixed(2))} heat${weapon.kind === 'laser' ? '/s' : ''}</small></span>
								${prompt(number) ?? nothing}
							</div>
							<div class="group-members">
								${rows.map(function (member) {
									return html`<button ?data-menu-initial=${rows[0]?.slot === slot && rows[1]?.slot === member.slot} ?disabled=${slot === member.slot} aria-pressed=${groups.members(slot).includes(member.slot)}
										aria-label="Trigger ${number} · Weapon ${member.number} · ${member.name}"
										@click=${function () { groups.toggle(slot, member.slot); change(slot); }}>${member.number}</button>`;
								})}
							</div>
							<button class="group-mode" ?disabled=${!group} aria-label="Trigger ${number} mode · ${group?.mode ?? 'solo'}"
								@click=${function () { groups.switchMode(slot); change(slot); }}>${group?.mode ?? 'solo'}</button>
						</div>`;
					})}
				</div>
				<p><strong>Link</strong> fires ready weapons together. <strong>Chain</strong> staggers them while held, skipping shots that would exceed ${CHAIN_LIMIT} heat. Both wait for a clear shot on tracked targets.</p>
				<small>${storage()}</small>
			</div>
			<footer class="dialog-actions">
				<button class="secondary" @click=${function () { groups.reset(); change(); }}>RESET TO SOLO</button>
				<button class="primary" @click=${close}>DONE</button>
			</footer>`, root);
	};
	draw();
};
