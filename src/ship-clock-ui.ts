import { html, nothing } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import type { ShipClockEvent, ShipClockReview, ShipClockTarget } from './ship-clock';

export interface ShipClockControls {
	review: ShipClockReview;
	notice: string;
	lastEntry?: { day: number; text: string };
	select: (id: string) => void;
	editOperation: (id: string) => void;
	commit: () => void;
}

const dayLabel = function (day: number) { return `Day ${String(day).padStart(2, '0')}`; };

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

const renderEvent = function ({ day, text, detail, editOperationId }: ShipClockEvent, clock: ShipClockControls) {
	const info = html`${text}${detail ? html`<small>${detail}</small>` : nothing}`;
	return html`<li><span class="ship-clock-date">${dayLabel(day)}</span>
		${editOperationId ? html`<button type="button" data-clock-edit=${editOperationId}
			@click=${function () { clock.editOperation(editOperationId); }}>
			${info}<strong>Edit lineup ↗</strong>
		</button>` : html`<span>${info}</span>`}
	</li>`;
};

export const renderCalendar = function (clock: ShipClockControls, day: number) {
	const review = clock.review;
	const scheduled = review.targets.filter(function (target) { return target.scheduled; });
	const standard = review.targets.filter(function (target) { return !target.scheduled; });
	return html`
		<section class="ship-clock" data-ship-clock-panel aria-label="Advance time">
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
						${review.events.map(function (event) { return renderEvent(event, clock); })}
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
