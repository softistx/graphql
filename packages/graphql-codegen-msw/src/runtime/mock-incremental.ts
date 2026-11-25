import * as graphqlJs from 'graphql';
import {
	type ExecutionResult,
	type GraphQLFieldResolver,
	type GraphQLSchema,
	Kind,
	parse,
	visit,
} from 'graphql';

/** One part of an incremental answer, as graphql 17 builds it: `hasNext` on every part. */
export interface IncrementalPart {
	readonly hasNext: boolean;
	readonly [key: string]: unknown;
}

/** What `experimentalExecuteIncrementally` returns for an operation with `@defer` or `@stream`. */
export interface IncrementalOutcome {
	readonly initialResult: IncrementalPart;
	readonly subsequentResults: AsyncIterable<IncrementalPart>;
}

/** What an incremental executor is given: the request, and the data the resolver answered. */
export interface IncrementalInput {
	readonly query: string;
	readonly variables: Record<string, unknown>;
	readonly operationName: string;
	/** The `data` of the resolver's own answer, keyed by response key. */
	readonly rootValue: Record<string, unknown>;
	readonly request: Request;
}

/**
 * Splits the resolver's answer into parts: graphql 17's
 * `experimentalExecuteIncrementally` result, or a plain `ExecutionResult`
 * (answered as one JSON body).
 */
export type IncrementalExecutor = (
	input: IncrementalInput,
) =>
	| IncrementalOutcome
	| ExecutionResult
	| Promise<IncrementalOutcome | ExecutionResult>;

/** A handler's incremental delivery. */
export interface IncrementalOptions {
	/**
	 * What splits the answer into parts: `incrementalExecutorOf(schema)`, or
	 * your own. Without it (`undefined`, as `incrementalExecutorOf` gives
	 * under graphql 16) the handler answers one JSON body.
	 */
	readonly execute?: IncrementalExecutor | undefined;
	/** Milliseconds before each part after the first, to see the loading states. Default 0. */
	readonly delay?: number;
}

const TYPE = 'multipart/mixed; boundary="-"';
const PART = 'content-type: application/json; charset=utf-8';

type ExecuteIncrementally = (args: {
	schema: GraphQLSchema;
	document: ReturnType<typeof parse>;
	rootValue: unknown;
	variableValues: Record<string, unknown>;
	operationName: string;
	fieldResolver: GraphQLFieldResolver<unknown, unknown>;
}) =>
	| IncrementalOutcome
	| ExecutionResult
	| Promise<IncrementalOutcome | ExecutionResult>;

/** A field reads its response key from its source: the resolver's data, aliases included. */
const byResponseKey: GraphQLFieldResolver<unknown, unknown> = (
	source,
	_args,
	_context,
	info,
) => (source as Record<string, unknown> | null)?.[String(info.path.key)];

/**
 * An executor running the operation against `schema` with graphql 17's
 * `experimentalExecuteIncrementally`, each field read from the data the
 * resolver answered (give it `__typename` for an interface or a union), or
 * `undefined` when the installed `graphql` is 16, which has none: the
 * handler then answers JSON.
 */
export function incrementalExecutorOf(
	schema: GraphQLSchema,
): IncrementalExecutor | undefined {
	const run = (graphqlJs as { experimentalExecuteIncrementally?: unknown })
		.experimentalExecuteIncrementally as ExecuteIncrementally | undefined;
	if (typeof run !== 'function') return undefined;
	return ({ query, variables, operationName, rootValue }) =>
		run({
			schema,
			document: parse(query),
			rootValue,
			variableValues: variables,
			operationName,
			fieldResolver: byResponseKey,
		});
}

/** Whether the request accepts `multipart/mixed`. */
function acceptsMultipart(request: Request): boolean {
	return (request.headers.get('accept') ?? '').includes('multipart/mixed');
}

/** Whether the query selects `@defer` or `@stream`, anywhere. */
function isIncremental(query: string): boolean {
	let found = false;
	try {
		visit(parse(query), {
			[Kind.DIRECTIVE](node) {
				if (node.name.value === 'defer' || node.name.value === 'stream')
					found = true;
			},
		});
	} catch {
		return false;
	}
	return found;
}

/**
 * The incremental answer to a request whose operation selects `@defer` or
 * `@stream` and that accepts `multipart/mixed`, built from the data of the
 * resolver's JSON `answer`; `undefined` (the JSON `answer` stands) for any
 * other request, an answer with errors or no data, no executor, or an
 * executor that answers without parts.
 */
export async function incrementalAnswer(
	answer: unknown,
	info: {
		query: string;
		operationName: string;
		variables: unknown;
		request: Request;
	},
	options: IncrementalOptions | undefined,
): Promise<Response | undefined> {
	const execute = options?.execute;
	if (
		!execute ||
		!(answer instanceof Response) ||
		!acceptsMultipart(info.request) ||
		!isIncremental(info.query)
	)
		return undefined;
	const rootValue = await dataOf(answer);
	if (!rootValue) return undefined;
	const outcome = await execute({
		query: info.query,
		variables: (info.variables ?? {}) as Record<string, unknown>,
		operationName: info.operationName,
		rootValue,
		request: info.request,
	});
	if (!('initialResult' in outcome)) return undefined;
	const headers = new Headers(answer.headers);
	headers.set('content-type', TYPE);
	headers.delete('content-length');
	return new Response(
		multipart(outcome, options?.delay ?? 0, info.request.signal),
		{ status: 200, headers },
	);
}

/** The `data` of a JSON answer without `errors`, or `undefined`. */
async function dataOf(
	answer: Response,
): Promise<Record<string, unknown> | undefined> {
	try {
		const body = (await answer.clone().json()) as {
			data?: unknown;
			errors?: unknown;
		};
		if (body.errors !== undefined) return undefined;
		return typeof body.data === 'object' && body.data !== null
			? (body.data as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}

/** The multipart body: each part written as soon as it is made, `delay` ms apart. */
function multipart(
	{ initialResult, subsequentResults }: IncrementalOutcome,
	delay: number,
	signal: AbortSignal,
): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	const iterator = subsequentResults[Symbol.asyncIterator]();
	const write = (part: IncrementalPart) =>
		encoder.encode(`\r\n${PART}\r\n\r\n${JSON.stringify(part)}\r\n---`);
	let started = false;
	let cancelled = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let wake: (() => void) | undefined;
	let onAbort: (() => void) | undefined;
	const stop = () => {
		if (cancelled) return;
		cancelled = true;
		clearTimeout(timer);
		wake?.();
		if (onAbort) signal.removeEventListener('abort', onAbort);
		return iterator.return?.();
	};
	const pause = () =>
		delay > 0
			? new Promise<void>((resolve) => {
					wake = resolve;
					timer = setTimeout(resolve, delay);
				})
			: undefined;
	return new ReadableStream<Uint8Array>({
		start(controller) {
			// An abort ends the stream with the abort's reason, so a pending
			// read settles; an iterator that fails to return is not reported.
			onAbort = () => {
				void Promise.resolve(stop())
					.catch(() => {})
					.then(() => {
						try {
							controller.error(signal.reason);
						} catch {
							// Already closed or errored.
						}
					});
			};
			if (signal.aborted) onAbort();
			else signal.addEventListener('abort', onAbort, { once: true });
		},
		async pull(controller) {
			if (cancelled) return;
			if (!started) {
				started = true;
				controller.enqueue(encoder.encode('\r\n---'));
				controller.enqueue(write(initialResult));
				if (initialResult.hasNext) return;
			} else {
				await pause();
				if (cancelled) return;
				const next = await iterator.next();
				if (cancelled) return;
				if (!next.done) {
					controller.enqueue(write(next.value));
					if (next.value.hasNext) return;
				}
			}
			controller.enqueue(encoder.encode('--\r\n'));
			if (onAbort) signal.removeEventListener('abort', onAbort);
			controller.close();
		},
		async cancel() {
			await stop();
		},
	});
}
