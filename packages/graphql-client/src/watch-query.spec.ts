import { describe, expect, test } from 'bun:test';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { parse } from 'graphql';
import { createGraphQLClient } from './client';
import { ApiError, ApiStatusError } from './errors';
import type { IncrementalResult } from './incremental/result';

type Data = { user: { id: string; name?: string } };
type NoVariables = Record<string, never>;
const DeferredQuery = parse(
	'query User { user { id ... @defer { name } } }',
) as TypedDocumentNode<Data, NoVariables>;
const PlainQuery = parse('query Plain { user { id } }') as TypedDocumentNode<
	{ user: { id: string } },
	NoVariables
>;
const ByIdQuery = parse(
	'query ById($id: ID!) { user(id: $id) { id } }',
) as TypedDocumentNode<{ user: { id: string } }, { id: string }>;

const type = 'multipart/mixed; boundary="-"; deferSpec=20220824';
const encoder = new TextEncoder();
const part = (value: unknown) =>
	`\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(value)}\r\n---`;
const first = {
	data: { user: { id: '1' } },
	pending: [{ id: '0', path: ['user'] }],
	hasNext: true,
};
const second = {
	incremental: [{ id: '0', data: { name: 'Ada' } }],
	completed: [{ id: '0' }],
	hasNext: false,
};

/** A multipart response fed by hand. */
function live(signal?: AbortSignal) {
	const state = { cancelled: false };
	let controller!: ReadableStreamDefaultController<Uint8Array>;
	const body = new ReadableStream<Uint8Array>({
		start(c) {
			controller = c;
		},
		cancel() {
			state.cancelled = true;
		},
	});
	signal?.addEventListener('abort', () => {
		if (!state.cancelled) controller.error(signal.reason);
	});
	return {
		state,
		response: new Response(body, { headers: { 'content-type': type } }),
		write: (text: string) => controller.enqueue(encoder.encode(text)),
		close: () => controller.close(),
	};
}

/** A fetch recording each request and answering with `answer`. */
function server(answer: (count: number, signal: AbortSignal) => Response) {
	const sent: { body: Record<string, unknown>; signal: AbortSignal }[] = [];
	const fetch = async (request: Request) => {
		sent.push({
			body: (await request.json()) as Record<string, unknown>,
			signal: request.signal,
		});
		return answer(sent.length, request.signal);
	};
	return { fetch, sent };
}

const clientOf = (api: ReturnType<typeof server>) =>
	createGraphQLClient({ url: 'https://api.test/graphql', fetch: api.fetch });

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('a deferred query', () => {
	test('emits a streaming state, then the complete one, then completes', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const states: IncrementalResult<Data>[] = [];
		let completed = 0;
		expect(watched.getCurrentResult()).toBeUndefined();
		watched.subscribe({
			next: (state) => states.push(state),
			complete: () => completed++,
		});
		feed.write(`---${part(first)}`);
		await tick();
		expect(states.map((s) => s.dataState)).toEqual(['streaming']);
		expect(watched.getCurrentResult()?.data).toEqual({ user: { id: '1' } });
		feed.write(part(second));
		feed.write('--\r\n');
		feed.close();
		await tick();
		expect(states.map((s) => s.dataState)).toEqual(['streaming', 'complete']);
		expect(states[1]?.data).toEqual({ user: { id: '1', name: 'Ada' } });
		expect(watched.getCurrentResult()).toEqual(states[1]);
		expect(completed).toBe(1);
	});
});

describe('a plain query', () => {
	test('emits once, complete, then completes; a function is a next', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const watched = clientOf(api).watchQuery(PlainQuery);
		const states: IncrementalResult<{ user: { id: string } }>[] = [];
		let completed = false;
		watched.subscribe({
			next: (s) => states.push(s),
			complete: () => {
				completed = true;
			},
		});
		await tick();
		expect(states).toEqual([
			{ data: { user: { id: '1' } }, errors: [], dataState: 'complete' },
		]);
		expect(completed).toBe(true);
		const seen: unknown[] = [];
		watched.subscribe((s) => seen.push(s));
		await tick();
		expect(seen).toHaveLength(1);
		expect(api.sent).toHaveLength(1);
	});

	test('sends nothing until the first subscriber', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const watched = clientOf(api).watchQuery(PlainQuery);
		await tick();
		expect(api.sent).toHaveLength(0);
		watched.subscribe(() => {});
		await tick();
		expect(api.sent).toHaveLength(1);
	});
});

describe('subscribers', () => {
	test('share one request, a late one getting the current state', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const a: string[] = [];
		const b: string[] = [];
		watched.subscribe((s) => a.push(s.dataState));
		feed.write(`---${part(first)}`);
		await tick();
		watched.subscribe((s) => b.push(s.dataState));
		feed.write(part(second));
		feed.write('--\r\n');
		feed.close();
		await tick();
		expect(api.sent).toHaveLength(1);
		expect(a).toEqual(['streaming', 'complete']);
		expect(b).toEqual(['streaming', 'complete']);
	});

	test('the last unsubscribe aborts the request, not an earlier one', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const one = watched.subscribe(() => {});
		const two = watched.subscribe(() => {});
		feed.write(`---${part(first)}`);
		await tick();
		one.unsubscribe();
		await tick();
		expect(api.sent[0]?.signal.aborted).toBe(false);
		two.unsubscribe();
		await tick();
		expect(api.sent[0]?.signal.aborted).toBe(true);
	});

	test('a signal aborts the request and reaches error', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const controller = new AbortController();
		const watched = clientOf(api).watchQuery(DeferredQuery, undefined, {
			signal: controller.signal,
		});
		const errors: unknown[] = [];
		watched.subscribe({ error: (e) => errors.push(e) });
		feed.write(`---${part(first)}`);
		await tick();
		controller.abort(new Error('stop'));
		await tick();
		expect(api.sent[0]?.signal.aborted).toBe(true);
		expect((errors[0] as Error).message).toBe('stop');
	});
});

describe('refetch', () => {
	test('sends the request again with merged variables and emits its states', async () => {
		let n = 0;
		const api = server(() =>
			Response.json({ data: { user: { id: String(++n) } } }),
		);
		const watched = clientOf(api).watchQuery(ByIdQuery, { id: 'a' });
		const ids: string[] = [];
		watched.subscribe((s) => ids.push(s.data.user.id));
		await tick();
		watched.subscribe((s) => ids.push(`late${s.data.user.id}`));
		const result = await watched.refetch({ id: 'b' });
		expect(result?.data.user.id).toBe('2');
		expect(ids).toEqual(['1', 'late1', '2', 'late2']);
		expect(
			api.sent.map((s) => (s.body['variables'] as { id: string }).id),
		).toEqual(['a', 'b']);
		expect(watched.getCurrentResult()?.data.user.id).toBe('2');
	});
});

describe('errors', () => {
	test('a GraphQL error answer reaches error as query throws it', async () => {
		const api = server(() =>
			Response.json({ data: null, errors: [{ message: 'nope' }] }),
		);
		const watched = clientOf(api).watchQuery(PlainQuery);
		const errors: unknown[] = [];
		const states: unknown[] = [];
		watched.subscribe({
			next: (s) => states.push(s),
			error: (e) => errors.push(e),
		});
		await tick();
		expect(states).toEqual([]);
		expect(errors[0]).toBeInstanceOf(ApiError);
		expect((errors[0] as ApiError).errors[0]?.message).toBe('nope');
	});

	test('a transport failure reaches error, and refetch rejects with it', async () => {
		const api = server(() => new Response('down', { status: 503 }));
		const watched = clientOf(api).watchQuery(PlainQuery);
		const errors: unknown[] = [];
		watched.subscribe({ error: (e) => errors.push(e) });
		await tick();
		expect(errors).toHaveLength(1);
		await expect(watched.refetch()).rejects.toBeInstanceOf(ApiStatusError);
	});
});

describe('getCurrentResult', () => {
	test('is undefined before the first part and the last state after', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const watched = clientOf(api).watchQuery(PlainQuery);
		expect(watched.getCurrentResult()).toBeUndefined();
		watched.subscribe(() => {});
		await tick();
		expect(watched.getCurrentResult()?.dataState).toBe('complete');
	});
});
