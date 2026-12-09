import { render } from 'lit-html';
import { renderGlyph, type PromptAction, type PromptDevice } from './input-prompts';
import type { SteamPadInfo } from './steam-input';

const actions: readonly PromptAction[] = ['previousDepartment', 'nextDepartment', 'previousPage', 'nextPage', 'confirm', 'back', 'help', 'discard', 'move', 'menu'];
export const refreshNavigationGlyphs = function (root: HTMLElement, device: PromptDevice, steam?: SteamPadInfo) {
	for (const target of root.querySelectorAll<HTMLElement>('[data-menu-glyph]')) {
		const action = actions.find(function (candidate) { return candidate === target.dataset['menuGlyph']; });
		if (!action || (target.dataset['glyphDevice'] === device && target.dataset['steamGlyphs'] === steam?.glyphKey)) continue;
		render(renderGlyph(device, action, true, steam?.glyphs), target); target.dataset['glyphDevice'] = device;
		if (steam) target.dataset['steamGlyphs'] = steam.glyphKey;
		else delete target.dataset['steamGlyphs'];
	}
};
