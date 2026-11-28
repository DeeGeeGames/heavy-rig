export const gameScheme = 'heavy-rig';
export const gameUrl = `${gameScheme}://game/index.html`;

// Keep the packaged origin scoped to its own game bundle, including on Windows.
export const gameAssetPath = function (value: string): string | undefined {
	try {
		const url = new URL(value);
		if (url.protocol !== gameScheme + ':' || url.host !== 'game' || url.username || url.password) return undefined;
		const segments = decodeURIComponent(url.pathname).slice(1).split('/');
		if (segments.length === 1 && segments[0] === '') return 'index.html';
		if (segments.some(function (segment) {
			return !segment || segment === '.' || segment === '..' || /[\\:\0]/.test(segment);
		})) return undefined;
		return segments.join('/');
	} catch {
		return undefined;
	}
};
