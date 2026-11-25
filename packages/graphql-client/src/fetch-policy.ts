import type { GraphQLCache } from './cache/types';
import type { GraphQLDocument } from './document';
import { CacheMissError } from './errors';
import { writeToCache } from './report';

/**
 * Where a query's result comes from, with a cache:
 * - `cache-first` (the default): the cache when it holds the whole
 *   result, else the network, then the result is written;
 * - `network-only`: the network, then the result is written;
 * - `cache-only`: the cache, else a `CacheMissError`;
 * - `no-cache`: the network, and the cache is left as it is.
 *
 * Without a cache, every query goes to the network, and `cache-only` throws.
 *
 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type FetchPolicy =
	| 'cache-first'
	| 'network-only'
	| 'cache-only'
	| 'no-cache';

export const noCache =
	"fetchPolicy 'cache-only' needs a cache: pass cache: normalizedCache() to createGraphQLClient";

type AnyDocument = GraphQLDocument<unknown, never>;

/** What a query asks of the cache. */
export interface QueryRequest {
	readonly document: AnyDocument;
	readonly variables: unknown;
	readonly operationName: string | undefined;
	readonly signal: AbortSignal | undefined;
}

/**
 * What the cache answers for a query, as its policy says: the cached result,
 * or `undefined` when the network must be asked. `cache-only` with no result
 * throws a `CacheMissError`. A signal already aborted wins over a cache hit.
 */
export function cachedAnswer(
	cache: GraphQLCache | undefined,
	request: QueryRequest,
	policy: FetchPolicy | undefined,
): unknown {
	if (!cache) {
		if (policy === 'cache-only') throw new TypeError(noCache);
		return undefined;
	}
	const chosen = policy ?? 'cache-first';
	if (chosen !== 'cache-first' && chosen !== 'cache-only') return undefined;
	request.signal?.throwIfAborted();
	const cached = cache.read(request.document, request.variables as never);
	if (cached === undefined && chosen === 'cache-only')
		throw new CacheMissError(request.operationName);
	return cached;
}

/** Whether a result from the network is written to the cache, as the policy says. */
export function writesResult(policy: FetchPolicy | undefined): boolean {
	return policy !== 'no-cache';
}

/**
 * What the network returned is what the caller gets: the cache only keeps a
 * copy, and a write that throws goes to the cache's `onError`, not to the
 * caller.
 */
export async function queryThrough(
	cache: GraphQLCache | undefined,
	request: QueryRequest,
	policy: FetchPolicy | undefined,
	network: () => Promise<unknown>,
): Promise<unknown> {
	const cached = cachedAnswer(cache, request, policy);
	if (cached !== undefined) return cached;
	const data = await network();
	if (cache && writesResult(policy))
		writeToCache(cache, request.document, request.variables, data);
	return data;
}
