import type { Point } from './simulation';

// Keep bearings and aim positions continuous. Only the final canvas marks
// snap to the HUD grid, after projection and any label placement.
export const symbolInk = '#0e1824';

export const fieldTag = function (ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, halfWidth: number, size: number, color: string) {
	const center = Math.round(x), half = Math.ceil(halfWidth), y = Math.round(baseline);
	const left = center - half - 5, top = y - size;
	ctx.fillStyle = '#0e1824ec';
	ctx.fillRect(left, top, half * 2 + 10, size + 3);
	ctx.fillRect(left + 2, top + size + 3, half * 2 + 6, 2);
	ctx.fillStyle = color;
	ctx.fillRect(left, top + 2, 2, size - 1);
	ctx.textAlign = 'center';
	ctx.fillText(text, center, y);
	return { left, right: center + half + 5, top, bottom: y + 5 };
};

export const fieldBar = function (ctx: CanvasRenderingContext2D, anchor: Point, width: number, progress: number, color: string, height = 3) {
	const left = Math.round(anchor.x - width / 2), top = Math.round(anchor.y);
	const filled = Math.ceil(width * Math.max(0, Math.min(1, progress)));
	ctx.fillStyle = symbolInk;
	ctx.fillRect(left - 1, top - 1, width + 2, height + 2);
	ctx.fillStyle = color;
	ctx.fillRect(left, top, filled, height);
	if (height < 3) return;
	ctx.fillStyle = '#fff4d54d';
	ctx.fillRect(left, top, filled, 1);
	ctx.fillStyle = '#0e1824aa';
	for (let tick = 1; tick < 4; tick++) ctx.fillRect(left + Math.round(tick * width / 4), top, 1, height);
};

export const fieldBracket = function (ctx: CanvasRenderingContext2D, anchor: Point, width: number, height: number, color: string, weight: number) {
	const x = Math.round(anchor.x), y = Math.round(anchor.y);
	const halfX = Math.round(width / 2), halfY = Math.round(height / 2);
	const length = Math.min(weight * 5, Math.round(Math.min(halfX, halfY) * .55));
	for (const border of [1, 0]) {
		ctx.fillStyle = border ? symbolInk : color;
		for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
			const x0 = x + dx * (halfX + border), y0 = y + dy * (halfY + border);
			ctx.fillRect(x0, y0, -dx * (length + 2 * border), -dy * (weight + 2 * border));
			ctx.fillRect(x0, y0, -dx * (weight + 2 * border), -dy * (length + 2 * border));
		}
	}
};

// A partial diamond closes from all four tips. Leave a visible gap until
// the guidance system confirms the lock, including at minimum zoom.
export const fieldDiamond = function (ctx: CanvasRenderingContext2D, anchor: Point, radius: number, color: string, weight: number, closure = 1) {
	const x = Math.round(anchor.x), y = Math.round(anchor.y), r = Math.round(radius);
	const extent = closure >= 1 ? r : Math.max(1, Math.min(Math.floor(r * closure / 2), Math.floor(r / 2) - weight - 1));
	for (const border of [1, 0]) {
		ctx.fillStyle = border ? symbolInk : color;
		const half = weight + border - 1;
		for (let row = -r; row <= r; row++) {
			const dx = r - Math.abs(row);
			if (Math.min(dx, Math.abs(row)) > extent) continue;
			ctx.fillRect(x - dx - half, y + row, half * 2 + 1, 1);
			if (dx !== 0) ctx.fillRect(x + dx - half, y + row, half * 2 + 1, 1);
		}
	}
};

// Square-ended scanlines give small blips, charge flares and navigation
// markers the same stepped silhouette without filtering text or the map.
export const fieldDisc = function (ctx: CanvasRenderingContext2D, anchor: Point, radius: number, color: string, hollow = false) {
	const x = Math.round(anchor.x), y = Math.round(anchor.y), r = Math.max(1, Math.round(radius));
	ctx.fillStyle = color;
	for (let row = -r; row <= r; row++) {
		const half = Math.floor(Math.sqrt((r + .25) ** 2 - row * row));
		const inner = hollow && Math.abs(row) < r ? Math.floor(Math.sqrt((r - .75) ** 2 - row * row)) : -1;
		if (inner < 0) ctx.fillRect(x - half, y + row, 2 * half + 1, 1);
		else {
			ctx.fillRect(x - half, y + row, half - inner, 1);
			ctx.fillRect(x + inner + 1, y + row, half - inner, 1);
		}
	}
};
