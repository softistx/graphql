import { ApiError } from '../errors';
import { Flight, type Source } from './flights';
import { finalOf } from './query';
import type { IncrementalResult, QueryCall, Snapshot } from './result';

/**
 * A promise that is also an async iterable. `then`, `catch` and `finally`
 * are the promise's; derived promises are plain ones.
 */
class Call extends Promise<unknown> {
	static override get [Symbol.species](): PromiseConstructor {
		return Promise;
	}
	#begin: (() => void) | undefined;
	#iterate: (() => AsyncIterator<IncrementalResult<unknown>>) | undefined;

	/** `begin` runs once, when the promise is first consumed. */
	static of(
		begin: (
			resolve: (value: unknown) => void,
			reject: (e: unknown) => void,
		) => void,
		iterate: () => AsyncIterator<IncrementalResult<unknown>>,
		lazy: boolean,
	): Call {
		let resolve!: (value: unknown) => void;
		let reject!: (error: unknown) => void;
		const call = new Call((res, rej) => {
			resolve = res;
			reject = rej;
		});
		call.#iterate = iterate;
		const start = () => begin(resolve, reject);
		if (lazy) call.#begin = start;
		else start();
		return call;
	}

	// biome-ignore lint/suspicious/noThenProperty: a Promise subclass, started on its first `then`.
	override then<A = unknown, B = never>(
		onfulfilled?: ((value: unknown) => A | PromiseLike<A>) | null,
		onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
	): Promise<A | B> {
		const begin = this.#begin;
		this.#begin = undefined;
		begin?.();
		return super.then(onfulfilled, onrejected);
	}

	[Symbol.asyncIterator](): AsyncIterator<IncrementalResult<unknown>> {
		return (this.#iterate as () => AsyncIterator<IncrementalResult<unknown>>)();
	}
}

/** A state as the public API shows it: `dataState` in place of `hasNext`. */
function shown({ hasNext, ...rest }: Snapshot): IncrementalResult<unknown> {
	return { ...rest, dataState: hasNext ? 'streaming' : 'complete' };
}

/**
 * A query without `@defer` or `@stream`: its promise is the request, already
 * sent; iterated, it yields the answer as one complete state, a GraphQL
 * error reply as a state too, as a part's errors are.
 */
export function plainCall(request: Promise<unknown>): QueryCall<unknown> {
	const call = Call.of(
		(resolve, reject) => request.then(resolve, reject),
		async function* () {
			try {
				yield shown({ data: await request, errors: [], hasNext: false });
			} catch (error) {
				if (!(error instanceof ApiError)) throw error;
				yield shown({ data: error.data, errors: error.errors, hasNext: false });
			}
		},
		false,
	);
	// An iterated call is not an unhandled rejection.
	call.catch(() => {});
	return call as QueryCall<unknown>;
}

/**
 * A query with `@defer` or `@stream`: one request, started now, read once
 * and followed by whoever consumes the call. The promise follows from its
 * first `then`; each iterator from its first `next`, starting at the newest
 * state, so a late one replays what a live one would have seen last. The
 * request is aborted once every follower has left (an iterator closed, the
 * signal): a call that was only iterated and broken off stops the request.
 */
export function incrementalCall(
	source: Source,
	signal: AbortSignal | undefined,
): QueryCall<unknown> {
	const flight = new Flight(() => {}, source);
	async function* states(): AsyncGenerator<Snapshot, void, undefined> {
		signal?.throwIfAborted();
		const leaving = new AbortController();
		try {
			yield* flight.follow(
				signal ? AbortSignal.any([signal, leaving.signal]) : leaving.signal,
			);
		} finally {
			leaving.abort();
		}
	}
	return Call.of(
		(resolve, reject) => finalOf(states()).then(resolve, reject),
		async function* () {
			for await (const state of states()) yield shown(state);
		},
		true,
	) as QueryCall<unknown>;
}
