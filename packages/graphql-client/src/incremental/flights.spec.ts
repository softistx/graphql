import { describe, expect, test } from 'bun:test';
import { IncrementalFlights } from './flights';
import type { Snapshot } from './result';

const tick = () => new Promise((resolve) => setTimeout(resolve, 2));
const state = (n: number, hasNext = true): Snapshot => ({
	data: n,
	errors: [],
	hasNext,
});

/** A source whose states the spec pushes. */
function feed() {
	const queue: Snapshot[] = [];
	let wake: (() => void) | undefined;
	let done = false;
	return {
		push(...states: Snapshot[]) {
			queue.push(...states);
			wake?.();
		},
		finish() {
			done = true;
			wake?.();
		},
		async *source(): AsyncGenerator<Snapshot> {
			for (;;) {
				const next = queue.shift();
				if (next) yield next;
				else if (done) return;
				else await new Promise<void>((resolve) => (wake = resolve));
			}
		},
	};
}

describe('IncrementalFlights', () => {
	test('a follower reading as the states arrive leaves one retained', async () => {
		const flights = new IncrementalFlights();
		const input = feed();
		const follower = flights.follow(
			'k',
			new AbortController().signal,
			input.source,
		);
		const read: unknown[] = [];
		const done = (async () => {
			for await (const s of follower) read.push(s.data);
		})();
		for (let n = 1; n <= 50; n++) {
			input.push(state(n));
			await tick();
			expect(flights.retained('k')).toBe(1);
		}
		input.finish();
		await done;
		expect(read).toHaveLength(50);
	});

	test('a lagging follower keeps what it has not read, then lets it go', async () => {
		const flights = new IncrementalFlights();
		const input = feed();
		const follower = flights.follow(
			'k',
			new AbortController().signal,
			input.source,
		);
		input.push(state(1));
		expect((await follower.next()).value?.data).toBe(1);
		input.push(state(2), state(3), state(4), state(5));
		await tick();
		expect(flights.retained('k')).toBe(4);
		const rest: unknown[] = [];
		for (let n = 0; n < 4; n++) rest.push((await follower.next()).value?.data);
		expect(rest).toEqual([2, 3, 4, 5]);
		expect(flights.retained('k')).toBe(1);
		input.finish();
		expect((await follower.next()).done).toBe(true);
	});

	test('a follower leaving frees what only it was holding', async () => {
		const flights = new IncrementalFlights();
		const input = feed();
		const a = flights.follow('k', new AbortController().signal, input.source);
		const b = flights.follow('k', new AbortController().signal, input.source);
		input.push(state(1));
		await a.next();
		await b.next();
		input.push(state(2), state(3), state(4));
		await tick();
		await a.next();
		await a.next();
		await a.next();
		// b has read nothing since state 1.
		expect(flights.retained('k')).toBe(3);
		await b.return(undefined);
		expect(flights.retained('k')).toBe(1);
		input.finish();
		await a.return(undefined);
	});

	test('a follower joining late starts at the newest state', async () => {
		const flights = new IncrementalFlights();
		const input = feed();
		const a = flights.follow('k', new AbortController().signal, input.source);
		input.push(state(1), state(2), state(3));
		await a.next();
		await tick();
		const b = flights.follow('k', new AbortController().signal, input.source);
		expect((await b.next()).value?.data).toBe(3);
		input.finish();
		await a.return(undefined);
		await b.return(undefined);
	});
});
