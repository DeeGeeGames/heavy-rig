import { randomSource } from './universe';

// The jump-field-lock recording follows the bridge cut and streak timing.
export const JUMP_BRIDGE_CUT = 70 / 30;
export const JUMP_STREAK_SECONDS = 2;
export const JUMP_ORBIT_START = JUMP_BRIDGE_CUT + JUMP_STREAK_SECONDS;
const JUMP_ARRIVAL_SECONDS = 80 / 30;
export const JUMP_DURATION = JUMP_ORBIT_START + JUMP_ARRIVAL_SECONDS;
export const JUMP_WINDOW_CENTER = { x: 193, y: 49 } as const;

const brakeAt = JUMP_STREAK_SECONDS - .38;
const unit = function (value: number) { return Math.max(0, Math.min(1, value)); };
const ease = function (from: number, to: number, time: number) {
	const u = unit((time - from) / (to - from));
	return u * u * (3 - 2 * u);
};
const integratedEase = function (from: number, to: number, time: number) {
	// Advance the stars with the integral of the speed envelope so braking
	// shortens their trails without reversing their outward motion.
	const u = unit((time - from) / (to - from));
	return (to - from) * (u ** 3 - .5 * u ** 4) + Math.max(0, time - to);
};

export const bridgeJumpFrame = function (seconds: number) {
	const inside = seconds - JUMP_BRIDGE_CUT, orbit = seconds - JUMP_ORBIT_START;
	return {
		streak: ease(0, .18, inside) * (1 - ease(brakeAt, JUMP_STREAK_SECONDS, inside)),
		distance: .68 * (integratedEase(0, .18, inside) - integratedEase(brakeAt, JUMP_STREAK_SECONDS, inside)),
		push: ease(0, .86, inside),
		orbitSky: ease(.05, 1.28, orbit),
		growth: ease(0, 1.52, orbit) ** .74,
		pullback: ease(.80, 1.73, orbit),
		planetSettle: ease(.92, 1.74, orbit),
		stations: ease(1.77, 2.17, orbit),
	};
};
export type BridgeJumpFrame = ReturnType<typeof bridgeJumpFrame>;

const next = randomSource(0x57a1f);
const stars = Array.from({ length: 116 }, function () {
	const angle = next() * Math.PI * 2;
	return { x: Math.cos(angle), y: Math.sin(angle), depth: next(), trail: next(), shade: next() };
});

const trail = function (ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, color: string, width = 1) {
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x - dx, y - dy);
	ctx.stroke();
};

export const paintJumpStars = function (ctx: CanvasRenderingContext2D, frame: BridgeJumpFrame) {
	const { x: centerX, y: centerY } = JUMP_WINDOW_CENTER;
	ctx.fillStyle = '#101827';
	ctx.fillRect(0, 0, 384, 92);
	if (frame.streak > 0) {
		const glow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 134);
		glow.addColorStop(0, `rgb(64 127 220 / ${.32 * frame.streak})`);
		glow.addColorStop(.19, `rgb(50 94 168 / ${.17 * frame.streak})`);
		glow.addColorStop(1, 'rgb(30 56 112 / 0)');
		ctx.fillStyle = glow;
		ctx.fillRect(0, 0, 384, 92);
	}
	ctx.save();
	ctx.lineCap = 'butt';
	for (const star of stars) {
		const progress = (star.depth + frame.distance * (.61 + .73 * star.shade)) % 1;
		const depth = progress ** 1.17;
		const dx = star.x * (4 + depth * 212), dy = star.y * (3 + depth * 69);
		const x = centerX + dx, y = centerY + dy;
		const alpha = (.27 + .56 * star.shade) * ease(0, .10, progress);
		const length = frame.streak * (.24 + .39 * star.trail);
		if (length >= .035) {
			trail(ctx, x, y, dx * length, dy * length, `rgb(91 164 247 / ${.62 * alpha})`, star.shade > .93 ? 1.8 : .85);
			trail(ctx, x, y, dx * length * .4, dy * length * .4, `rgb(211 235 255 / ${alpha})`, .6);
		} else {
			ctx.fillStyle = `rgb(179 204 230 / ${alpha})`;
			const size = star.shade > .7 ? 1 : .5;
			ctx.fillRect(Math.round(2 * x) / 2, Math.round(2 * y) / 2, size, size);
		}
	}
	ctx.restore();
};
