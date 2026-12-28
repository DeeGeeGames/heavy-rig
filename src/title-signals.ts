type Point = readonly [x: number, y: number];
type Tracer = { readonly at: number; readonly from: Point; readonly to: Point; readonly cool?: boolean };
type Impact = { readonly at: number; readonly x: number; readonly y: number };
type Stop = readonly [radius: number, color: string];

// The approved loop uses 416 × 234 plate coordinates but paints at full resolution.
const loopMs = 16_000;
const tracerMs = 400;
const impactMs = 1_200;
const exchanges: readonly { readonly tracers: readonly Tracer[]; readonly impact: Impact }[] = [
	{
		tracers: [
			{ at: 960, from: [275, 165], to: [309, 160] },
			{ at: 1_200, from: [278, 165], to: [313, 158] },
			{ at: 1_520, from: [318, 163], to: [294, 157], cool: true },
		],
		impact: { at: 1_600, x: 311, y: 165 },
	},
	{
		tracers: [
			{ at: 6_160, from: [356, 163], to: [332, 157], cool: true },
			{ at: 6_560, from: [317, 165], to: [345, 161] },
			{ at: 6_800, from: [320, 165], to: [345, 159] },
		],
		impact: { at: 7_120, x: 343, y: 165 },
	},
	{
		tracers: [
			{ at: 11_840, from: [245, 165], to: [279, 157] },
			{ at: 12_160, from: [249, 165], to: [278, 159] },
		],
		impact: { at: 12_560, x: 279, y: 164 },
	},
];
const beats = exchanges.map(function (exchange) {
	return { ...exchange, start: Math.min(...exchange.tracers.map(function ({ at }) { return at; })), end: exchange.impact.at + impactMs };
});

const fire: readonly Stop[] = [[0, '#fff4c3'], [.27, '#ffd081'], [.64, '#f57943'], [1, '#c9593900']];
const fogFire: readonly Stop[] = [[0, '#ffab55a8'], [.4, '#e96f3d7f'], [1, '#c55a3600']];
const groundLight: readonly Stop[] = [[0, '#ffc770ae'], [.4, '#f3885073'], [1, '#df744200']];
const smoke: readonly Stop[] = [[0, '#5d3d4cbe'], [.4, '#744e58a3'], [.72, '#9b666c5c'], [1, '#a8737400']];
const hot: readonly Stop[] = [[0, '#fff4cd'], [.35, '#ffd18bd6'], [1, '#e9934900']];
const cool: readonly Stop[] = [[0, '#e9faf1'], [.35, '#a6d4c5a8'], [1, '#89baba00']];
const clamp = function (value: number) { return Math.max(0, Math.min(1, value)); };
const lerp = function (from: number, to: number, t: number) { return from + (to - from) * t; };
const swell = function (value: number) {
	const t = clamp(value);
	return t * t * (3 - 2 * t);
};

const softDot = function (ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, stops: readonly Stop[]) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(rx, ry);
	const ink = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
	for (const [position, color] of stops) ink.addColorStop(position, color);
	ctx.fillStyle = ink;
	ctx.fillRect(-1, -1, 2, 2);
	ctx.restore();
};

const drawTracer = function (ctx: CanvasRenderingContext2D, tracer: Tracer, age: number) {
	if (age < 0 || age >= tracerMs) return;
	const [sx, sy] = tracer.from;
	const [ex, ey] = tracer.to;
	const front = clamp((age + 21) / tracerMs);
	const rear = clamp(front - .26);
	const x0 = lerp(sx, ex, rear), y0 = lerp(sy, ey, rear);
	const x1 = lerp(sx, ex, front), y1 = lerp(sy, ey, front);
	const trail = ctx.createLinearGradient(x0, y0, x1, y1);
	trail.addColorStop(0, tracer.cool ? '#9bcac800' : '#f7af6200');
	trail.addColorStop(.46, tracer.cool ? '#9bcac8b0' : '#ffc077b0');
	trail.addColorStop(1, tracer.cool ? '#e1f4e8' : '#fff2b4');
	ctx.save();
	ctx.globalAlpha = .96 * (1 - .65 * swell((age - 338) / 62));
	ctx.lineCap = 'round';
	ctx.lineWidth = .64;
	ctx.strokeStyle = trail;
	ctx.shadowColor = tracer.cool ? '#7fd0c990' : '#ff9d5998';
	ctx.shadowBlur = 2.1;
	ctx.beginPath();
	ctx.moveTo(x0, y0);
	ctx.lineTo(x1, y1);
	ctx.stroke();
	ctx.shadowBlur = 0;
	softDot(ctx, x1, y1, 1.15, 1.02, tracer.cool ? cool : hot);
	if (age < 77) {
		ctx.globalAlpha = 1 - age / 77;
		softDot(ctx, sx - .45, sy - .48, 1.65, 1.25, tracer.cool ? cool : hot);
	}
	ctx.restore();
};

const drawImpact = function (ctx: CanvasRenderingContext2D, { x, y }: Impact, age: number) {
	if (age < 0 || age >= impactMs) return;
	ctx.save();
	if (age >= 305) {
		const t = clamp((age - 305) / 895);
		const rise = 5.9 * t, drift = 4.7 * t;
		ctx.globalAlpha = .83 * swell(t * 5) * (1 - swell(t));
		softDot(ctx, x + drift + .3, y - 3 - rise, 3.4 + .9 * t, 4.6 - .7 * t, smoke);
		softDot(ctx, x + drift - 1.65, y - 2.45 - rise, 2.45 + .8 * t, 2.8 + .5 * t, smoke);
		softDot(ctx, x + drift + 2.2, y - 3.9 - rise, 2.29 + t, 2.8, smoke);
	}
	if (age < 476) {
		const spread = swell(age / 155);
		const power = (.3 + .7 * swell(age / 80)) * (1 - swell((age - 180) / 296));
		ctx.globalAlpha = power * .62;
		softDot(ctx, x, y - 1.65 - 1.2 * spread, 3.7 + 3.1 * spread, 3.15 + 2.4 * spread, fogFire);
		ctx.globalAlpha = power;
		softDot(ctx, x - .2, y - 1.35 - 1.2 * spread, 2.2 + 2.15 * spread, 2.4 + 1.3 * spread, fire);
		ctx.globalAlpha = power * .7 * spread;
		softDot(ctx, x - 2.22, y - 1.85 - .9 * spread, 2.2, 2.75, fogFire);
		softDot(ctx, x + 2.65, y - 1.9 + .2 * spread, 2.55, 2.7, fogFire);
	}
	if (age >= 75 && age < 395) {
		const t = (age - 75) / 320;
		ctx.globalAlpha = .72 * (1 - t);
		softDot(ctx, x, y + 1.85, 5.55, .88, groundLight);
		softDot(ctx, x + 4 + 3 * t, y - 4.15 - 4 * t, .92, .84, hot);
	}
	ctx.restore();
};

export const mountTitleSignals = function (screen: HTMLElement, signal: AbortSignal) {
	const canvas = screen.querySelector<HTMLCanvasElement>('.title-signals');
	if (!canvas) return;
	let context: CanvasRenderingContext2D | null;
	let startedAt: number | undefined;
	let frame = 0, timer = 0;
	let painted = false;
	const clear = function () {
		if (!painted || !context) return;
		context.save();
		context.resetTransform();
		context.clearRect(0, 0, canvas.width, canvas.height);
		context.restore();
		painted = false;
	};
	const stop = function () {
		window.cancelAnimationFrame(frame);
		window.clearTimeout(timer);
		startedAt = undefined;
		clear();
	};
	const draw = function () {
		if (startedAt === undefined || !context) return;
		const elapsed = (performance.now() - startedAt) % loopMs;
		clear();
		const next = beats.find(function ({ end }) { return end > elapsed; });
		const wake = next?.start ?? loopMs + (beats[0]?.start ?? 0);
		if (!next || elapsed < wake) {
			timer = window.setTimeout(draw, Math.ceil(wake - elapsed));
			return;
		}
		for (const tracer of next.tracers) drawTracer(context, tracer, elapsed - tracer.at);
		drawImpact(context, next.impact, elapsed - next.impact.at);
		painted = true;
		frame = window.requestAnimationFrame(draw);
	};
	const sync = function () {
		if (screen.hidden || screen.inert || document.hidden) { stop(); return; }
		if (startedAt !== undefined) return;
		context ??= canvas.getContext('2d');
		if (!context) return;
		// Match the painting's pixel coordinates and the canvas position in title.css.
		const scaleY = 941 / 234;
		context.setTransform(1672 / 416, 0, 0, scaleY, -930, -560 - 4 * scaleY);
		startedAt = performance.now();
		draw();
	};
	const observer = new MutationObserver(sync);
	observer.observe(screen, { attributes: true, attributeFilter: ['hidden', 'inert'] });
	document.addEventListener('visibilitychange', sync, { signal });
	signal.addEventListener('abort', function () { observer.disconnect(); stop(); }, { once: true });
	sync();
};
