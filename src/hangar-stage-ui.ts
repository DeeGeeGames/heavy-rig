import { html } from 'lit-html';
import type { FrameDefinition } from './frames';
import { renderRightStickGlyph } from './input-prompts';

export const renderHangarStage = function (frame: FrameDefinition | undefined, markMount = false) {
	return html`<div class="hangar-stage">${frame ? html`
		<canvas data-hangar-frame=${frame.id} aria-label=${`${frame.name} rig preview`}></canvas>
		<span class="hangar-fallback">${frame.name} / ${frame.role}</span>
		<canvas class="hangar-lift" hidden aria-hidden="true"></canvas>
		${markMount ? html`<span class="mount-pin" aria-hidden="true" hidden></span>` : ''}
		<span class="hangar-turn-hint"><span>Drag</span>${renderRightStickGlyph()} ↔ Turn</span>
	` : html`<span class="hangar-fallback">No rig assigned</span>`}</div>`;
};
