import type { Operation } from '../document';
import { ApiError, ApiUnavailableError } from '../errors';
import {
	bodyOf,
	isPersistedQueryNotFound,
	type OperationBody,
	withQuery,
} from '../persisted';
import { dataOf, statusTextOf, transportError } from '../response';
import { type Capture, post, type Sending, type Transport } from '../send';
import { initial, merge, snapshotOf } from './merge';
import { boundaryOf, readParts } from './multipart';
import type { Snapshot } from './result';

/**
 * An operation posted asking for `multipart/mixed`, and each state the
 * parts merge into, in order, the last one with `hasNext: false`. A server
 * answering plain JSON, an error status included, is read as any query's
 * answer: one state. In `apq` mode, a hash the server does not hold yet is
 * posted once more with its text.
 */
export async function* snapshots(
	transport: Transport,
	operation: Operation,
	variables: unknown,
	sending: Sending,
): AsyncGenerator<Snapshot, void, undefined> {
	const body = await bodyOf(operation, variables, transport.persisted);
	let opened: Opened;
	try {
		opened = await open(transport, operation, body, sending);
	} catch (error) {
		if (!isPersistedQueryNotFound(transport.persisted, error)) throw error;
		opened = await open(
			transport,
			operation,
			withQuery(operation, body),
			sending,
		);
	}
	if ('data' in opened) {
		yield { data: opened.data, errors: [], hasNext: false };
		return;
	}
	yield* readStream(opened.response, sending.signal);
}

type Opened = { readonly data: unknown } | { readonly response: Response };

async function open(
	transport: Transport,
	operation: Operation,
	body: OperationBody,
	sending: Sending,
): Promise<Opened> {
	const capture: Capture = {};
	const reply = await post(
		transport,
		body,
		sending,
		operation.operationName,
		capture,
	);
	if (capture.response) return { response: capture.response };
	return { data: dataOf(reply.data, reply.status, statusTextOf(reply)) };
}

async function* readStream(
	response: Response,
	signal: AbortSignal | undefined,
): AsyncGenerator<Snapshot, void, undefined> {
	const boundary = boundaryOf(response.headers.get('content-type'));
	if (!response.body || !boundary)
		throw new ApiUnavailableError('invalid-response', {
			cause: new TypeError(
				'Incremental delivery: a multipart reply has no boundary',
			),
		});
	let state = initial;
	try {
		for await (const part of readParts(response.body, boundary)) {
			if (part.contentType !== undefined && !/json/i.test(part.contentType))
				continue;
			const text = part.body.trim();
			if (text === '') continue;
			const before = state;
			state = merge(state, jsonOf(text));
			// A heartbeat: nothing arrived.
			if (state === before) continue;
			if (state.data == null) throw refusal(state.errors, response.status);
			yield snapshotOf(state);
			if (!state.hasNext) return;
		}
	} catch (error) {
		throw failureOf(error, signal);
	}
	// The body ended with parts still announced: the connection was cut.
	throw new ApiUnavailableError('unreachable');
}

/** The first part holds no data: its errors, as `dataOf` throws them. */
function refusal(errors: Snapshot['errors'], status: number): unknown {
	return errors.length > 0
		? new ApiError(errors, undefined, status)
		: new ApiUnavailableError('invalid-response');
}

function jsonOf(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch (error) {
		throw new ApiUnavailableError('invalid-response', { cause: error });
	}
}

/** What reading the body threw, as this package's errors; the caller's abort wins. */
function failureOf(error: unknown, signal: AbortSignal | undefined): unknown {
	if (signal?.aborted) return signal.reason;
	if (error instanceof ApiError || error instanceof ApiUnavailableError)
		return error;
	const mapped = transportError(error);
	return mapped === error
		? new ApiUnavailableError('unreachable', { cause: error })
		: mapped;
}
