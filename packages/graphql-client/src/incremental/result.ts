import type { ApiErrorEntry } from '../errors';

/**
 * What `T` holds so far: every field, at any depth, may still be missing.
 * An opt-in helper for a hand-typed document; the client preset's types
 * already make a deferred field optional, so `data` is typed `TResult`.
 */
export type DeepPartial<T> = T extends readonly (infer Item)[]
	? DeepPartial<Item>[]
	: T extends object
		? { [Key in keyof T]?: DeepPartial<T[Key]> }
		: T;

interface Common {
	/** Every GraphQL error received so far, from any part. */
	readonly errors: readonly ApiErrorEntry[];
	/** Every part's `extensions`, merged key by key, a later part winning. */
	readonly extensions?: Readonly<Record<string, unknown>>;
}

/**
 * The result of a query with `@defer` or `@stream`, as it stands after a
 * part arrived: the parts merged into one `data`, as Apollo Client's
 * `dataState` says it. `'streaming'` while more parts are coming, `data`
 * typed `TResult` as Apollo Client 4 does (a deferred field is optional in
 * the client preset's types; `DeepPartial<TResult>` is there for a
 * hand-typed document); `'complete'` on the last state, where `data` is the
 * whole result. A query without either directive yields one
 * `'complete'` state.
 */
export type IncrementalResult<TResult> =
	| StreamingResult<TResult>
	| CompleteResult<TResult>;

/** A state with more parts to come. */
export interface StreamingResult<TResult> extends Common {
	readonly data: TResult;
	readonly dataState: 'streaming';
}

/** The last state: the whole result. */
export interface CompleteResult<TResult> extends Common {
	readonly data: TResult;
	readonly dataState: 'complete';
}

/**
 * What `client.query` returns: awaited, the final result (any GraphQL error
 * throws); iterated with `for await`, each merged state as its parts arrive.
 * The request is sent once, whichever way it is consumed.
 */
export type QueryCall<TResult> = Promise<TResult> &
	AsyncIterable<IncrementalResult<TResult>>;

/** An untyped state, as the merge and the stream produce it. */
export interface Snapshot extends Common {
	readonly data: unknown;
	readonly hasNext: boolean;
}
