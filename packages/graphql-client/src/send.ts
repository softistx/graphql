import type {
	AnyReply,
	HttpClient,
	Middleware,
	RetryOptions,
} from '@nxgt/httpyz';
import type { Operation } from './document';
import { isMultipart } from './incremental/multipart';
import type { CallOptions, QueryRetry } from './options';
import {
	bodyOf,
	isPersistedQueryNotFound,
	type OperationBody,
	type PersistedQueries,
	withQuery,
} from './persisted';
import { dataOf, statusTextOf, transportError } from './response';

/** Where operations go and how they are named: data only, shared by every call of a client. */
export interface Transport {
	readonly http: HttpClient;
	readonly path: string;
	readonly persisted: PersistedQueries;
}

/** One send: the call's options, its retries (`false` for a mutation), its signal. */
export interface Sending {
	readonly call: CallOptions;
	readonly retry: QueryRetry | undefined;
	readonly signal: AbortSignal | undefined;
}

const accept = 'application/graphql-response+json, application/json';

/** What an operation with `@defer` or `@stream` asks for: the parts first. */
const incrementalAccept =
	'multipart/mixed;deferSpec=20220824, application/graphql-response+json;q=0.9, application/json;q=0.8';

/** Where `post` leaves the answer it did not read: a `multipart/mixed` reply, body unread. */
export interface Capture {
	response?: Response;
}

/**
 * Posts an operation and returns its `data`, or throws the error it stands
 * for. In `apq` mode, a hash the server does not hold yet is sent once more
 * with its text: nothing ran, so a mutation goes too.
 */
export async function send(
	transport: Transport,
	operation: Operation,
	variables: unknown,
	sending: Sending,
): Promise<unknown> {
	const body = await bodyOf(operation, variables, transport.persisted);
	try {
		return await sendBody(transport, operation, body, sending);
	} catch (error) {
		if (!isPersistedQueryNotFound(transport.persisted, error)) throw error;
		return sendBody(transport, operation, withQuery(operation, body), sending);
	}
}

/** APQ's registration alone: the operation's hash and its text. */
export async function register(
	transport: Transport,
	operation: Operation,
	variables: unknown,
	sending: Sending,
): Promise<unknown> {
	const body = await bodyOf(operation, variables, transport.persisted);
	return sendBody(transport, operation, withQuery(operation, body), sending);
}

async function sendBody(
	transport: Transport,
	operation: Operation,
	body: OperationBody,
	sending: Sending,
): Promise<unknown> {
	const reply = await post(transport, body, sending, operation.operationName);
	return dataOf(reply.data, reply.status, statusTextOf(reply));
}

/** One POST of a body, or of a batch's array; the transport's errors mapped. */
export async function post(
	transport: Transport,
	json: OperationBody | readonly OperationBody[],
	{ call, retry, signal }: Sending,
	operationId?: string,
	capture?: Capture,
): Promise<AnyReply> {
	const headers = new Headers(call.headers);
	// Without `group()` a multipart reply cannot be kept: ask for JSON only.
	const streaming = capture !== undefined && canCapture(transport.http);
	if (!headers.has('accept'))
		headers.set('accept', streaming ? incrementalAccept : accept);
	let reply: AnyReply;
	try {
		reply = await (streaming && capture
			? capturing(transport.http, capture)
			: transport.http
		).post(transport.path, {
			json,
			headers,
			...(signal && { signal }),
			...(call.timeout !== undefined && { timeout: call.timeout }),
			...(retry !== undefined && { retry: retrySettings(retry) }),
			...(operationId !== undefined && { operationId }),
		});
	} catch (error) {
		// The caller's own abort wins over what it caused.
		if (signal?.aborted) throw signal.reason;
		throw transportError(error);
	}
	// Outside the try: what the caller's hook throws is not a transport error.
	const { response } = reply as { response?: Response };
	if (call.onResponse && response) call.onResponse(response);
	return reply;
}

/** httpyz retries no POST by default: a query's retries name it. */
function retrySettings(retry: QueryRetry): RetryOptions | false {
	if (retry === false) return false;
	if (typeof retry === 'number') return { attempts: retry, methods: ['post'] };
	return { ...retry, methods: ['post'] };
}

/** Whether the client can make the per-call group `capturing` needs. */
function canCapture(http: HttpClient): boolean {
	return typeof http.group === 'function';
}

/**
 * The client with a middleware of its own, for one call: a 2xx reply
 * labelled `multipart/mixed` is kept in `capture`, its body unread, and the
 * call reads a body-less reply with its status and headers instead; any
 * other reply goes through as it came, so JSON is read as ever.
 */
function capturing(http: HttpClient, capture: Capture): HttpClient {
	const group = http.group();
	const keep: Middleware = async (request, next) => {
		const response = await next(request);
		if (!response.ok || !isMultipart(response.headers.get('content-type')))
			return response;
		capture.response = response;
		return new Response(null, {
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
		});
	};
	group.use(keep);
	return group;
}
