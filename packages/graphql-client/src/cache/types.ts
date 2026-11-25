import type { GraphQLDocument } from '../document';

/**
 * Each interface and union with the object types it stands for, as
 * graphql-codegen's `fragment-matcher` plugin writes it:
 * `{ Node: ['User', 'Book'], SearchResult: ['User', 'Book'] }`. With it, a
 * fragment on an abstract type matches exactly the types listed.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type PossibleTypes = Readonly<Record<string, readonly string[]>>;

/**
 * An entity's identity within its type, per `__typename`, read from the
 * object's fields by their names (aliases resolved): `null` stores the
 * object inside its parent instead. The entity's key is
 * `<__typename>:<identity>`.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type CacheKeys = Readonly<
	Record<string, (object: Readonly<Record<string, unknown>>) => string | null>
>;

/** @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md. */
export interface NormalizedCacheOptions {
	/** The abstract types' members, for fragments on interfaces and unions. */
	possibleTypes?: PossibleTypes;
	/** Identities other than `id` (or `_id`), per `__typename`. */
	keys?: CacheKeys;
	/**
	 * Gets an error raised outside the call that caused it: a watch callback
	 * that throws, or a result the client could not write. Default:
	 * `console.error`. It never ends the process, and the call that caused
	 * the error still succeeds.
	 */
	onError?: (error: unknown) => void;
}

/**
 * An entity: its key (`'Book:1'`), or an object holding its `__typename`
 * and the fields its identity reads (`{ __typename: 'Book', id: '1' }`).
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type EntityRef =
	| string
	| { readonly __typename: string; readonly [field: string]: unknown };

/**
 * Takes a copy of a field's stored value and returns the next one, as JSON
 * (null, a boolean, a number, a string, a plain object or an array);
 * `undefined` removes the field, so the next read that needs it goes to
 * the network. A field holding an entity holds `{ __ref: '<key>' }`.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type FieldModifier = (current: unknown) => unknown;

/**
 * The variables then one more argument (the data, the callback): the
 * variables may be left out when the document requires none.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type VariablesThen<TVariables, TLast> =
	Record<string, never> extends TVariables
		? [last: TLast] | [variables: TVariables | undefined, last: TLast]
		: [variables: TVariables, last: TLast];

/**
 * Which fragment of a fragment document, and its variables, if it reads any.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export interface FragmentOptions {
	/** The fragment to read. Default: the document's first, the one the client preset defines. */
	readonly fragmentName?: string;
	/** The variables its fields' arguments read. */
	readonly variables?: Readonly<Record<string, unknown>>;
}

/**
 * Where results are kept between calls, entity by entity. The client
 * writes every query's and mutation's result to it, and serves
 * `cache-first` queries from it.
 *
 * Implemented by `normalizedCache()`, and not meant to be implemented
 * elsewhere: it may gain methods in a minor version.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export interface GraphQLCache {
	/**
	 * Where the client reports a result it could not write to the cache;
	 * `console.error` when the cache has none. Never throws.
	 */
	readonly onError?: (error: unknown) => void;
	/** The document's result as the cache holds it, or `undefined` when any field is missing. */
	read<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		...args: Record<string, never> extends TVariables
			? [variables?: NoInfer<TVariables>]
			: [variables: NoInfer<TVariables>]
	): TResult | undefined;
	/**
	 * Stores a result for the document, as the server would send it: every
	 * object carries its `__typename`, every value is JSON (a `Date` or a
	 * `Map` throws a `TypeError`). All or nothing: a write that throws (a
	 * `keys` function) changes nothing.
	 */
	write<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		...args: VariablesThen<NoInfer<TVariables>, NoInfer<TResult>>
	): void;
	/**
	 * Calls `callback` with the document's result read afresh (`undefined`
	 * when incomplete) after a write, evict, modify or reset that changed
	 * it: once per change, never for another entity, nor when the fields it
	 * reads came out equal. A callback that throws goes to the cache's
	 * `onError`, not into the write. A write made from a callback is applied
	 * at once, and its watches called back once the current round is over.
	 * Returns the function that stops it. The hook for UI bindings.
	 */
	watch<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		...args: VariablesThen<
			NoInfer<TVariables>,
			(data: NoInfer<TResult> | undefined) => void
		>
	): () => void;
	/**
	 * One entity's fields through a fragment document (`fragment BookCard on
	 * Book { title }`), or `undefined` when any is missing or the ref names
	 * no entity.
	 */
	readFragment<TResult>(
		fragment: GraphQLDocument<TResult, never>,
		ref: EntityRef,
		options?: FragmentOptions,
	): TResult | undefined;
	/**
	 * `watch` for a fragment on one entity: the hook for `useFragment`. A
	 * `ref` with no identity is never called back.
	 */
	watchFragment<TResult>(
		fragment: GraphQLDocument<TResult, never>,
		ref: EntityRef,
		callback: (data: NoInfer<TResult> | undefined) => void,
		options?: FragmentOptions,
	): () => void;
	/** Removes an entity; `false` when the cache did not hold it. */
	evict(ref: EntityRef): boolean;
	/**
	 * Rewrites an entity's fields: a modifier named `books` applies to
	 * every stored `books(…)`, one named `books({"first":10})` to that one
	 * alone. All or nothing: a modifier that throws, or returns a value JSON
	 * could not hold, changes nothing, notifies nobody, and its error is
	 * thrown from `modify`. `false` when the cache did not hold the entity.
	 */
	modify(
		ref: EntityRef,
		fields: Readonly<Record<string, FieldModifier>>,
	): boolean;
	/** Empties the cache: every watch whose result was whole is called back. */
	reset(): void;
}
