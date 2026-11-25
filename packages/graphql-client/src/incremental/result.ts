import type { ApiErrorEntry } from '../errors';

/** What `T` holds so far: every field, at any depth, may still be missing. */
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
 * The result of an operation with `@defer` or `@stream`, as it stands after
 * a part arrived: the parts merged into one `data`. `hasNext` is `true`
 * while more parts are coming and `false` on the last state, where `data`
 * is the whole result.
 *
 * `data` is typed as the document's result, as the client preset types a
 * document with `@defer` (its deferred fields optional until they arrive).
 * For a document typed by hand, wrap it: `IncrementalResult<DeepPartial<T>>`.
 */
export interface IncrementalResult<TResult> extends Common {
	readonly data: TResult;
	readonly hasNext: boolean;
}

/** An untyped state, as the merge and the stream produce it. */
export interface Snapshot extends Common {
	readonly data: unknown;
	readonly hasNext: boolean;
}
