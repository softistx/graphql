import type { Batcher } from './batch';
import { cachedOperation } from './cache/typename';
import type { GraphQLCache } from './cache/types';
import type { Deduplicator } from './dedupe';
import { type GraphQLDocument, type Operation, operationOf } from './document';
import { ApiError } from './errors';
import { queryThrough } from './fetch-policy';
import { isIncremental } from './incremental/detect';
import type { IncrementalFlights } from './incremental/flights';
import { finalOf, incrementalStates } from './incremental/query';
import type { Snapshot } from './incremental/result';
import { dedupeKey } from './keys';
import type { QueryOptions, QueryRetry } from './options';
import { checkPersistable } from './persisted';
import { writeToCache } from './report';
import { type Sending, send, type Transport } from './send';
import type { OnFailure } from './subscribe';

/** Any operation's document: its variables' type is contravariant. */
export type AnyDocument = GraphQLDocument<unknown, never>;

/** What every call of one client shares: data, and the objects holding its state. */
export interface ClientContext {
	readonly transport: Transport;
	readonly retry: QueryRetry | undefined;
	readonly dedupe: boolean;
	readonly flights: Deduplicator;
	readonly incrementalFlights: IncrementalFlights;
	readonly batcher: Batcher | undefined;
	readonly cache: GraphQLCache | undefined;
	readonly onFailure: OnFailure;
}

/** Which call takes which kind of operation, as its refusal names it. */
const callers = {
	query: 'query()',
	mutation: 'mutate()',
	subscription: 'subscribe()',
} as const;

export const executeSubscription =
	'execute() was given a subscription: use subscribe()';

/** What `execute` runs a document as: its operation, a subscription refused. */
export function executedKind(document: AnyDocument): 'query' | 'mutation' {
	const { kind } = operationOf(document);
	if (kind === 'subscription') throw new TypeError(executeSubscription);
	return kind;
}

/** A query or a mutation, its failure through the hook before the caller gets it. */
export async function run(
	context: ClientContext,
	document: AnyDocument,
	expected: 'query' | 'mutation',
	variables: unknown,
	call: QueryOptions = {},
): Promise<unknown> {
	const { transport, cache } = context;
	const operation = operationFor(document, expected, transport, cache);
	try {
		if (expected === 'query' && isIncremental(operation))
			return await finalOf(
				incrementalStates(context, document, operation, variables, call),
			);
		if (expected === 'query')
			return await plainQuery(context, document, operation, variables, call);
		const data = await send(transport, operation, variables, {
			call,
			retry: false,
			signal: call.signal,
		});
		if (cache) writeToCache(cache, document, variables, data);
		return data;
	} catch (error) {
		await context.onFailure(error);
		throw error;
	}
}

/** A query without `@defer` or `@stream`: the cache, then the network. */
function plainQuery(
	context: ClientContext,
	document: AnyDocument,
	operation: Operation,
	variables: unknown,
	call: QueryOptions,
): Promise<unknown> {
	return queryThrough(
		context.cache,
		{
			document,
			variables,
			operationName: operation.operationName,
			signal: call.signal,
		},
		call.fetchPolicy,
		() => sendQuery(context, operation, variables, call),
	);
}

/** A query: shared with identical ones in flight, then batched. */
function sendQuery(
	{ transport, retry: clientRetry, dedupe, flights, batcher }: ClientContext,
	operation: Operation,
	variables: unknown,
	call: QueryOptions,
): Promise<unknown> {
	const retry = call.retry ?? clientRetry;
	const go = (signal: AbortSignal | undefined) => {
		const sending: Sending = { call, retry, signal };
		return batcher && !call.onResponse
			? batcher.run(operation, variables, sending)
			: send(transport, operation, variables, sending);
	};
	// Its hook is its own: a shared request would answer one caller's.
	if (!dedupe || call.onResponse) return go(call.signal);
	return flights.run(
		dedupeKey(operation, variables, call, retry),
		call.signal,
		go,
	);
}

/**
 * The document's operation as it is sent: refused before anything is sent
 * when it is not `expected`, and with a cache, `__typename` added.
 */
export function operationFor(
	document: AnyDocument,
	expected: Operation['kind'],
	transport: Transport,
	cache: GraphQLCache | undefined,
): Operation {
	const operation = operationOf(document);
	if (operation.kind !== expected)
		throw new TypeError(`${callers[expected]} was given a ${operation.kind}`);
	checkPersistable(operation, transport.persisted);
	return cache ? cachedOperation(operation, transport.persisted) : operation;
}

/**
 * Each state of a query as its parts arrive (`queryIncremental`). The
 * client's hook runs once on a failure, before the caller gets it: on the
 * first state holding a 401, the stream going on, or on what the call
 * throws. A document with no `@defer` or `@stream` takes the regular path
 * (batching, deduplication, normal `accept`) and yields its one state.
 */
export async function* incrementalQuery(
	context: ClientContext,
	document: AnyDocument,
	variables: unknown,
	call: QueryOptions = {},
): AsyncGenerator<Snapshot, void, undefined> {
	const { transport, cache } = context;
	let notified = false;
	try {
		const operation = operationFor(document, 'query', transport, cache);
		if (!isIncremental(operation)) {
			try {
				const data = await plainQuery(
					context,
					document,
					operation,
					variables,
					call,
				);
				yield { data, errors: [], hasNext: false };
			} catch (error) {
				// Errors are states here, as for a part: only a 401 reaches the hook.
				if (!(error instanceof ApiError)) throw error;
				if (error.status === 401) {
					notified = true;
					await context.onFailure(error);
				}
				yield { data: error.data, errors: error.errors, hasNext: false };
			}
			return;
		}
		for await (const state of incrementalStates(
			context,
			document,
			operation,
			variables,
			call,
		)) {
			if (!notified && state.errors.length > 0) {
				const refusal = new ApiError(state.errors, state.data, 200);
				if (refusal.status === 401) {
					notified = true;
					await context.onFailure(refusal);
				}
			}
			yield state;
		}
	} catch (error) {
		if (!notified) await context.onFailure(error);
		throw error;
	}
}
