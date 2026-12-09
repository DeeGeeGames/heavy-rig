import { BRIDGE_HEIGHT, BRIDGE_SCALE, BRIDGE_WIDTH } from './bridge-viewport';
import type { ShipDepartment } from './company-ui';

type AnimatedStation = 'calendar' | 'starmap' | 'mechbay';
type CueSource = 'focus' | 'pointer';
const frameCount = 12;
const frameMilliseconds = 55;

export const hasBridgeStationCue = function (station: ShipDepartment): station is AnimatedStation {
	return station === 'calendar' || station === 'starmap' || station === 'mechbay';
};

// All positions are in Wayfarer plate coordinates, including the tilt of
// the calendar screen and the breaks in the starmap table's light rail.
const calendarColumns = 6;
const calendarRows = 3;
const calendarTile = function (ctx: CanvasRenderingContext2D, column: number, row: number, height: number, color: string) {
	const x = 88 + column * 5, y = 95 - column * .43 + row * 4;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x + 4, y - .35);
	ctx.lineTo(x + 4, y + height - .35);
	ctx.lineTo(x, y + height);
	ctx.fill();
};

const drawCalendar = function (ctx: CanvasRenderingContext2D, frame: number, day: number) {
	if (frame < calendarColumns) {
		if (frame > 0) calendarTile(ctx, frame - 1, 0, 11, '#ffb83740');
		calendarTile(ctx, frame, 0, 11, '#ffca5fba');
		return;
	}
	const cell = (day - 1) % (calendarColumns * calendarRows);
	const column = cell % calendarColumns, row = Math.floor(cell / calendarColumns);
	calendarTile(ctx, column, row, 3, '#ffc55ac0');
	calendarTile(ctx, column, row, .6, '#fff0b6');
};

const orbit = [
	{ x: 179, y: 103, railX: 166, railY: 117 },
	{ x: 182, y: 105, railX: 171, railY: 118 },
	{ x: 186, y: 106, railX: 182, railY: 119 },
	{ x: 191, y: 105, railX: 188, railY: 119 },
	{ x: 196, y: 103, railX: 194, railY: 119 },
	{ x: 201, y: 100, railX: 199, railY: 119 },
	{ x: 204, y: 97, railX: 210, railY: 118 },
	{ x: 203, y: 95, railX: 215, railY: 117 },
];

const dot = function (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
	ctx.beginPath();
	ctx.arc(x, y, radius, 0, Math.PI * 2);
	ctx.fill();
};

const lightBar = function (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, Math.min(w, h) / 2);
	ctx.fill();
};

const drawStarmap = function (ctx: CanvasRenderingContext2D, frame: number) {
	const step = Math.min(frame, orbit.length - 1);
	const blip = orbit[step];
	if (!blip) return;
	const trail = orbit[step - 1];
	ctx.fillStyle = '#44dff3a8';
	if (trail) dot(ctx, trail.x, trail.y, .8);
	lightBar(ctx, blip.railX - 1, blip.railY - 1, 6, 3);
	ctx.fillStyle = '#b9fbff';
	dot(ctx, blip.x, blip.y, 1.25);
	lightBar(ctx, blip.railX, blip.railY, 4, 1);
	if (frame >= orbit.length) {
		const radius = frame - orbit.length + 2;
		ctx.strokeStyle = '#b9fbffb0';
		ctx.lineWidth = .5;
		ctx.beginPath();
		ctx.ellipse(blip.x, blip.y, radius, radius * .74, 0, 0, Math.PI * 2);
		ctx.stroke();
	}
};

const bayLamps = [
	{ x: 60, y: 178, w: 8, h: 2 },
	{ x: 56, y: 188, w: 7, h: 2 },
	{ x: 74, y: 195, w: 4, h: 4 },
];

const drawRigBay = function (ctx: CanvasRenderingContext2D, frame: number) {
	const lamp = bayLamps[Math.min(bayLamps.length - 1, Math.floor(frame / 2))];
	if (lamp) {
		ctx.fillStyle = '#ffb244af';
		lightBar(ctx, lamp.x - 1, lamp.y - 1, lamp.w + 2, lamp.h + 2);
		ctx.fillStyle = '#fff0b6';
		lightBar(ctx, lamp.x, lamp.y, lamp.w, lamp.h);
	}
	if (frame < 4) return;
	const start = 50 + (frame - 4) * 4;
	const end = Math.min(83, start + 11);
	const yAt = function (x: number) { return 219 - (x - 50) / 5; };
	const light = ctx.createLinearGradient(start, yAt(start), end, yAt(end));
	light.addColorStop(0, '#ffb24900');
	light.addColorStop(.55, '#ffb249b0');
	light.addColorStop(1, '#ffb24900');
	ctx.strokeStyle = light;
	ctx.lineWidth = 4;
	ctx.lineCap = 'round';
	ctx.beginPath();
	ctx.moveTo(start, yAt(start));
	ctx.lineTo(end, yAt(end));
	ctx.stroke();
	ctx.strokeStyle = '#ffd18ab0';
	ctx.lineWidth = .8;
	ctx.beginPath();
	ctx.moveTo(start + 3, yAt(start + 3));
	ctx.lineTo(end - 2, yAt(end - 2));
	ctx.stroke();
};

const drawCue = function (ctx: CanvasRenderingContext2D, station: AnimatedStation, frame: number, day: number) {
	ctx.save();
	ctx.globalAlpha = Math.min(1, (frameCount - frame) / 3);
	if (station === 'calendar') drawCalendar(ctx, frame, day);
	else if (station === 'starmap') drawStarmap(ctx, frame);
	else drawRigBay(ctx, frame);
	ctx.restore();
};

export const drawBridgeTouchCue = function (ctx: CanvasRenderingContext2D, station: AnimatedStation, day: number) {
	drawCue(ctx, station, 8, day);
};

export const mountBridgeStationCues = function (canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext('2d');
	ctx?.scale(BRIDGE_SCALE, BRIDGE_SCALE);
	let active: { station: AnimatedStation; source: CueSource; day: number; startedAt: number } | undefined;
	let painted = frameCount;
	const clear = function () {
		if (painted !== frameCount) ctx?.clearRect(0, 0, BRIDGE_WIDTH, BRIDGE_HEIGHT);
		painted = frameCount;
		active = undefined;
	};
	return {
		clear,
		select: function (station: ShipDepartment, source: CueSource, day: number) {
			if (active?.station === station) { active = { ...active, source }; return; }
			clear();
			if (hasBridgeStationCue(station)) active = { station, source, day, startedAt: performance.now() };
		},
		release: function (station: ShipDepartment, source: CueSource) {
			if (active?.station === station && active.source === source) clear();
		},
		draw: function (now: number) {
			if (!ctx || !active) return;
			const frame = Math.min(frameCount, Math.floor(Math.max(0, now - active.startedAt) / frameMilliseconds));
			if (frame === painted) return;
			ctx.clearRect(0, 0, BRIDGE_WIDTH, BRIDGE_HEIGHT);
			painted = frame;
			if (frame < frameCount) drawCue(ctx, active.station, frame, active.day);
		},
	};
};
