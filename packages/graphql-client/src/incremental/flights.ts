import { Party } from '../share';
import type { Snapshot } from './result';

type Source = (signal: AbortSignal) => AsyncIterable<Snapshot>;

/**
 * One incremental operation in flight, read once and followed by every
 * caller that asked for it. Each state is kept: a caller joining late starts
 * at the newest one, and gets every one after it.
 */
class Flight {
	readonly party: Party;
	readonly #states: Snapshot[] = [];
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

	#notify(): void {
		for (const wake of this.#wake) wake();
		this.#wake.clear();
	}

	/** Every state from the newest on; an abort of `signal` rejects this caller alone. */
	async *follow(
		signal: AbortSignal,
	): AsyncGenerator<Snapshot, void, undefined> {
		let index = Math.max(0, this.#states.length - 1);
		// Rejects when this caller leaves, settles when the flight is over.
		const left = this.party.join(this.#finished, signal);
		left.catch(() => {});
		for (;;) {
			const state = this.#states[index];
			if (state) {
				index++;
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
}
