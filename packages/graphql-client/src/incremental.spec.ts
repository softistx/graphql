import { describe, expect, test } from 'bun:test';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { parse } from 'graphql';
import { normalizedCache } from './cache/normalized-cache';
import { createGraphQLClient } from './client';
import { ApiError, ApiUnavailableError } from './errors';
import type { GraphQLClientOptions } from './options';

type Data = { user: { __typename: string; id: string; name?: string } };
const UserQuery = parse(
	'query User { user { id ... @defer { name } } }',
) as TypedDocumentNode<Data, Record<string, never>>;
const PlainQuery = parse('query Plain { user { id } }') as TypedDocumentNode<
	{ user: { id: string } },
	Record<string, never>
>;
const ListQuery = parse(
	'query List { tags @stream(initialCount: 1) }',
) as TypedDocumentNode<{ tags: string[] }, Record<string, never>>;
const RenameMutation = parse(
	'mutation Rename { rename @defer }',
) as TypedDocumentNode<{ rename: boolean }, Record<string, never>>;

const url = 'https://api.test/graphql';
const encoder = new TextEncoder();
const type = 'multipart/mixed; boundary="-"; deferSpec=20220824';

/** One part as a server writes it, the delimiter first. */
const part = (value: unknown) =>
	`\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(value)}\r\n---`;
const open = '---';
const end = '--\r\n';

const first = {
	data: { user: { __typename: 'User', id: '1' } },
	pending: [{ id: '0', path: ['user'] }],
	hasNext: true,
};
const second = {
	incremental: [{ id: '0', data: { name: 'Ada' } }],
	completed: [{ id: '0' }],
	hasNext: false,
};

/** A multipart response the spec feeds by hand. */
function stream(signal?: AbortSignal) {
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
		response: new Response(body, {
			status: 200,
			headers: { 'content-type': type },
		}),
		write: (text: string) => controller.enqueue(encoder.encode(text)),
		close: () => controller.close(),
	};
}

type Sent = {
	body: Record<string, unknown>;
	headers: Headers;
	signal: AbortSignal;
};

/** A fetch recording each request and answering with `answer`. */
function server(
	answer: (sent: Sent, count: number) => Response | Promise<Response>,
) {
	const sent: Sent[] = [];
	const fetch = async (request: Request) => {
		const entry = {
			body: (await request.json()) as Record<string, unknown>,
			headers: request.headers,
			signal: request.signal,
		};
		sent.push(entry);
		return answer(entry, sent.length);
	};
	return { fetch, sent };
}

/** A server answering with the whole multipart body at once. */
const whole = (...parts: unknown[]) =>
	new Response([open, ...parts.map(part), end].join(''), {
		headers: { 'content-type': type },
	});

const clientOf = (
	api: ReturnType<typeof server>,
	options: Partial<GraphQLClientOptions> = {},
) =>
	createGraphQLClient({
		url,
		fetch: api.fetch,
		...options,
	} as GraphQLClientOptions);

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('query', () => {
	test('resolves with the merged result', async () => {
		const api = server(() => whole(first, second));
		expect(await clientOf(api).query(UserQuery)).toEqual({
			user: { __typename: 'User', id: '1', name: 'Ada' },
		});
	});

	test('asks for multipart/mixed, and only for an incremental operation', async () => {
		const api = server((_, count) =>
			count === 1
				? whole(first, second)
				: Response.json({ data: { user: { id: '1' } } }),
		);
		const client = clientOf(api);
		await client.query(UserQuery);
		await client.query(PlainQuery);
		expect(api.sent[0]?.headers.get('accept')).toBe(
			'multipart/mixed;deferSpec=20220824, application/graphql-response+json;q=0.9, application/json;q=0.8',
		);
		expect(api.sent[1]?.headers.get('accept')).not.toContain('multipart');
	});

	test('reads the 2022 format and @stream items', async () => {
		const api = server(() =>
			whole(
				{ data: { tags: ['a'] }, hasNext: true },
				{
					incremental: [{ path: ['tags', 1], items: ['b', 'c'] }],
					hasNext: false,
				},
			),
		);
		expect(await clientOf(api).query(ListQuery)).toEqual({
			tags: ['a', 'b', 'c'],
		});
	});

	test('a plain JSON answer is read as any query answer', async () => {
		const api = server(() =>
			Response.json({
				data: { user: { __typename: 'User', id: '1', name: 'Ada' } },
			}),
		);
		expect(await clientOf(api).query(UserQuery)).toEqual({
			user: { __typename: 'User', id: '1', name: 'Ada' },
		});
	});

	test('a GraphQL error status keeps the error shape', async () => {
		const api = server(
			() =>
				new Response(JSON.stringify({ errors: [{ message: 'nope' }] }), {
					status: 400,
					headers: { 'content-type': 'application/json' },
				}),
		);
		const error = await clientOf(api)
			.query(UserQuery)
			.catch((e) => e);
		expect(error).toBeInstanceOf(ApiError);
		expect((error as ApiError).errors[0]?.message).toBe('nope');
	});

	test('an error in a later part rejects with an ApiError holding the data', async () => {
		const api = server(() =>
			whole(first, {
				incremental: [
					{ id: '0', data: { name: null }, errors: [{ message: 'late' }] },
				],
				hasNext: false,
			}),
		);
		const error = (await clientOf(api)
			.query(UserQuery)
			.catch((e) => e)) as ApiError;
		expect(error).toBeInstanceOf(ApiError);
		expect(error.errors.map((e) => e.message)).toEqual(['late']);
		expect(error.data).toEqual({
			user: { __typename: 'User', id: '1', name: null },
		});
	});

	test('a body that ends before the last part is unreachable', async () => {
		const api = server(() => whole(first));
		const error = await clientOf(api)
			.query(UserQuery)
			.catch((e) => e);
		expect(error).toBeInstanceOf(ApiUnavailableError);
		expect((error as ApiUnavailableError).reason).toBe('unreachable');
	});

	test('a malformed part is an invalid response', async () => {
		const api = server(
			() =>
				new Response(
					'---\r\ncontent-type: application/json\r\n\r\n{nope\r\n-----\r\n',
					{
						headers: { 'content-type': type },
					},
				),
		);
		const error = await clientOf(api)
			.query(UserQuery)
			.catch((e) => e);
		expect(error).toBeInstanceOf(ApiUnavailableError);
		expect((error as ApiUnavailableError).reason).toBe('invalid-response');
	});

	test('a mutation is not read incrementally', async () => {
		const api = server(() => Response.json({ data: { rename: true } }));
		await clientOf(api).mutate(RenameMutation);
		expect(api.sent[0]?.headers.get('accept')).not.toContain('multipart');
	});
});

describe('queryIncremental', () => {
	test('yields a state per part as it arrives', async () => {
		const live = stream();
		const api = server(() => live.response);
		const states: unknown[] = [];
		const done = (async () => {
			for await (const state of clientOf(api).queryIncremental(UserQuery))
				states.push(state);
		})();
		live.write(open + part(first));
		await tick();
		expect(states).toEqual([
			{
				data: { user: { __typename: 'User', id: '1' } },
				errors: [],
				hasNext: true,
			},
		]);
		live.write(part(second) + end);
		live.close();
		await done;
		expect(states.at(-1)).toEqual({
			data: { user: { __typename: 'User', id: '1', name: 'Ada' } },
			errors: [],
			hasNext: false,
		});
		expect(states).toHaveLength(2);
	});

	test('errors are in the states, not thrown', async () => {
		const api = server(() =>
			whole(first, {
				completed: [{ id: '0', errors: [{ message: 'late' }] }],
				hasNext: false,
			}),
		);
		const states = [];
		for await (const state of clientOf(api).queryIncremental(UserQuery))
			states.push(state);
		expect(states.at(-1)?.errors.map((e) => e.message)).toEqual(['late']);
	});

	test('a document without @defer gives one state', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const states = [];
		for await (const state of clientOf(api).queryIncremental(PlainQuery))
			states.push(state);
		expect(states).toEqual([
			{ data: { user: { id: '1' } }, errors: [], hasNext: false },
		]);
	});

	test('a failed request throws', async () => {
		const api = server(() => new Response(null, { status: 503 }));
		const read = async () => {
			for await (const _ of clientOf(api, { retry: false }).queryIncremental(
				UserQuery,
			));
		};
		await expect(read()).rejects.toThrow();
	});
});

describe('abort', () => {
	test('the signal stops the reading, rejects, and cancels the body', async () => {
		const controller = new AbortController();
		const live = stream(controller.signal);
		const api = server(() => live.response);
		const states: unknown[] = [];
		const done = (async () => {
			for await (const state of clientOf(api).queryIncremental(
				UserQuery,
				undefined as never,
				{
					signal: controller.signal,
				},
			))
				states.push(state);
		})();
		live.write(open + part(first));
		await tick();
		controller.abort(new Error('stop'));
		await expect(done).rejects.toThrow('stop');
		expect(states).toHaveLength(1);
		expect(live.state.cancelled || api.sent[0]?.signal.aborted).toBe(true);
	});

	test('leaving the loop early cancels the request', async () => {
		const live = stream();
		const api = server(() => live.response);
		live.write(open + part(first));
		for await (const _ of clientOf(api).queryIncremental(UserQuery)) break;
		expect(api.sent[0]?.signal.aborted).toBe(true);
	});

	test('query rejects when its signal is already aborted', async () => {
		const api = server(() => whole(first, second));
		const controller = new AbortController();
		controller.abort(new Error('before'));
		await expect(
			clientOf(api).query(UserQuery, undefined as never, {
				signal: controller.signal,
			}),
		).rejects.toThrow('before');
		expect(api.sent).toHaveLength(0);
	});
});

describe('batching', () => {
	test('an incremental operation is never batched', async () => {
		const api = server(async (sent) =>
			sent.body['operationName'] === 'User'
				? whole(first, second)
				: Response.json({ data: { user: { id: '1' } } }),
		);
		const client = clientOf(api, { batch: {} });
		const [defer, plain] = await Promise.all([
			client.query(UserQuery),
			client.query(PlainQuery),
		]);
		expect(defer.user.name).toBe('Ada');
		expect(plain.user.id).toBe('1');
		expect(api.sent).toHaveLength(2);
		expect(api.sent.every((s) => !Array.isArray(s.body))).toBe(true);
	});
});

describe('dedupe', () => {
	test('identical queries share one stream, each reading every state', async () => {
		const live = stream();
		const api = server(() => live.response);
		const client = clientOf(api);
		const a = client.query(UserQuery);
		const b = client.query(UserQuery);
		await tick();
		live.write(open + part(first));
		await tick();
		live.write(part(second) + end);
		live.close();
		const expected = { user: { __typename: 'User', id: '1', name: 'Ada' } };
		expect(await a).toEqual(expected);
		expect(await b).toEqual(expected);
		expect(api.sent).toHaveLength(1);
	});

	test('one caller aborting leaves the stream to the other', async () => {
		const live = stream();
		const api = server(() => live.response);
		const client = clientOf(api);
		const controller = new AbortController();
		const a = client.query(UserQuery, undefined as never, {
			signal: controller.signal,
		});
		const b = client.query(UserQuery);
		await tick();
		controller.abort(new Error('gone'));
		await expect(a).rejects.toThrow('gone');
		expect(api.sent[0]?.signal.aborted).toBe(false);
		live.write(open + part(first) + part(second) + end);
		live.close();
		expect((await b).user.name).toBe('Ada');
	});

	test('the last caller leaving aborts the stream', async () => {
		const live = stream();
		const api = server(() => live.response);
		const client = clientOf(api);
		const controller = new AbortController();
		const a = client.query(UserQuery, undefined as never, {
			signal: controller.signal,
		});
		await tick();
		controller.abort(new Error('gone'));
		await expect(a).rejects.toThrow('gone');
		expect(api.sent[0]?.signal.aborted).toBe(true);
	});

	test('dedupe: false sends each its own request', async () => {
		const api = server(() => whole(first, second));
		const client = clientOf(api, { dedupe: false });
		await Promise.all([client.query(UserQuery), client.query(UserQuery)]);
		expect(api.sent).toHaveLength(2);
	});
});

describe('persisted operations', () => {
	const hashed = Object.assign(
		parse('query User { user { id ... @defer { name } } }'),
		{
			__meta__: { hash: 'user-hash' },
		},
	) as unknown as typeof UserQuery;

	test('documentId mode sends the id and reads the stream', async () => {
		const api = server(() => whole(first, second));
		const client = clientOf(api, { persisted: { mode: 'documentId' } });
		expect((await client.query(hashed)).user.name).toBe('Ada');
		expect(api.sent[0]?.body['documentId']).toBe('user-hash');
		expect(api.sent[0]?.body['query']).toBeUndefined();
	});

	test('apq mode resends the text once the hash is unknown', async () => {
		const api = server((_, count) =>
			count === 1
				? Response.json({ errors: [{ message: 'PersistedQueryNotFound' }] })
				: whole(first, second),
		);
		const client = clientOf(api, { persisted: { mode: 'apq' } });
		expect((await client.query(hashed)).user.name).toBe('Ada');
		expect(api.sent).toHaveLength(2);
		expect(api.sent[0]?.body['query']).toBeUndefined();
		expect(api.sent[1]?.body['query']).toContain('@defer');
	});
});

describe('cache', () => {
	test('is written as the parts arrive, and complete once the last one is in', async () => {
		const cache = normalizedCache();
		const live = stream();
		const api = server(() => live.response);
		const client = clientOf(api, { cache });
		const seen: unknown[] = [];
		const query = client.query(UserQuery);
		live.write(open + part(first));
		await tick();
		// The first part holds `id` only: the whole query is not complete yet.
		expect(cache.read(UserQuery, {})).toBeUndefined();
		live.write(part(second) + end);
		live.close();
		await query;
		seen.push(cache.read(UserQuery, {}));
		expect(seen[0]).toEqual({
			user: { __typename: 'User', id: '1', name: 'Ada' },
		});
	});

	test('a cached result answers without a request', async () => {
		const cache = normalizedCache();
		const api = server(() => whole(first, second));
		const client = clientOf(api, { cache });
		await client.query(UserQuery);
		expect((await client.query(UserQuery)).user.name).toBe('Ada');
		expect(api.sent).toHaveLength(1);
	});
});
