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
	const { x, y } = anchor;
	const extent = closure >= 1 ? radius / 2 : Math.max(1, Math.min(radius * closure / 2, radius / 2 - weight - 1));
	ctx.save();
	ctx.beginPath();
	for (const side of [-1, 1]) {
		const inset = side * (radius - extent);
		ctx.moveTo(x - extent, y + inset);
		ctx.lineTo(x, y + side * radius);
		ctx.lineTo(x + extent, y + inset);
		ctx.moveTo(x + inset, y - extent);
		ctx.lineTo(x + side * radius, y);
		ctx.lineTo(x + inset, y + extent);
	}
	ctx.strokeStyle = symbolInk;
	ctx.lineWidth = weight + 2;
	ctx.stroke();
	ctx.strokeStyle = color;
	ctx.lineWidth = weight;
	ctx.stroke();
	ctx.restore();
};

export const fieldDisc = function (ctx: CanvasRenderingContext2D, anchor: Point, radius: number, color: string, hollow = false) {
	ctx.beginPath();
	ctx.arc(anchor.x, anchor.y, Math.max(1, radius), 0, Math.PI * 2);
	if (hollow) {
		ctx.save();
		ctx.strokeStyle = color;
		ctx.lineWidth = 1;
		ctx.stroke();
		ctx.restore();
	} else {
		ctx.fillStyle = color;
		ctx.fill();
	}
};
