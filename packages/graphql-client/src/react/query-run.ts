import type { Dispatch, SetStateAction } from 'react';
import { type GraphQLDocument, operationOf } from '../document';
import { ApiError, type ApiErrorEntry } from '../errors';
import type { FetchPolicy } from '../fetch-policy';
import { isIncremental } from '../incremental/detect';
import type { GraphQLClient, QueryOptions } from '../options';
import { writeToCache } from '../report';

/** What one `useQuery` asks for: a new one whenever any of it changes by value. */
export interface QueryRequest {
	readonly client: GraphQLClient;
	readonly document: GraphQLDocument<unknown, never>;
	readonly variables: unknown;
	readonly skip: boolean;
	readonly fetchPolicy: FetchPolicy | undefined;
	readonly headers: HeadersInit | undefined;
	/** Each refetch in flight, aborted with the request. */
	readonly refetches: Set<AbortController>;
	/**
	 * True once a whole result was shown: a refetch then keeps it on screen,
	 * the parts of the new one not shown, until the new one is whole.
	 */
	answered: boolean;
	/**
	 * False when the request is created, set by `useQuery`'s layout effect's
	 * cleanup and cleared when that layout effect runs (StrictMode runs it
	 * again on the same object, before any passive effect): a disposed request
	 * sends and records nothing. A refetch sent before the effects run (a
	 * child's mount effect) is not refused.
	 */
	disposed: boolean;
}

export const skipRefetch =
	'refetch() was called while skip is true: set skip to false to send the query';

const disposedMessage =
	'refetch() was called for a query no longer shown: its component unmounted or its variables changed';

/** What the network answered for a request. */
export interface QueryState {
	readonly request: QueryRequest | undefined;
	readonly data: unknown;
	readonly error: unknown;
	readonly loading: boolean;
	/** `streaming` while parts of an `@defer` or `@stream` result are coming. */
	readonly dataState: DataState;
}

/** What `data` holds: nothing, a part of the result, or the whole of it. */
export type DataState = 'empty' | 'streaming' | 'complete';

export type SetQueryState = Dispatch<SetStateAction<QueryState>>;

/**
 * Runs the request once, from an effect, never during a render: the
 * cleanup aborts it and its refetches, so an unmount, a change of variables
 * or StrictMode's second run never leaves a request behind. What an abort
 * rejects with is not an error to show.
 */
export function startQuery(
	request: QueryRequest,
	setState: SetQueryState,
): () => void {
	const controller = new AbortController();
	if (!request.skip) {
		const { signal } = controller;
		const call = queryOnce(request, signal, request.fetchPolicy, setState);
		settle(request, call, signal, setState).catch(() => {});
	}
	return () => {
		controller.abort();
		for (const refetch of request.refetches) refetch.abort();
		request.refetches.clear();
	};
}

/**
 * The request again, from the network: `no-cache` stays `no-cache`, any
 * other policy is `network-only`. It rejects as `client.query` does. On a
 * request that is disposed (a `refetch` kept from an earlier render), it
 * rejects at once with an `AbortError`; while `skip` is true, with an `Error`:
 * both send and set nothing.
 */
export function refetchQuery(
	request: QueryRequest,
	setState: SetQueryState,
): Promise<unknown> {
	if (request.disposed)
		return Promise.reject(new DOMException(disposedMessage, 'AbortError'));
	if (request.skip) return Promise.reject(new Error(skipRefetch));
	const controller = new AbortController();
	request.refetches.add(controller);
	setState((state) => ({ ...stateFor(state, request), loading: true }));
	const policy =
		request.fetchPolicy === 'no-cache' ? 'no-cache' : 'network-only';
	const call = queryOnce(
		request,
		controller.signal,
		policy,
		setState,
		request.answered,
	);
	return settle(request, call, controller.signal, setState).finally(() =>
		request.refetches.delete(controller),
	);
}

/** The state held for this request, else the state of a request not answered yet. */
export function stateFor(
	state: QueryState,
	request: QueryRequest,
	loading = false,
): QueryState {
	if (state.request === request) return state;
	return {
		request,
		data: undefined,
		error: undefined,
		loading,
		dataState: 'empty',
	};
}

function queryOnce(
	request: QueryRequest,
	signal: AbortSignal,
	fetchPolicy: FetchPolicy | undefined,
	setState: SetQueryState,
	quiet = false,
): Promise<unknown> {
	const { client, document, variables, headers } = request;
	const incremental = isIncrementalDocument(document);
	// A quiet read shows the whole result it replaces until the new one is
	// whole, so its parts are not written to the cache either (the watcher
	// would show new fields beside old deferred ones): the last state is.
	const holdWrites =
		quiet &&
		incremental &&
		client.cache !== undefined &&
		fetchPolicy !== 'no-cache';
	const policy = holdWrites ? ('no-cache' as const) : fetchPolicy;
	const options: QueryOptions = {
		signal,
		...(headers !== undefined && { headers }),
		...(policy !== undefined && { fetchPolicy: policy }),
	};
	if (!incremental) return client.query(document, variables as never, options);
	return showStates(
		request,
		signal,
		setState,
		() => client.query(document, variables as never, options),
		quiet,
		holdWrites,
	);
}

/** A document that selects `@defer` or `@stream`; one that holds no operation is left to `query`. */
function isIncrementalDocument(document: QueryRequest['document']): boolean {
	try {
		return isIncremental(operationOf(document));
	} catch {
		return false;
	}
}

/**
 * Each state shown as its part arrives, `streaming` while more are coming
 * and the request loading until the last; resolves with the last state's
 * data, rejects with the `ApiError` of the errors received, as `query`
 * would. A `quiet` read (a refetch over a whole result) shows only the last
 * state; with `writeLast`, that state is what the cache is written with.
 */
async function showStates(
	request: QueryRequest,
	signal: AbortSignal,
	setState: SetQueryState,
	states: () => AsyncIterable<{
		data: unknown;
		errors: readonly ApiErrorEntry[];
		dataState: 'streaming' | 'complete';
	}>,
	quiet: boolean,
	writeLast = false,
): Promise<unknown> {
	let last: { data: unknown; errors: readonly ApiErrorEntry[] } | undefined;
	for await (const state of states()) {
		last = state;
		if (signal.aborted || request.disposed) continue;
		if (quiet && state.dataState === 'streaming') continue;
		const complete = state.dataState === 'complete';
		if (complete) request.answered = true;
		setState({
			request,
			data: state.data,
			error:
				state.errors.length > 0
					? new ApiError(state.errors, state.data, 200)
					: undefined,
			loading: !complete,
			dataState: state.dataState,
		});
	}
	if (last && last.errors.length > 0)
		throw new ApiError(last.errors, last.data, 200);
	if (
		writeLast &&
		last &&
		!signal.aborted &&
		!request.disposed &&
		request.client.cache
	)
		writeToCache(
			request.client.cache,
			request.document,
			request.variables,
			last.data,
		);
	return last?.data;
}

/**
 * The answer recorded, unless the call was aborted or the request is
 * disposed; the promise settles as the call did.
 */
async function settle(
	request: QueryRequest,
	call: Promise<unknown>,
	signal: AbortSignal,
	setState: SetQueryState,
): Promise<unknown> {
	try {
		const data = await call;
		if (!signal.aborted && !request.disposed) {
			request.answered = true;
			setState({
				request,
				data,
				error: undefined,
				loading: false,
				dataState: 'complete',
			});
		}
		return data;
	} catch (error) {
		if (!signal.aborted && !request.disposed)
			setState((state) => ({
				...stateFor(state, request),
				error,
				loading: false,
			}));
		throw error;
	}
}
