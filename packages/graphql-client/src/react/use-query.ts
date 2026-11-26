import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
} from 'react';
import type { GraphQLDocument } from '../document';
import type { FetchPolicy } from '../fetch-policy';
import type { VariablesArgs } from '../options';
import { useClient } from './context';
import {
	type QueryRequest,
	type QueryState,
	refetchQuery,
	startQuery,
	stateFor,
} from './query-run';
import { headersKey, useStable, variablesKey } from './stable';
import { useWatched, type WatchedRead } from './watched';

/** @deprecated Use @softistx/riva-react's hooks instead; removed in the next major. See docs/guide/migrate-to-riva.md. */
export interface UseQueryOptions {
	/** Sends nothing and holds no data while `true`. Default: `false`. */
	readonly skip?: boolean;
	/**
	 * Where the result comes from, as `client.query`'s option. Default:
	 * `cache-first` with a cache, the network without one.
	 */
	readonly fetchPolicy?: FetchPolicy;
	/** Over the client's headers, for this query. Compared by value. */
	readonly headers?: HeadersInit;
}

/** What every `useQuery` result holds, whatever `dataState` says. */
interface QueryResultBase<TResult> {
	/** What the last request rejected with: an `ApiError`, an `ApiStatusError`… Never an abort. */
	readonly error: unknown;
	/**
	 * A request for these variables is in flight and no cached result answers
	 * it. With `@defer` or `@stream` it stays `true` until the last part
	 * arrived.
	 */
	readonly loading: boolean;
	/**
	 * The query again from the network; resolves with its data, rejects as
	 * `client.query` does. Rejects at once, sending nothing, while `skip` is
	 * true (an `Error`) and once kept past its variables or its component (an
	 * `AbortError`). A refetch keeps the previous whole result on screen
	 * (`dataState` `'complete'`) until the new one is whole.
	 */
	readonly refetch: () => Promise<TResult>;
}

/**
 * The result of `useQuery`, a union on `dataState`, as Apollo Client's:
 * `'empty'` (nothing yet, or skipped, or failed), `'streaming'` (the first
 * part of an `@defer` or `@stream` result arrived: `data` renders again
 * as each part arrives, typed `TResult` as the client preset's types make a
 * deferred field optional) and
 * `'complete'` (`data` is the whole result: with a cache, as the cache holds
 * it now; else the last answer).
 *
 * @deprecated Use @softistx/riva-react's hooks instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export type QueryResult<TResult> = QueryResultBase<TResult> &
	(
		| { readonly dataState: 'empty'; readonly data: undefined }
		| { readonly dataState: 'streaming'; readonly data: TResult }
		| { readonly dataState: 'complete'; readonly data: TResult }
	);

const idle: QueryState = {
	request: undefined,
	data: undefined,
	error: undefined,
	loading: false,
	dataState: 'empty',
};

/**
 * Runs a query from an effect, never during a render, and again whenever its
 * variables change by value. With a cache, `data` follows the cache: a write
 * elsewhere that changes the result renders the component again.
 *
 * @deprecated Use @softistx/riva-react's hooks instead; removed in the next major. See docs/guide/migrate-to-riva.md.
 */
export function useQuery<TResult, TVariables>(
	document: GraphQLDocument<TResult, TVariables>,
	...[raw, options = {}]: VariablesArgs<NoInfer<TVariables>, UseQueryOptions>
): QueryResult<TResult> {
	const client = useClient();
	const { skip = false, fetchPolicy } = options;
	const variables = useStable(raw, variablesKey(raw));
	const headers = useStable(options.headers, headersKey(options.headers));
	const request = useMemo<QueryRequest>(
		() => ({
			client,
			document: document as GraphQLDocument<unknown, never>,
			variables,
			skip,
			fetchPolicy,
			headers,
			refetches: new Set(),
			answered: false,
			disposed: false,
		}),
		[client, document, variables, skip, fetchPolicy, headers],
	);
	const cached = useWatched(useMemo(() => cacheRead(request), [request]));
	const [state, setState] = useState(idle);
	// Before the effect: StrictMode's replay runs layout effects again before
	// passive ones, so `disposed` is clear when a child's mount effect replays.
	useLayoutEffect(() => {
		request.disposed = false;
		return () => {
			request.disposed = true;
		};
	}, [request]);
	useEffect(() => startQuery(request, setState), [request]);
	const refetch = useCallback(
		() => refetchQuery(request, setState) as Promise<TResult>,
		[request],
	);
	const answered = cached !== undefined && fromCache(request);
	const shown = stateFor(state, request, !skip && !answered);
	const data = cached ?? shown.data;
	return {
		data,
		error: shown.error,
		loading: shown.loading,
		// A result held with no data is `empty`; a cached one is whole unless a
		// part of a newer one is shown.
		dataState:
			data === undefined
				? 'empty'
				: shown.dataState === 'streaming'
					? 'streaming'
					: cached !== undefined
						? 'complete'
						: shown.dataState,
		refetch,
	} as QueryResult<TResult>;
}

/** The cache read a request shows, unless it skips or its policy leaves the cache alone. */
function cacheRead({
	client: { cache },
	document,
	variables,
	skip,
	fetchPolicy,
}: QueryRequest): WatchedRead<unknown> | undefined {
	if (!cache || skip || fetchPolicy === 'no-cache') return undefined;
	return {
		read: () => cache.read(document, variables as never),
		watch: (callback) => cache.watch(document, variables as never, callback),
	};
}

/** A request the cache answers when it holds the whole result: no loading then. */
function fromCache({ client, fetchPolicy }: QueryRequest): boolean {
	return (
		client.cache !== undefined &&
		(fetchPolicy === undefined ||
			fetchPolicy === 'cache-first' ||
			fetchPolicy === 'cache-only')
	);
}
