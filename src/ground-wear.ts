import type { Point } from './simulation';

// Leave the road path intact so the caller can lay the navigation paint over the wear.
export const paintTrackWear = function (ctx: CanvasRenderingContext2D, from: Point, to: Point, halfGauge: number, random: () => number) {
	const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
	if (length < 36) return;
	ctx.save(); ctx.translate(from.x, from.y); ctx.rotate(Math.atan2(dy, dx));
	const scuffs = new Path2D(), grazes = new Path2D();
	for (let start = 10 + random() * 28; start < length - 26;) {
		const span = Math.min(length - start - 8, 30 + random() * 100);
		for (const side of [-1, 1]) {
			const u = start + random() * span * .24, v = start + span - random() * span * .18;
			const offset = side * halfGauge + (random() - .5) * 7, width = 3 + random() * 4;
			const middle = u + (v - u) * .45;
			scuffs.moveTo(u, offset); scuffs.lineTo(u + 7, offset - width * .4);
			scuffs.lineTo(middle, offset - width * .62); scuffs.lineTo(v, offset + width * .26);
			scuffs.lineTo(middle + 8, offset + width * .51); scuffs.closePath();
			grazes.moveTo(u + 5, offset + side * width);
			grazes.lineTo(middle, offset + side * (width + 2));
			grazes.lineTo(middle - 5, offset + side * width); grazes.closePath();
		}
		start += span + 18 + random() * 43;
	}
	ctx.fillStyle = '#182126'; ctx.globalAlpha = .46; ctx.fill(scuffs);
	ctx.fillStyle = '#989488'; ctx.globalAlpha = .21; ctx.fill(grazes);
	ctx.restore();
};
