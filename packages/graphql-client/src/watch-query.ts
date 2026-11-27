import { ApiError } from './errors';
import type { IncrementalResult } from './incremental/result';
import type { QueryOptions } from './options';
import { type AnyDocument, type ClientContext, queryCall } from './run';

/** What a watched query calls: each state, a failure, the end. */
export interface QueryObserver<TResult> {
	/** Each state as its parts arrive; a plain query yields one `'complete'` state. */
	next?: (result: IncrementalResult<TResult>) => void;
	/** The failure `client.query` would throw. The query is over. */
	error?: (error: unknown) => void;
	/** The last state was delivered. The query is over. */
	complete?: () => void;
}

/** What `subscribe` returns. */
export interface QuerySubscription {
	/** Stops listening; the last one to leave aborts the request. */
	unsubscribe(): void;
}

/**
 * What `client.watchQuery` returns: a query shown without a `for await`
 * loop. One request, started by the first subscriber and shared by all.
 */
export interface ObservableQuery<TResult, TVariables> {
	/**
	 * Listens to the query, starting its request when it is the first
	 * listener. A listener joining a running request gets the current state
	 * at once, then the following ones, and one joining after the request
	 * ended gets its last state and its end. Listeners stay after the end,
	 * so `refetch` reaches them; once the last one has left, a later
	 * `subscribe` sends the request again.
	 */
	subscribe(
		observer:
			| QueryObserver<TResult>
			| ((result: IncrementalResult<TResult>) => void),
	): QuerySubscription;
	/** The last state received, `undefined` before the first part. */
	getCurrentResult(): IncrementalResult<TResult> | undefined;
	/**
	 * Sends the request again, `variables` merged over the current ones
	 * (they stay for the next runs), the running request aborted. Its states
	 * go to the current listeners, and with none the request still runs, so
	 * `getCurrentResult` follows. Resolves with the last state, rejects with
	 * the failure `client.query` would throw, and resolves `undefined` when
	 * another run or the last `unsubscribe` replaced it.
	 */
	refetch(
		variables?: Partial<TVariables>,
	): Promise<IncrementalResult<TResult> | undefined>;
}

/** The state of a query that is over, with its GraphQL errors: what `query` throws. */
function refusalOf(result: IncrementalResult<unknown>): ApiError | undefined {
	return result.dataState === 'complete' && result.errors.length > 0
		? new ApiError(result.errors, result.data, 200)
		: undefined;
}

/** A listener's own failure is reported, never allowed to stop the others. */
function guarded(call: () => void): void {
	try {
		call();
	} catch (error) {
		queueMicrotask(() => {
			throw error;
		});
	}
}

class WatchedQuery<TResult, TVariables>
	implements ObservableQuery<TResult, TVariables>
{
	readonly #context: ClientContext;
	readonly #document: AnyDocument;
	readonly #options: QueryOptions;
	#variables: unknown;
	readonly #observers = new Set<QueryObserver<TResult>>();
	#current: IncrementalResult<TResult> | undefined;
	/** The run whose states count: a replaced or abandoned run is stale. */
	#running: AbortController | undefined;
	/** How the last run ended; its listeners stay, so `refetch` reaches them. */
	#outcome: 'complete' | { error: unknown } | undefined;

	constructor(
		context: ClientContext,
		document: AnyDocument,
		variables: unknown,
		options: QueryOptions,
	) {
		this.#context = context;
		this.#document = document;
		this.#variables = variables;
		this.#options = options;
	}

	subscribe(
		observer:
			| QueryObserver<TResult>
			| ((result: IncrementalResult<TResult>) => void),
	): QuerySubscription {
		const listener =
			typeof observer === 'function' ? { next: observer } : observer;
		const first = this.#observers.size === 0;
		this.#observers.add(listener);
		if (first) void this.#run().catch(() => {});
		else this.#replay(listener);
		return {
			unsubscribe: () => {
				if (!this.#observers.delete(listener)) return;
				if (this.#observers.size === 0) this.#abandon();
			},
		};
	}

	/** What a listener joining a request already running or ended missed. */
	#replay(listener: QueryObserver<TResult>): void {
		const current = this.#current;
		if (current) guarded(() => listener.next?.(current));
		const outcome = this.#outcome;
		if (outcome === 'complete') guarded(() => listener.complete?.());
		else if (outcome) guarded(() => listener.error?.(outcome.error));
	}

	getCurrentResult(): IncrementalResult<TResult> | undefined {
		return this.#current;
	}

	refetch(
		variables?: Partial<TVariables>,
	): Promise<IncrementalResult<TResult> | undefined> {
		if (variables)
			this.#variables = { ...(this.#variables as object), ...variables };
		return this.#run();
	}

	#abandon(): void {
		const running = this.#running;
		this.#running = undefined;
		running?.abort();
	}

	/** Reads one request to its end, the states going to the listeners. */
	async #run(): Promise<IncrementalResult<TResult> | undefined> {
		this.#running?.abort();
		this.#outcome = undefined;
		const run = new AbortController();
		this.#running = run;
		const { signal } = this.#options;
		const call = queryCall(this.#context, this.#document, this.#variables, {
			...this.#options,
			signal: signal ? AbortSignal.any([signal, run.signal]) : run.signal,
		});
		let last: IncrementalResult<TResult> | undefined;
		try {
			for await (const state of call) {
				// A stale run stops reading, which closes its request.
				if (this.#running !== run) return undefined;
				last = state as IncrementalResult<TResult>;
				this.#current = last;
				const refusal = refusalOf(last);
				if (refusal) throw refusal;
				this.#emit((observer) =>
					observer.next?.(state as IncrementalResult<TResult>),
				);
			}
		} catch (error) {
			if (this.#running !== run) return undefined;
			this.#running = undefined;
			this.#outcome = { error };
			for (const observer of [...this.#observers])
				guarded(() => observer.error?.(error));
			throw error;
		}
		if (this.#running !== run) return undefined;
		this.#running = undefined;
		this.#outcome = 'complete';
		for (const observer of [...this.#observers])
			guarded(() => observer.complete?.());
		return last;
	}

	#emit(call: (observer: QueryObserver<TResult>) => void): void {
		for (const observer of [...this.#observers]) guarded(() => call(observer));
	}
}

/** `client.watchQuery`: the observable over `queryCall`'s request. */
export function watchQuery<TResult, TVariables>(
	context: ClientContext,
	document: AnyDocument,
	variables: unknown,
	options: QueryOptions = {},
): ObservableQuery<TResult, TVariables> {
	return new WatchedQuery<TResult, TVariables>(
		context,
		document,
		variables,
		options,
	);
}
