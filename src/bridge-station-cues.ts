import type { ShipDepartment } from './company-ui';

type AnimatedStation = 'calendar' | 'starmap' | 'mechbay';
type CueSource = 'focus' | 'pointer';
const frameCount = 12;
const frameMilliseconds = 55;

export const hasBridgeStationCue = function (station: ShipDepartment): station is AnimatedStation {
	return station === 'calendar' || station === 'starmap' || station === 'mechbay';
};

// All positions are native pixels of the Wayfarer plate, including the tilt of
// the calendar screen and the breaks in the starmap table's light rail.
const calendarColumns = 6;
const calendarRows = 3;
const calendarColumn = function (ctx: CanvasRenderingContext2D, column: number, color: string) {
	ctx.fillStyle = color;
	ctx.fillRect(88 + column * 5, 95 - Math.floor(column / 2), 4, 11);
};

const drawCalendar = function (ctx: CanvasRenderingContext2D, frame: number, day: number) {
	if (frame < calendarColumns) {
		if (frame > 0) calendarColumn(ctx, frame - 1, '#ffb83740');
		calendarColumn(ctx, frame, '#ffca5fba');
		return;
	}
	const cell = (day - 1) % (calendarColumns * calendarRows);
	const column = cell % calendarColumns, row = Math.floor(cell / calendarColumns);
	const x = 88 + column * 5, y = 95 - Math.floor(column / 2) + row * 4;
	ctx.fillStyle = '#ffc55ac0';
	ctx.fillRect(x, y, 4, 3);
	ctx.fillStyle = '#fff0b6';
	ctx.fillRect(x + 1, y, 2, 1);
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

const drawStarmap = function (ctx: CanvasRenderingContext2D, frame: number) {
	const step = Math.min(frame, orbit.length - 1);
	const blip = orbit[step];
	if (!blip) return;
	const trail = orbit[step - 1];
	ctx.fillStyle = '#44dff3a8';
	if (trail) ctx.fillRect(trail.x - 1, trail.y, 2, 1);
	ctx.fillRect(blip.railX - 1, blip.railY - 1, 6, 3);
	ctx.fillStyle = '#b9fbff';
	ctx.fillRect(blip.x - 1, blip.y - 1, 3, 2);
	ctx.fillRect(blip.railX, blip.railY, 4, 1);
	if (frame >= orbit.length) {
		const radius = frame - orbit.length + 2;
		ctx.fillRect(blip.x - radius, blip.y, 1, 1);
		ctx.fillRect(blip.x + radius, blip.y, 1, 1);
		ctx.fillRect(blip.x, blip.y - radius, 1, 1);
		ctx.fillRect(blip.x, blip.y + radius, 1, 1);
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
		ctx.fillRect(lamp.x - 1, lamp.y - 1, lamp.w + 2, lamp.h + 2);
		ctx.fillStyle = '#fff0b6';
		ctx.fillRect(lamp.x, lamp.y, lamp.w, lamp.h);
	}
	if (frame < 4) return;
	const start = 50 + (frame - 4) * 4;
	for (let x = start; x < Math.min(83, start + 11); x++) {
		const y = 219 - Math.floor((x - 50) / 5);
		ctx.fillStyle = '#ffb2497a';
		ctx.fillRect(x, y - 2, 1, 5);
		if (x > start + 2 && x < start + 8) {
			ctx.fillStyle = '#ffd18a';
			ctx.fillRect(x, y, 1, 1);
		}
	}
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
	let active: { station: AnimatedStation; source: CueSource; day: number; startedAt: number } | undefined;
	let painted = frameCount;
	const clear = function () {
		if (painted !== frameCount) ctx?.clearRect(0, 0, canvas.width, canvas.height);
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
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			painted = frame;
			if (frame < frameCount) drawCue(ctx, active.station, frame, active.day);
		},
	};
};
