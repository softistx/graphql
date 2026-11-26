import { Party } from '../share';
import type { Snapshot } from './result';

export type Source = (signal: AbortSignal) => AsyncIterable<Snapshot>;

/**
 * One incremental operation in flight, read once and followed by every
 * caller that asked for it. A caller joining late starts at the newest state
 * and gets every one after it, so only the states a live follower has not
 * read yet, and the newest, are kept: with `@stream` every state holds the
 * list so far, and keeping them all would grow quadratically.
 */
export class Flight {
	readonly party: Party;
	readonly #states: Snapshot[] = [];
	/** The position of `#states[0]` among every state received. */
	#base = 0;
	/** Each live follower's next position. */
	readonly #cursors = new Set<{ next: number }>();
	readonly #wake = new Set<() => void>();
	readonly #finished: Promise<void>;
	#failure: { readonly error: unknown } | undefined;
	#ended = false;

	constructor(forget: () => void, source: Source) {
		this.party = new Party(forget);
		this.#finished = this.#read(source(this.party.signal), forget);
	}

	async #read(states: AsyncIterable<Snapshot>, forget: () => void) {
		try {
			for await (const state of states) {
				this.#states.push(state);
				this.#trim();
				this.#notify();
			}
		} catch (error) {
			this.#failure = { error };
		} finally {
			this.#ended = true;
			forget();
			this.#notify();
		}
	}

	/** The states held, as a spec reads them. */
	get retained(): number {
		return this.#states.length;
	}

	/** Drops what no follower will read and no late joiner needs. */
	#trim(): void {
		let keep = this.#base + this.#states.length - 1;
		for (const cursor of this.#cursors) keep = Math.min(keep, cursor.next);
		const drop = keep - this.#base;
		if (drop <= 0) return;
		this.#states.splice(0, drop);
		this.#base = keep;
	}

	#notify(): void {
		for (const wake of this.#wake) wake();
		this.#wake.clear();
	}

	/** Every state from the newest on; an abort of `signal` rejects this caller alone. */
	async *follow(
		signal: AbortSignal,
	): AsyncGenerator<Snapshot, void, undefined> {
		const cursor = {
			next: Math.max(this.#base, this.#base + this.#states.length - 1),
		};
		this.#cursors.add(cursor);
		// Rejects when this caller leaves, settles when the flight is over.
		const left = this.party.join(this.#finished, signal);
		left.catch(() => {});
		try {
			for (;;) {
				const state = this.#states[cursor.next - this.#base];
				if (state) {
					cursor.next++;
					this.#trim();
					yield state;
				} else if (this.#ended) {
					if (this.#failure) throw this.#failure.error;
					return;
				} else {
					await Promise.race([
						new Promise<void>((resolve) => this.#wake.add(resolve)),
						left,
					]);
				}
			}
		} finally {
			this.#cursors.delete(cursor);
			this.#trim();
		}
	}
}

/**
 * Identical incremental queries in flight share one request and one stream.
 * Each caller keeps its own signal, as the deduplicator's callers do: the
 * request is aborted only once every caller has left.
 */
export class IncrementalFlights {
	readonly #flights = new Map<string, Flight>();

	follow(
		key: string,
		signal: AbortSignal,
		source: Source,
	): AsyncGenerator<Snapshot, void, undefined> {
		let flight = this.#flights.get(key);
		if (!flight) {
			const forget = () => {
				if (this.#flights.get(key) === created) this.#flights.delete(key);
			};
			const created: Flight = new Flight(forget, source);
			this.#flights.set(key, created);
			flight = created;
		}
		return flight.follow(signal);
	}

	/** How many states the flight under `key` holds, for a spec; `undefined` once it is over. */
	retained(key: string): number | undefined {
		return this.#flights.get(key)?.retained;
	}
}
