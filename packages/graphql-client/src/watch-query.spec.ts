import { describe, expect, spyOn, test } from 'bun:test';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { parse } from 'graphql';
import { normalizedCache } from './cache/normalized-cache';
import { createGraphQLClient } from './client';
import { ApiError, ApiStatusError, ApiUnavailableError } from './errors';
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

const plainAnswer = () => Response.json({ data: { user: { id: '1' } } });

describe('a listener that throws', () => {
	test('is logged and leaves the others and the process running', async () => {
		const logged = spyOn(console, 'error').mockImplementation(() => {});
		try {
			const api = server(plainAnswer);
			const watched = clientOf(api).watchQuery(PlainQuery);
			const seen: string[] = [];
			let completed = 0;
			watched.subscribe({
				next: () => {
					throw new Error('boom');
				},
				complete: () => {
					throw new Error('boom again');
				},
			});
			watched.subscribe({
				next: (s) => seen.push(s.dataState),
				complete: () => completed++,
			});
			await tick();
			expect(seen).toEqual(['complete']);
			expect(completed).toBe(1);
			expect(logged).toHaveBeenCalledTimes(2);
		} finally {
			logged.mockRestore();
		}
	});
});

describe('the error of a refused run', () => {
	test('is what client.query rejects with, status and httpStatus', async () => {
		const answer = () =>
			Response.json(
				{ data: null, errors: [{ message: 'bad gateway' }] },
				{ status: 502 },
			);
		const queried = await clientOf(server(answer))
			.query(PlainQuery)
			.catch((e: unknown) => e);
		const watched = clientOf(server(answer)).watchQuery(PlainQuery);
		const errors: unknown[] = [];
		watched.subscribe({ error: (e) => errors.push(e) });
		await tick();
		const got = errors[0] as ApiError;
		expect(got).toBeInstanceOf(ApiError);
		expect(got.status).toBe((queried as ApiError).status);
		expect(got.httpStatus).toBe(502);
		expect(got.httpStatus).toBe((queried as ApiError).httpStatus);
	});

	test('reaches a late subscriber as error alone, current result kept', async () => {
		const api = server(() =>
			Response.json({ data: null, errors: [{ message: 'nope' }] }),
		);
		const watched = clientOf(api).watchQuery(PlainQuery);
		watched.subscribe({ error: () => {} });
		await tick();
		const states: unknown[] = [];
		const errors: unknown[] = [];
		watched.subscribe({
			next: (s) => states.push(s),
			error: (e) => errors.push(e),
		});
		expect(states).toEqual([]);
		expect(errors).toHaveLength(1);
		expect(watched.getCurrentResult()?.errors).toHaveLength(1);
	});

	test('a deferred query whose final state has errors ends in error', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const states: string[] = [];
		const errors: unknown[] = [];
		watched.subscribe({
			next: (s) => states.push(s.dataState),
			error: (e) => errors.push(e),
		});
		feed.write(`---${part(first)}`);
		feed.write(
			part({
				completed: [{ id: '0', errors: [{ message: 'late failure' }] }],
				hasNext: false,
			}),
		);
		feed.write('--\r\n');
		feed.close();
		await tick();
		expect(states).toEqual(['streaming']);
		expect(errors[0]).toBeInstanceOf(ApiError);
	});

	test('an empty stream is the invalid-response error query throws', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const errors: unknown[] = [];
		let completed = 0;
		watched.subscribe({
			error: (e) => errors.push(e),
			complete: () => completed++,
		});
		feed.write('--\r\n');
		feed.close();
		await tick();
		expect(completed).toBe(0);
		expect(errors[0]).toBeInstanceOf(ApiUnavailableError);
	});

	test('an already aborted signal reaches error without a state', async () => {
		const api = server(plainAnswer);
		const watched = clientOf(api).watchQuery(PlainQuery, undefined, {
			signal: AbortSignal.abort(new Error('early')),
		});
		const errors: unknown[] = [];
		const states: unknown[] = [];
		watched.subscribe({
			next: (s) => states.push(s),
			error: (e) => errors.push(e),
		});
		await tick();
		expect(states).toEqual([]);
		expect((errors[0] as Error).message).toBe('early');
	});
});

describe('refetch in detail', () => {
	test('goes to the network even when the cache holds the answer', async () => {
		let n = 0;
		const api = server(() =>
			Response.json({ data: { user: { id: '1', name: `n${++n}` } } }),
		);
		const client = createGraphQLClient({
			url: 'https://api.test/graphql',
			fetch: api.fetch,
			cache: normalizedCache(),
		});
		const Named = parse(
			'query Named { user { id name } }',
		) as TypedDocumentNode<Data, NoVariables>;
		await client.query(Named);
		const watched = client.watchQuery(Named);
		watched.subscribe(() => {});
		await tick();
		const before = api.sent.length;
		const result = await watched.refetch();
		expect(api.sent.length).toBe(before + 1);
		expect(result?.data.user.name).toBe(`n${n}`);
	});

	test('a refetch racing a running one wins, the first resolving undefined', async () => {
		const feeds = [live(), live()];
		const api = server(
			(count) => (feeds[count - 1] as ReturnType<typeof live>).response,
		);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const states: string[] = [];
		watched.subscribe((s) => states.push(s.dataState));
		await tick();
		const second$ = watched.refetch();
		await tick();
		expect(api.sent).toHaveLength(2);
		const feed = feeds[1] as ReturnType<typeof live>;
		feed.write(`---${part(first)}`);
		feed.write(part(second));
		feed.write('--\r\n');
		feed.close();
		expect((await second$)?.dataState).toBe('complete');
		expect(states).toEqual(['streaming', 'complete']);
	});

	test('the last unsubscribe during a refetch aborts it and resolves undefined', async () => {
		const feed = live();
		const api = server((count) =>
			count === 1 ? plainAnswer() : feed.response,
		);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const sub = watched.subscribe(() => {});
		await tick();
		const pending = watched.refetch();
		await tick();
		sub.unsubscribe();
		await tick();
		expect(api.sent[1]?.signal.aborted).toBe(true);
		expect(await pending).toBeUndefined();
	});

	test('with no listener still updates getCurrentResult, and subscribe then replays it', async () => {
		const api = server(plainAnswer);
		const watched = clientOf(api).watchQuery(PlainQuery);
		const result = await watched.refetch();
		expect(result?.dataState).toBe('complete');
		expect(watched.getCurrentResult()).toEqual(result);
		const seen: unknown[] = [];
		let completed = 0;
		watched.subscribe({
			next: (s) => seen.push(s),
			complete: () => completed++,
		});
		expect(seen).toEqual([result]);
		expect(completed).toBe(1);
		expect(api.sent).toHaveLength(1);
	});

	test('subscribing after everyone left sends the request again', async () => {
		const api = server(plainAnswer);
		const watched = clientOf(api).watchQuery(PlainQuery);
		const gone = watched.subscribe(() => {});
		await tick();
		expect(watched.getCurrentResult()).toBeDefined();
		gone.unsubscribe();
		expect(watched.getCurrentResult()).toBeUndefined();
		const seen: unknown[] = [];
		watched.subscribe((s) => seen.push(s));
		await tick();
		expect(api.sent).toHaveLength(2);
		expect(seen).toHaveLength(1);
	});
});

describe('a subscriber joining from inside next', () => {
	test('shares the request and sees every state once', async () => {
		const feed = live();
		const api = server(() => feed.response);
		const watched = clientOf(api).watchQuery(DeferredQuery);
		const inner: string[] = [];
		let joined = false;
		watched.subscribe(() => {
			if (joined) return;
			joined = true;
			watched.subscribe((t) => inner.push(t.dataState));
		});
		feed.write(`---${part(first)}`);
		await tick();
		feed.write(part(second));
		feed.write('--\r\n');
		feed.close();
		await tick();
		expect(inner).toEqual(['streaming', 'complete']);
		expect(api.sent).toHaveLength(1);
	});
});
