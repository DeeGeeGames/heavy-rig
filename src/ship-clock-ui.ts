import { html, nothing } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import type { ShipClockReview, ShipClockTarget } from './ship-clock';

export interface ShipClockControls {
	open: boolean;
	review: ShipClockReview | undefined;
	notice: string;
	lastEntry?: { day: number; text: string };
	toggle: () => void;
	select: (id: string) => void;
	commit: () => void;
}

const dayLabel = function (day: number) { return `Day ${String(day).padStart(2, '0')}`; };

export const renderShipClockButton = function (day: number, clock: ShipClockControls, locked = false) {
	return html`
		<button type="button" class="ship-clock-toggle" data-ship-clock-toggle
			aria-expanded=${String(clock.open && !locked)} ?disabled=${locked} @click=${clock.toggle}>
			<span class="ship-clock-dial" aria-hidden="true"></span>
			<span class="ship-clock-toggle-copy"><span>Ship clock</span><strong>${dayLabel(day)}</strong></span>
			<span class="ship-clock-caret" aria-hidden="true"></span>
		</button>`;
};

const renderTargets = function (targets: readonly ShipClockTarget[], review: ShipClockReview, clock: ShipClockControls) {
	return repeat(targets, function (target) { return target.id; }, function (target) {
		const date = review.live && !target.scheduled ? 'On return' : `${target.by ? 'By ' : ''}${dayLabel(target.day)}`;
		return html`
			<button type="button" class="ship-clock-target" data-clock-target=${target.id}
				aria-pressed=${String(target.id === review.selected.id)} @click=${function () { clock.select(target.id); }}>
				<span class="ship-clock-radio" aria-hidden="true"></span>
				<span><strong>${target.label}</strong>${target.detail ? html`<small>${target.detail}</small>` : nothing}</span>
				<span class="ship-clock-date">${date}</span>
			</button>`;
	});
};

export const renderShipClockPanel = function (clock: ShipClockControls, day: number) {
	const review = clock.review;
	if (!clock.open || !review) return nothing;
	const scheduled = review.targets.filter(function (target) { return target.scheduled; });
	const standard = review.targets.filter(function (target) { return !target.scheduled; });
	return html`
		<section class="ship-clock" data-ship-clock-panel aria-label="Ship clock">
			<h2>Advance time</h2>
			${clock.notice ? html`<p class="ship-clock-message" role="status">${clock.notice}</p>` : nothing}
			<div class="ship-clock-layout">
				<div class="ship-clock-stops" role="group" aria-label="Stop at">
					<h3>Stop at</h3>
					${renderTargets(standard, review, clock)}
					${scheduled.length ? html`<h4>Scheduled stops</h4>${renderTargets(scheduled, review, clock)}` : nothing}
				</div>
				<div class="ship-clock-preview">
					<h3>Order preview</h3>
					<div class="ship-clock-range">
						<span>${dayLabel(day)}</span><span class="ship-clock-arrow" aria-hidden="true"></span>
						<span>${dayLabel(review.selected.day)}</span>
					</div>
					${review.summary !== review.issue ? html`<p class="ship-clock-summary">${review.summary}</p>` : nothing}
					${review.events.length ? html`<ol class="ship-clock-events">
						${review.events.map(function (event) { return html`
							<li><span class="ship-clock-date">${dayLabel(event.day)}</span><span>${event.text}
								${event.detail ? html`<small>${event.detail}</small>` : nothing}</span></li>`; })}
					</ol>` : nothing}
					<div class="ship-clock-order">
						${review.issue ? html`<p class="ship-clock-message">${review.issue}</p>` : nothing}
						<button type="button" class="ship-clock-commit" data-clock-commit
							?disabled=${Boolean(review.issue)} @click=${function (event: MouseEvent) {
								if (event.detail <= 1) clock.commit();
							}}>
							${review.command}${review.issue ? nothing : html`<span aria-hidden="true">→</span>`}
						</button>
					</div>
				</div>
			</div>
			${clock.lastEntry ? html`<div class="ship-clock-log">
				<h3>Ship log</h3><span class="ship-clock-date">${dayLabel(clock.lastEntry.day)}</span><span>${clock.lastEntry.text}</span>
			</div>` : nothing}
		</section>`;
};
