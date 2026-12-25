import { focusMenuControl, menuControls } from './menu-focus';

interface DialogState {
	root: HTMLElement;
	body: HTMLElement;
	topics: readonly HTMLElement[];
	previous: HTMLButtonElement;
	next: HTMLButtonElement;
	counter: HTMLElement;
	continuous: boolean;
	selected: string;
	page: number;
	pages: Map<string, number>;
	fields: Map<string, HTMLElement>;
}

const topicName = function (topic: HTMLElement) { return topic.dataset['dialogTopic'] ?? ''; };
const isVisible = function (element: HTMLElement) { return !element.hidden && element.getBoundingClientRect().height > 0; };
const childrenOf = function (parent: HTMLElement) {
	return [...parent.children].filter(function (child): child is HTMLElement { return child instanceof HTMLElement; });
};

// A long narrative keeps its original node (and ID) for the game's updates.
// Only its measured presentation is split, so changing report text stays safe.
const splitText = function (source: HTMLElement, height: number): readonly HTMLElement[] {
	const words = (source.textContent ?? '').trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return [source];
	const fragments: HTMLElement[] = [];
	let start = 0;
	let previous = source;
	source.classList.add('dialog-source-split');
	source.inert = true;
	while (start < words.length) {
		const fragment = source.cloneNode(false);
		if (!(fragment instanceof HTMLElement)) break;
		fragment.removeAttribute('id');
		fragment.removeAttribute('data-dialog-text');
		fragment.classList.remove('dialog-source-split');
		fragment.classList.add('dialog-fragment');
		fragment.inert = false;
		previous.after(fragment);
		let low = 1;
		let high = words.length - start;
		let count = 1;
		while (low <= high) {
			const middle = Math.floor((low + high) / 2);
			fragment.textContent = words.slice(start, start + middle).join(' ');
			if (fragment.getBoundingClientRect().height <= height) { count = middle; low = middle + 1; }
			else high = middle - 1;
		}
		fragment.textContent = words.slice(start, start + count).join(' ');
		fragments.push(fragment);
		previous = fragment;
		start += count;
	}
	return fragments;
};

const paginate = function (state: DialogState, keepFocus = false, focusTarget?: HTMLElement) {
	for (const button of state.root.querySelectorAll<HTMLButtonElement>('[data-dialog-tab]')) {
		button.setAttribute('aria-pressed', String(button.dataset['dialogTab'] === state.selected));
	}
	for (const topic of state.topics) {
		topic.hidden = topicName(topic) !== state.selected;
		topic.inert = topic.hidden;
	}
	const topic = state.topics.find(function (candidate) { return topicName(candidate) === state.selected; });
	if (!topic) return;
	// Keep continuous briefs and confirmation consequences in one scrolling body.
	if (state.continuous) return;
	for (const fragment of topic.querySelectorAll('.dialog-fragment')) fragment.remove();
	// Mapping rows share a wrapper for binding updates, but each row is a full
	// page item. A long list must never be clipped inside a second viewport.
	const sources = childrenOf(topic).flatMap(function (item) {
		return item.hasAttribute('data-dialog-items') ? childrenOf(item) : [item];
	});
	for (const source of sources) {
		source.classList.remove('dialog-item-offpage', 'dialog-source-split');
		source.inert = false;
	}
	const height = topic.clientHeight;
	if (height <= 0) return;
	const items = sources.filter(isVisible).flatMap(function (source) {
		return source.hasAttribute('data-dialog-text') && source.getBoundingClientRect().height > height
			? splitText(source, height)
			: [source];
	});
	const gap = Number.parseFloat(getComputedStyle(topic).rowGap) || 0;
	const pages: HTMLElement[][] = [];
	let page: HTMLElement[] = [];
	let used = 0;
	for (const item of items) {
		const itemHeight = item.getBoundingClientRect().height;
		if (page.length > 0 && used + gap + itemHeight > height + .5) { pages.push(page); page = []; used = 0; }
		used += (page.length > 0 ? gap : 0) + itemHeight;
		page.push(item);
	}
	if (page.length > 0) pages.push(page);
	// An open choice list holds DOM focus outside this dialog. Keep its field
	// on the measured page if the viewport or input mode changes underneath.
	const focused = focusTarget ?? topic.querySelector('[aria-expanded="true"]') ?? document.activeElement;
	const focusedPage = keepFocus && focused instanceof HTMLElement ? pages.findIndex(function (candidate) { return candidate.some(function (item) { return item.contains(focused); }); }) : -1;
	state.page = Math.max(0, Math.min(focusedPage >= 0 ? focusedPage : state.page, pages.length - 1));
	for (const [index, candidate] of pages.entries()) {
		for (const item of candidate) {
			item.classList.toggle('dialog-item-offpage', index !== state.page);
			item.inert = index !== state.page;
		}
	}
	state.counter.textContent = `${state.page + 1} / ${Math.max(1, pages.length)}`;
	const pagerFocus = [state.previous, state.next].find(function (button) { return button === document.activeElement; });
	state.previous.disabled = state.page === 0;
	state.next.disabled = state.page >= pages.length - 1;
	state.previous.parentElement?.classList.toggle('dialog-single-page', pages.length <= 1);
	if (keepFocus && pagerFocus?.disabled) {
		const target = [state.previous, state.next].find(function (button) { return !button.disabled; })
			?? menuControls(topic)[0] ?? state.root.querySelector<HTMLButtonElement>('[data-dialog-tab][aria-pressed="true"], .dialog-actions button:enabled');
		target?.focus({ preventScroll: true });
	}
};

export const stepDialogNavigation = function (root: HTMLElement, section: 'topic' | 'page', delta: number): boolean {
	if (delta === 0) return false;
	if (section === 'page') {
		const button = root.querySelector<HTMLButtonElement>(delta < 0 ? '[data-dialog-previous]' : '[data-dialog-next]');
		if (!button || button.disabled) return false;
		button.click();
		return true;
	}
	const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-dialog-tab]')];
	const index = tabs.findIndex(function (tab) { return tab.getAttribute('aria-pressed') === 'true'; });
	if (index < 0 || tabs.length < 2) return false;
	const target = tabs[(index + Math.sign(delta) + tabs.length) % tabs.length];
	if (!target) return false;
	target.focus({ preventScroll: true });
	target.click();
	return true;
};

const pageButton = function (next: boolean) {
	const button = document.createElement('button');
	button.type = 'button';
	button.toggleAttribute(next ? 'data-dialog-next' : 'data-dialog-previous', true);
	const glyph = document.createElement('span');
	glyph.dataset['menuGlyph'] = next ? 'nextPage' : 'previousPage';
	button.append(glyph, next ? 'NEXT' : 'PREVIOUS');
	return button;
};

export const mountDialogLayout = function (container: HTMLElement, signal: AbortSignal): (focusTarget?: HTMLElement) => void {
	const states: DialogState[] = [];
	const pagers: HTMLElement[] = [];
	let frame = 0;
	let current: HTMLElement | undefined;
	const update = function (focusTarget?: HTMLElement) {
		const controls = container.querySelector<HTMLElement>('.menu-controls');
		const bottom = controls && isVisible(controls) ? container.getBoundingClientRect().bottom - controls.getBoundingClientRect().top + 10 : 18;
		container.style.setProperty('--dialog-bottom-gap', `${bottom}px`);
		const state = states.find(function (candidate) { return !candidate.root.hidden; });
		if (!state) { current = undefined; return; }
		if (current !== state.root) {
			state.pages.clear(); state.fields.clear();
			state.selected = topicName(state.topics[0] ?? state.root); state.page = 0; state.body.scrollTop = 0; current = state.root;
		}
		const targetTopic = focusTarget?.closest<HTMLElement>('[data-dialog-topic]');
		if (targetTopic && state.root.contains(targetTopic)) state.selected = topicName(targetTopic);
		paginate(state, true, focusTarget);
	};
	const schedule = function () {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(function () { update(); });
	};
	for (const root of container.querySelectorAll<HTMLElement>('.modal')) {
		const body = root.querySelector<HTMLElement>('.dialog-body');
		const actions = root.querySelector<HTMLElement>('.dialog-actions');
		if (!body || !actions) continue;
		const topics = [...body.querySelectorAll<HTMLElement>('[data-dialog-topic]')];
		const pager = document.createElement('nav'); pager.className = 'dialog-pager'; pager.setAttribute('aria-label', 'Content pages');
		pagers.push(pager);
		const previous = pageButton(false);
		const next = pageButton(true);
		const counter = document.createElement('span'); counter.setAttribute('role', 'status');
		const continuous = root.id === 'confirm' || root.hasAttribute('data-dialog-scroll');
		pager.hidden = continuous;
		previous.disabled = continuous;
		next.disabled = continuous;
		pager.append(previous, counter, next); actions.before(pager);
		const state: DialogState = { root, body, topics, previous, next, counter, continuous, selected: topicName(topics[0] ?? root), page: 0, pages: new Map(), fields: new Map() };
		states.push(state);
		const pageKey = function () { return `${state.selected}:${state.page}`; };
		body.addEventListener('focusin', function (event) {
			if (event.target instanceof HTMLElement) state.fields.set(pageKey(), event.target);
		}, { signal });
		const restoreField = function (backwards: boolean) {
			const controls = menuControls(body);
			const remembered = state.fields.get(pageKey());
			const target = remembered && controls.includes(remembered) ? remembered : backwards ? controls.at(-1) : controls[0];
			if (target) focusMenuControl(target);
		};
		const turnPage = function (step: number, button: HTMLButtonElement, event: MouseEvent) {
			state.page += step;
			paginate(state);
			const available = button.disabled ? (step < 0 ? next : previous) : button;
			available.focus({ preventScroll: true });
			if (event.detail === 0) restoreField(step < 0);
		};
		previous.addEventListener('click', function (event) { turnPage(-1, previous, event); }, { signal });
		next.addEventListener('click', function (event) { turnPage(1, next, event); }, { signal });
		for (const tab of root.querySelectorAll<HTMLButtonElement>('[data-dialog-tab]')) {
			tab.addEventListener('click', function (event) {
				state.pages.set(state.selected, state.page);
				state.selected = tab.dataset['dialogTab'] ?? '';
				state.page = state.pages.get(state.selected) ?? 0;
				paginate(state);
				if (event.detail === 0) restoreField(false);
			}, { signal });
		}
	}
	const resize = new ResizeObserver(schedule);
	resize.observe(container);
	const controls = container.querySelector('.menu-controls');
	if (controls) resize.observe(controls);
	for (const state of states) resize.observe(state.body);
	const appearance = new MutationObserver(schedule);
	appearance.observe(container, { attributes: true, attributeFilter: ['class'] });
	for (const list of container.querySelectorAll('[data-dialog-items]')) appearance.observe(list, { childList: true });
	signal.addEventListener('abort', function () {
		cancelAnimationFrame(frame); resize.disconnect(); appearance.disconnect();
		for (const pager of pagers) pager.remove();
		for (const fragment of container.querySelectorAll('.dialog-fragment')) fragment.remove();
		for (const source of container.querySelectorAll<HTMLElement>('.dialog-source-split, .dialog-item-offpage')) {
			source.classList.remove('dialog-source-split', 'dialog-item-offpage'); source.inert = false;
		}
	}, { once: true });
	return function (focusTarget) { update(focusTarget); schedule(); };
};
