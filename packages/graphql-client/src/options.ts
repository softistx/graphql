import type { HttpClient, HttpClientOptions, RetryOptions } from '@nxgt/httpyz';
import type { BatchOptions } from './batch';
import type { GraphQLCache } from './cache/types';
import type { GraphQLDocument } from './document';
import type { ApiError, ApiStatusError } from './errors';
import type { FetchPolicy } from './fetch-policy';
import type { QueryCall } from './incremental/result';
import type { PersistedQueries } from './persisted';
import type { ObservableQuery } from './watch-query';

/** A query's retries: always over POST, which is how GraphQL is sent. */
export type QueryRetry = number | Omit<RetryOptions, 'methods'> | false;

interface CommonOptions {
	/**
	 * Runs when the API answers 401: the HTTP status, after httpyz's
	 * `auth.refresh` was tried and did not save the call, or a GraphQL error's
	 * `extensions.http.status` on any HTTP status, for which no refresh is
	 * tried. What it throws, such as a redirect, is what the caller gets;
	 * when it returns, the caller gets the `ApiError` or `ApiStatusError`.
	 * It runs once per caller, deduplicated callers included.
	 */
	onUnauthenticated?: (
		error: ApiError | ApiStatusError,
	) => void | Promise<void>;
	/** Retries of a query. A mutation is never sent twice. Default: none. */
	retry?: QueryRetry;
	/** Identical queries in flight share one request. Default: `true`. */
	dedupe?: boolean;
	/**
	 * Operations named by a hash instead of their text: the client preset's
	 * `persistedDocuments` hash (`documentId`), or Automatic Persisted Queries
	 * (`apq`). The server must accept them. Default: `false`.
	 */
	persisted?: PersistedQueries;
	/**
	 * Queries issued together posted as one JSON array; a mutation is always
	 * sent alone. The server must accept batches. Default: `false`.
	 */
	batch?: false | BatchOptions;
	/**
	 * A normalized cache, `normalizedCache()`: every query's and mutation's
	 * result is written to it, and `cache-first` queries are served from it.
	 * The client then adds `__typename` to each selection set it sends. For
	 * a browser: on a server, where one client serves one request, leave it
	 * off. Default: none.
	 *
	 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
	 */
	cache?: GraphQLCache;
}

/** A client of its own: the endpoint's URL, and `@nxgt/httpyz`'s options. */
export interface UrlClientOptions
	extends CommonOptions,
		Omit<HttpClientOptions, 'baseUrl' | 'retry'> {
	/** The GraphQL endpoint: `https://api.example.com/graphql`. */
	url: string | URL;
	http?: never;
	path?: never;
}

/** Over an `@nxgt/httpyz` client the application already has. */
export interface HttpClientBasedOptions extends CommonOptions {
	http: HttpClient;
	/** The endpoint's path under the client's `baseUrl`. Default: `/graphql`. */
	path?: string;
	url?: never;
}

export type GraphQLClientOptions = UrlClientOptions | HttpClientBasedOptions;

/** What a call may add. */
export interface CallOptions {
	/** Aborts the call: it rejects with the signal's reason. */
	signal?: AbortSignal;
	/** Over the client's headers, for this call. */
	headers?: HeadersInit;
	/** This call's timeout in milliseconds, instead of the client's. */
	timeout?: number;
	/**
	 * Called with the HTTP `Response` of this call, headers and status
	 * readable, before the result is read: for an answered call, an error
	 * included (`Retry-After` of a throttled one), and not when nothing was
	 * answered (a network failure, a timeout, a cache hit). The body is
	 * already read: use `data`, not `response.json()`. A call that sets it
	 * is sent on its own: never shared with an identical query in flight,
	 * never batched. With retries it runs once, with the final response, not
	 * once per attempt. With `apq`, it also runs for the answer that asked for
	 * the text. An error it throws rejects the call.
	 */
	onResponse?: (response: Response) => void;
}

export interface QueryOptions extends CallOptions {
	/** This query's retries, instead of the client's. */
	retry?: QueryRetry;
	/**
	 * Where the result comes from: the cache, the network, or both. Default:
	 * `cache-first` with a cache; without one, the network, and `cache-only`
	 * throws.
	 *
	 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
	 */
	fetchPolicy?: FetchPolicy;
}

/** What a subscription may add. */
export interface SubscribeOptions {
	/** Ends the subscription: the loop reading it rejects with the signal's reason. */
	signal?: AbortSignal;
	/** Over the client's headers, for this subscription. */
	headers?: HeadersInit;
	/**
	 * Called once the server accepted the connection (once per connection): its
	 * response is a 2xx, before any event is read, so on a quiet stream too. It is not called for
	 * a refused connection. An error it throws is logged, never thrown, and
	 * does not end the subscription.
	 */
	onOpen?: () => void;
}

/**
 * A subscription's results, read once with `for await`. It connects when the
 * loop starts, and its connection closes whichever way the loop ends.
 */
export interface Subscription<TResult> extends AsyncIterable<TResult> {
	/** Ends it: the connection closes, and the loop reading it ends. */
	close(): void;
}

/** The variables, optional when the operation requires none. */
export type VariablesArgs<TVariables, TOptions> =
	Record<string, never> extends TVariables
		? [variables?: TVariables, options?: TOptions]
		: [variables: TVariables, options?: TOptions];

/**
 * A client. `TCache` is what `client.cache` holds: `createGraphQLClient`
 * types it `GraphQLCache` when it was given a `cache` and `undefined` when it
 * was given none. `GraphQLClient` alone, for a parameter or a provider, takes
 * either.
 */
export interface GraphQLClient<
	TCache extends GraphQLCache | undefined = GraphQLCache | undefined,
> {
	/**
	 * Runs a query. Awaited, it resolves with its `data`; any GraphQL error
	 * throws. Iterated (`for await`), it yields each state as the parts of a
	 * `@defer` or `@stream` arrive, merged into one `data`: `dataState` is
	 * `'streaming'` (`data` may lack deferred fields) until the last state, which is
	 * `'complete'`. Errors of a part are in the state's `errors`, not thrown;
	 * a failure of the request (HTTP, network, a first part without data)
	 * throws. The request is sent once, whichever way it is consumed, and
	 * a `break` closes the request unless the call is already
	 * awaited (an await started after it rejects with `AbortError`), and a
	 * `signal` always aborts it, both consumers rejecting with `AbortError`. A document without either directive yields one
	 * `'complete'` state. With a cache, `fetchPolicy` says whether the cache
	 * answers it.
	 */
	query<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		// NoInfer: the document alone sets the variables' type, so an extra key is refused.
		...args: VariablesArgs<NoInfer<TVariables>, QueryOptions>
	): QueryCall<TResult>;
	/**
	 * An observable query, for showing each part of a `@defer` or `@stream`
	 * query as it arrives without a `for await` loop: `subscribe` a callback
	 * (or `{ next, error, complete }`) and render each state. Nothing is sent
	 * until the first `subscribe`; every subscriber shares the one request, the
	 * last `unsubscribe` (or the `signal`) aborts it, and its errors are
	 * `query`'s. A plain query emits one `'complete'` state. `refetch` runs it
	 * again, `getCurrentResult` reads the last state.
	 */
	watchQuery<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		// NoInfer: the document alone sets the variables' type, so an extra key is refused.
		...args: VariablesArgs<NoInfer<TVariables>, QueryOptions>
	): ObservableQuery<TResult, TVariables>;
	/**
	 * Runs a mutation and returns its `data`; any GraphQL error throws. It is
	 * never retried. With a cache, the entities it returns are written to it.
	 */
	mutate<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		...args: VariablesArgs<NoInfer<TVariables>, CallOptions>
	): Promise<TResult>;
	/**
	 * Runs a query or a mutation, whichever the document holds, as `query` or
	 * `mutate` would, errors included: for code that forwards any document.
	 * The document's types do not say which it holds, so the options are what
	 * both take. A subscription rejects with a `TypeError`: use `subscribe`.
	 */
	execute<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		...args: VariablesArgs<NoInfer<TVariables>, CallOptions>
	): Promise<TResult>;
	/**
	 * Subscribes over server-sent events and yields each result's `data`; any
	 * GraphQL error throws and ends it. It connects on the first iteration,
	 * and is never retried, reconnected, deduplicated or batched.
	 */
	subscribe<TResult, TVariables>(
		document: GraphQLDocument<TResult, TVariables>,
		...args: VariablesArgs<NoInfer<TVariables>, SubscribeOptions>
	): Subscription<TResult>;
	/** The transport, for what is not GraphQL. */
	readonly http: HttpClient;
	/**
	 * The cache given as `cache`, for reads, writes, evictions and watches;
	 * `undefined` for a client created without one.
	 *
	 * @deprecated Use @softistx/riva-graphql's query() and normalized() instead; removed in the next major. See docs/guide/migrate-to-riva.md.
	 */
	readonly cache: TCache;
}
