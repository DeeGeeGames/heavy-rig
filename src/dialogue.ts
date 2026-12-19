const CHARACTERS_PER_SECOND = 10;
const lineDuration = function (line: string) { return line.length / CHARACTERS_PER_SECOND + 3; };

// Each timed line has its own full-text hold and fade. Surplus frame time
// carries into the next line without reducing its hold.
export const narrativeFrame = function (lines: readonly string[], elapsed: number) {
	elapsed = Math.max(0, elapsed);
	let start = 0;
	for (const [index, line] of lines.entries()) {
		const typing = line.length / CHARACTERS_PER_SECOND;
		const end = start + lineDuration(line);
		const remaining = elapsed - start;
		if (elapsed < end) return {
			index, text: line.slice(0, Math.min(line.length, Math.floor((remaining + 1e-8) * CHARACTERS_PER_SECOND))),
			opacity: Math.min(1, end - elapsed),
			typedAt: start + typing, end, done: false as const,
		};
		start = end;
	}
	return { index: lines.length, text: '', opacity: 0, done: true as const };
};

export const createDialogue = function (lines: readonly string[], pacing: 'timed' | 'manual') {
	let elapsed = 0;
	const frame = function () {
		const line = narrativeFrame(lines, elapsed);
		const fullText = lines[line.index] ?? '';
		const action = line.done || elapsed < line.typedAt ? 'REVEAL TEXT' : line.index === lines.length - 1 ? 'CONTINUE' : 'NEXT LINE';
		return { ...line, fullText, action };
	};
	return {
		get elapsed() { return elapsed; },
		duration: function (from: number, to: number) {
			return lines.slice(from, to).reduce(function (sum, line) { return sum + lineDuration(line); }, 0);
		},
		frame,
		update: function (dt: number, advance: boolean) {
			const previous = frame();
			if (previous.done) return { view: previous, revealed: '' };
			if (advance) elapsed = elapsed < previous.typedAt ? previous.typedAt : previous.end;
			else elapsed = pacing === 'manual' ? Math.min(previous.typedAt, elapsed + dt) : elapsed + dt;
			const view = frame();
			const revealed = advance ? '' : view.text.slice(previous.index === view.index ? previous.text.length : 0);
			return { view, revealed };
		},
	};
};

export type Dialogue = ReturnType<typeof createDialogue>;
