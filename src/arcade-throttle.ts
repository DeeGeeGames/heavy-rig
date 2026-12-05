interface DriveStick { turn: number; drive: number }

const neutral: Readonly<DriveStick> = { turn: 0, drive: 0 };

export const createArcadeThrottle = function () {
	let decay = true;
	let peak = 0;
	let strokePeak = 0;
	let direction = neutral;
	let waitForCenter = false;
	const clearDemand = function () { peak = 0; strokePeak = 0; direction = neutral; };
	return {
		get decay() { return decay; },
		reset: function () { decay = true; clearDemand(); waitForCenter = false; },
		sample: function (stick: Readonly<DriveStick>, stop: boolean, toggle: boolean): Readonly<DriveStick> {
			const length = Math.hypot(stick.turn, stick.drive);
			if (toggle) { decay = !decay; clearDemand(); }
			if (stop && (!decay || waitForCenter)) {
				clearDemand();
				waitForCenter = length > 0;
				return neutral;
			}
			if (waitForCenter) {
				if (length === 0) waitForCenter = false;
				return neutral;
			}
			if (decay) return stick;
			if (length === 0) strokePeak = 0;
			else {
				// A quick reversal can cross the dead zone between polls.
				if (stick.turn * direction.turn + stick.drive * direction.drive <= 0) strokePeak = 0;
				strokePeak = Math.max(strokePeak, length);
				peak = Math.max(peak, Math.min(1, length));
				// Ignore the weak tail of this stroke, where one axis can enter
				// its dead zone before the other and skew the retained heading.
				if (length >= strokePeak / 2) direction = { turn: stick.turn / length, drive: stick.drive / length };
			}
			return { turn: direction.turn * peak, drive: direction.drive * peak };
		},
	};
};
