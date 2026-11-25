import type { Operation } from '../document';
import { ApiError, ApiUnavailableError } from '../errors';
import { cachedAnswer, writesResult } from '../fetch-policy';
import { dedupeKey } from '../keys';
import type { QueryOptions } from '../options';
import { writeToCache } from '../report';
import type { AnyDocument, ClientContext } from '../run';
import type { Snapshot } from './result';
import { snapshots } from './stream';

/**
 * Each state of a query that asks for incremental delivery: the cache's
 * answer first, as the fetch policy says, else the parts merged as they
 * arrive, each written to the cache. Identical queries in flight share
 * one stream. Its errors are not passed to the client's hook: its callers do.
 */
export async function* incrementalStates(
	context: ClientContext,
	document: AnyDocument,
	operation: Operation,
	variables: unknown,
	call: QueryOptions,
): AsyncGenerator<Snapshot, void, undefined> {
	const { transport, cache } = context;
	const request = {
		document,
		variables,
		operationName: operation.operationName,
		signal: call.signal,
	};
	call.signal?.throwIfAborted();
	const cached = cachedAnswer(cache, request, call.fetchPolicy);
	if (cached !== undefined) {
		yield { data: cached, errors: [], hasNext: false };
		return;
	}
	const retry = call.retry ?? context.retry;
	// This caller leaves when it stops reading, whichever way.
	const leaving = new AbortController();
	const signal = call.signal
		? AbortSignal.any([call.signal, leaving.signal])
		: leaving.signal;
	const source = async function* (sent: AbortSignal) {
		for await (const state of snapshots(transport, operation, variables, {
			call,
			retry,
			signal: sent,
		})) {
			if (cache && writesResult(call.fetchPolicy))
				writeToCache(cache, document, variables, state.data);
			yield state;
		}
	};
	try {
		// Its hook is its own: a shared stream would answer one caller's.
		yield* context.dedupe && !call.onResponse
			? context.incrementalFlights.follow(
					dedupeKey(operation, variables, call, retry),
					signal,
					source,
				)
			: source(signal);
	} finally {
		leaving.abort();
	}
}

/** The last state, which holds the whole result; its errors throw as a query's do. */
export async function finalOf(
	states: AsyncIterable<Snapshot>,
): Promise<unknown> {
	let last: Snapshot | undefined;
	for await (const state of states) last = state;
	if (!last) throw new ApiUnavailableError('invalid-response');
	if (last.errors.length > 0) throw new ApiError(last.errors, last.data, 200);
	return last.data;
}
