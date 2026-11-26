import { describe, expect, test } from 'bun:test';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { createHttpClient } from '@nxgt/httpyz';
import { parse } from 'graphql';
import { normalizedCache } from '../cache/normalized-cache';
import { createGraphQLClient } from '../client';
import { ApiError, ApiUnavailableError } from '../errors';
import type { GraphQLClientOptions } from '../options';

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

describe('awaited', () => {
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

describe('query', () => {
	test('yields a state per part as it arrives', async () => {
		const live = stream();
		const api = server(() => live.response);
		const states: unknown[] = [];
		const done = (async () => {
			for await (const state of clientOf(api).query(UserQuery))
				states.push(state);
		})();
		live.write(open + part(first));
		await tick();
		expect(states).toEqual([
			{
				data: { user: { __typename: 'User', id: '1' } },
				errors: [],
				dataState: 'streaming',
			},
		]);
		live.write(part(second) + end);
		live.close();
		await done;
		expect(states.at(-1)).toEqual({
			data: { user: { __typename: 'User', id: '1', name: 'Ada' } },
			errors: [],
			dataState: 'complete',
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
		for await (const state of clientOf(api).query(UserQuery))
			states.push(state);
		expect(states.at(-1)?.errors.map((e) => e.message)).toEqual(['late']);
	});

	test('a document without @defer gives one state', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const states = [];
		for await (const state of clientOf(api).query(PlainQuery))
			states.push(state);
		expect(states).toEqual([
			{ data: { user: { id: '1' } }, errors: [], dataState: 'complete' },
		]);
	});

	test('a failed request throws', async () => {
		const api = server(() => new Response(null, { status: 503 }));
		const read = async () => {
			for await (const _ of clientOf(api, { retry: false }).query(UserQuery));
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
			for await (const state of clientOf(api).query(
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
		for await (const _ of clientOf(api).query(UserQuery)) break;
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

	test('an iterated query rejects with the reason of an already aborted signal', async () => {
		const api = server(() => whole(first, second));
		const controller = new AbortController();
		const reason = new Error('before');
		controller.abort(reason);
		const call = clientOf(api).query(UserQuery, undefined as never, {
			signal: controller.signal,
		});
		const error = await drain(call).then(
			() => undefined,
			(e: unknown) => e,
		);
		expect(error).toBe(reason);
		expect(api.sent).toHaveLength(0);
		await expect(call).rejects.toBe(reason);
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

const drain = async <T>(states: AsyncIterable<T>) => {
	const all: T[] = [];
	for await (const state of states) all.push(state);
	return all;
};

describe('cache with @stream', () => {
	const firstTags = { data: { tags: ['a'] }, hasNext: true };
	const lastTags = {
		incremental: [{ path: ['tags', 1], items: ['b'] }],
		hasNext: false,
	};

	test('an aborted stream leaves nothing: cache-first asks the network again', async () => {
		const cache = normalizedCache();
		const controller = new AbortController();
		const live = stream(controller.signal);
		const api = server((_, count) =>
			count === 1 ? live.response : whole(firstTags, lastTags),
		);
		const client = clientOf(api, { cache });
		const first = client.query(ListQuery, undefined as never, {
			signal: controller.signal,
		});
		live.write(open + part(firstTags));
		await tick();
		controller.abort(new Error('stop'));
		await expect(first).rejects.toThrow('stop');
		expect(cache.read(ListQuery, {})).toBeUndefined();
		expect(await client.query(ListQuery)).toEqual({ tags: ['a', 'b'] });
		expect(api.sent).toHaveLength(2);
		expect(cache.read(ListQuery, {})).toEqual({ tags: ['a', 'b'] });
	});

	test('a failed stream writes nothing', async () => {
		const cache = normalizedCache();
		const live = stream();
		const api = server(() => live.response);
		const read = clientOf(api, { cache }).query(ListQuery);
		live.write(open + part(firstTags));
		await tick();
		live.close();
		await expect(read).rejects.toMatchObject({ reason: 'unreachable' });
		expect(cache.read(ListQuery, {})).toBeUndefined();
	});

	test('the last state is written once, whole', async () => {
		const cache = normalizedCache();
		const live = stream();
		const api = server(() => live.response);
		const read = drain(clientOf(api, { cache }).query(ListQuery));
		live.write(open + part(firstTags));
		await tick();
		expect(cache.read(ListQuery, {})).toBeUndefined();
		live.write(part(lastTags) + end);
		live.close();
		expect((await read).map((s) => s.dataState)).toEqual([
			'streaming',
			'complete',
		]);
		expect(cache.read(ListQuery, {})).toEqual({ tags: ['a', 'b'] });
	});
});

describe('dedupe and the cache', () => {
	test('a call that writes the cache does not share a stream with one that does not', async () => {
		const cache = normalizedCache();
		const api = server(() => whole(first, second));
		const client = clientOf(api, { cache });
		const [quiet] = await Promise.all([
			client.query(UserQuery, undefined as never, { fetchPolicy: 'no-cache' }),
			client.query(UserQuery, undefined as never, {
				fetchPolicy: 'network-only',
			}),
		]);
		expect(quiet.user.name).toBe('Ada');
		expect(api.sent).toHaveLength(2);
		expect(cache.read(UserQuery, {})).toEqual(quiet);
	});

	test('a no-cache call writes nothing, even beside a sharing one', async () => {
		const cache = normalizedCache();
		const api = server(() => whole(first, second));
		await clientOf(api, { cache }).query(UserQuery, undefined as never, {
			fetchPolicy: 'no-cache',
		});
		expect(cache.read(UserQuery, {})).toBeUndefined();
	});

	test('a late joiner starts at the newest state', async () => {
		const live = stream();
		const api = server(() => live.response);
		const client = clientOf(api);
		const early: unknown[] = [];
		const a = (async () => {
			for await (const state of client.query(ListQuery)) early.push(state);
		})();
		live.write(open + part({ data: { tags: ['a'] }, hasNext: true }));
		live.write(
			part({
				incremental: [{ path: ['tags', 1], items: ['b'] }],
				hasNext: true,
			}),
		);
		await tick();
		expect(early).toHaveLength(2);
		const late: { data: unknown }[] = [];
		const b = (async () => {
			for await (const state of client.query(ListQuery)) late.push(state);
		})();
		await tick();
		live.write(
			part({
				incremental: [{ path: ['tags', 2], items: ['c'] }],
				hasNext: false,
			}) + end,
		);
		live.close();
		await Promise.all([a, b]);
		expect(api.sent).toHaveLength(1);
		expect(late.map((s) => s.data)).toEqual([
			{ tags: ['a', 'b'] },
			{ tags: ['a', 'b', 'c'] },
		]);
		expect(early).toHaveLength(3);
	});
});

describe('query on a plain document', () => {
	test('goes through the regular path: the plain accept, and deduplication', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const client = clientOf(api);
		const [a, b] = await Promise.all([
			drain(client.query(PlainQuery)),
			drain(client.query(PlainQuery)),
		]);
		expect(a).toEqual([
			{ data: { user: { id: '1' } }, errors: [], dataState: 'complete' },
		]);
		expect(b).toEqual(a);
		expect(api.sent).toHaveLength(1);
		expect(api.sent[0]?.headers.get('accept')).not.toContain('multipart');
	});

	test('is batched as any query is', async () => {
		const Other = parse('query Other { other { id } }') as TypedDocumentNode<
			{ other: { id: string } },
			Record<string, never>
		>;
		const api = server(() =>
			Response.json([
				{ data: { user: { id: '1' } } },
				{ data: { other: { id: '2' } } },
			]),
		);
		const client = clientOf(api, { batch: {} });
		const [a, b] = await Promise.all([
			drain(client.query(PlainQuery)),
			drain(client.query(Other)),
		]);
		expect(a[0]?.data).toEqual({ user: { id: '1' } });
		expect(b[0]?.data).toEqual({ other: { id: '2' } });
		expect(api.sent).toHaveLength(1);
		expect(Array.isArray(api.sent[0]?.body)).toBe(true);
	});

	test('reads the cache as a query does', async () => {
		const cache = normalizedCache();
		const api = server(() =>
			Response.json({ data: { user: { __typename: 'User', id: '1' } } }),
		);
		const client = clientOf(api, { cache });
		await drain(client.query(PlainQuery));
		await drain(client.query(PlainQuery));
		expect(api.sent).toHaveLength(1);
	});

	test('yields a { data, errors } reply as a state, not a throw', async () => {
		const api = server(() =>
			Response.json({
				data: { user: { id: '1' } },
				errors: [{ message: 'Partial' }],
			}),
		);
		const client = clientOf(api);
		const states = await drain(client.query(PlainQuery));
		expect(states).toHaveLength(1);
		expect(states[0]?.data).toEqual({ user: { id: '1' } });
		expect(states[0]?.errors.map((e) => e.message)).toEqual(['Partial']);
		expect(states[0]?.dataState).toBe('complete');
	});

	test('a 401 is a state, and calls onUnauthenticated once', async () => {
		const calls: unknown[] = [];
		const api = server(() =>
			Response.json({
				data: null,
				errors: [
					{ message: 'Signed out', extensions: { http: { status: 401 } } },
				],
			}),
		);
		const client = clientOf(api, {
			onUnauthenticated: (error) => {
				calls.push(error);
			},
		});
		const states = await drain(client.query(PlainQuery));
		expect(states).toHaveLength(1);
		expect(states[0]?.errors[0]?.message).toBe('Signed out');
		expect(calls).toHaveLength(1);
		expect((calls[0] as ApiError).status).toBe(401);
	});
});

describe('a client without group()', () => {
	/** The client httpyz makes, with the per-call group it offers taken away. */
	function withoutGroup(api: ReturnType<typeof server>) {
		const real = createHttpClient({ baseUrl: url, fetch: api.fetch });
		return new Proxy(real, {
			get(target, key) {
				if (key === 'group') return undefined;
				const value = Reflect.get(target, key, target);
				return typeof value === 'function' ? value.bind(target) : value;
			},
		});
	}

	test('sends the plain accept and reads JSON', async () => {
		const api = server(() =>
			Response.json({
				data: { user: { __typename: 'User', id: '1', name: 'Ada' } },
			}),
		);
		const client = createGraphQLClient({ http: withoutGroup(api) });
		expect((await client.query(UserQuery)).user.name).toBe('Ada');
		const states = await drain(client.query(UserQuery));
		expect(states).toHaveLength(1);
		expect(states[0]?.dataState).toBe('complete');
		for (const sent of api.sent)
			expect(sent.headers.get('accept')).not.toContain('multipart');
	});
});

describe('onUnauthenticated', () => {
	const signedOut = {
		completed: [
			{
				id: '0',
				errors: [
					{ message: 'Signed out', extensions: { http: { status: 401 } } },
				],
			},
		],
		hasNext: false,
	};

	test('query calls it once, on the first part holding a 401', async () => {
		const calls: unknown[] = [];
		const live = stream();
		const api = server(() => live.response);
		const client = clientOf(api, {
			onUnauthenticated: (error) => {
				calls.push(error);
			},
		});
		const seen: number[] = [];
		const read = (async () => {
			for await (const state of client.query(UserQuery))
				seen.push(calls.length + state.errors.length * 10);
		})();
		live.write(open + part(first));
		await tick();
		expect(calls).toHaveLength(0);
		live.write(part(signedOut) + end);
		live.close();
		await read;
		expect(calls).toHaveLength(1);
		expect(calls[0]).toBeInstanceOf(ApiError);
		expect((calls[0] as ApiError).status).toBe(401);
		// The hook ran before the caller got that state.
		expect(seen).toEqual([0, 11]);
	});

	test('a failure that is not a 401 does not call it', async () => {
		const calls: unknown[] = [];
		const api = server(() =>
			whole(first, {
				completed: [{ id: '0', errors: [{ message: 'late' }] }],
				hasNext: false,
			}),
		);
		await drain(
			clientOf(api, {
				onUnauthenticated: (e) => void calls.push(e),
			}).query(UserQuery),
		);
		expect(calls).toHaveLength(0);
	});

	test('query calls it once as well', async () => {
		const calls: unknown[] = [];
		const api = server(() => whole(first, signedOut));
		await expect(
			clientOf(api, { onUnauthenticated: (e) => void calls.push(e) }).query(
				UserQuery,
			),
		).rejects.toBeInstanceOf(ApiError);
		expect(calls).toHaveLength(1);
	});
});

describe('timeout and watchers', () => {
	test('a stream that stalls past the timeout is a timeout', async () => {
		const api = server((sent) => stream(sent.signal).response);
		const read = drain(
			clientOf(api, { retry: false }).query(UserQuery, undefined as never, {
				timeout: 50,
			}),
		);
		await expect(read).rejects.toMatchObject({
			name: 'ApiUnavailableError',
			reason: 'timeout',
		});
	});

	test('a part reaching a watcher calls it per part that changes what it reads', async () => {
		const Twice = parse(
			'query Twice { user { id ... @defer(label: "a") { name } ... @defer(label: "b") { email } } }',
		) as TypedDocumentNode<
			{ user: { id: string; name?: string; email?: string } },
			Record<string, never>
		>;
		const Name = parse('query N { user { id name } }') as TypedDocumentNode<
			{ user: { id: string; name: string } },
			Record<string, never>
		>;
		const Email = parse('query E { user { id email } }') as TypedDocumentNode<
			{ user: { id: string; email: string } },
			Record<string, never>
		>;
		const cache = normalizedCache();
		const names: unknown[] = [];
		const emails: unknown[] = [];
		cache.watch(Name, {}, (data) => names.push(data));
		cache.watch(Email, {}, (data) => emails.push(data));
		const live = stream();
		const api = server(() => live.response);
		const read = drain(clientOf(api, { cache }).query(Twice));
		live.write(
			open +
				part({
					data: { user: { __typename: 'User', id: '1' } },
					pending: [
						{ id: '0', path: ['user'], label: 'a' },
						{ id: '1', path: ['user'], label: 'b' },
					],
					hasNext: true,
				}),
		);
		await tick();
		expect(names).toHaveLength(0);
		live.write(
			part({
				incremental: [{ id: '0', data: { name: 'Ada' } }],
				completed: [{ id: '0' }],
				hasNext: true,
			}),
		);
		await tick();
		expect(names).toHaveLength(1);
		expect(emails).toHaveLength(0);
		live.write(
			part({
				incremental: [{ id: '1', data: { email: 'ada@test' } }],
				completed: [{ id: '1' }],
				hasNext: false,
			}) + end,
		);
		live.close();
		await read;
		expect(names).toHaveLength(1);
		expect(emails).toEqual([
			{ user: { __typename: 'User', id: '1', email: 'ada@test' } },
		]);
	});
});

describe('one call, awaited and iterated', () => {
	test('the call is a promise, and its derived promises are plain ones', async () => {
		const api = server(() => whole(first, second));
		const call = clientOf(api).query(UserQuery);
		expect(call).toBeInstanceOf(Promise);
		const derived = call.then((data) => data);
		expect(derived).toBeInstanceOf(Promise);
		expect(derived).not.toBeInstanceOf(call.constructor);
		await derived;
	});

	test('awaiting and iterating one call sends one request', async () => {
		const api = server(() => whole(first, second));
		const call = clientOf(api).query(UserQuery);
		const [data, states] = await Promise.all([call, drain(call)]);
		expect(data).toEqual({
			user: { __typename: 'User', id: '1', name: 'Ada' },
		});
		expect(states.at(-1)?.dataState).toBe('complete');
		expect(states.at(-1)?.data).toEqual(data);
		expect(api.sent).toHaveLength(1);
	});

	test('iterating then awaiting one call sends one request', async () => {
		const api = server(() => whole(first, second));
		const call = clientOf(api).query(UserQuery);
		const states = await drain(call);
		expect(states.at(-1)?.dataState).toBe('complete');
		expect((await call) as unknown).toEqual(states.at(-1)?.data);
		expect(api.sent).toHaveLength(1);
	});

	test('a call neither awaited nor iterated is sent', async () => {
		const api = server(() => whole(first, second));
		clientOf(api).query(UserQuery);
		await tick();
		expect(api.sent).toHaveLength(1);
	});

	test('an iterator that starts late reads the newest state, then the rest', async () => {
		const live = stream();
		const api = server(() => live.response);
		const call = clientOf(api).query(ListQuery);
		live.write(open + part({ data: { tags: ['a'] }, hasNext: true }));
		await tick();
		const read = drain(call);
		await tick();
		live.write(
			part({
				incremental: [{ path: ['tags', 1], items: ['b'] }],
				hasNext: false,
			}) + end,
		);
		live.close();
		expect((await read).map((s) => [s.dataState, s.data])).toEqual([
			['streaming', { tags: ['a'] }],
			['complete', { tags: ['a', 'b'] }],
		]);
		expect(api.sent).toHaveLength(1);
	});

	test('an iterator opened after the end yields the complete state', async () => {
		const api = server(() => whole(first, second));
		const call = clientOf(api).query(UserQuery);
		await call;
		const states = await drain(call);
		expect(states.map((s) => s.dataState)).toEqual(['complete']);
		expect(api.sent).toHaveLength(1);
	});

	test('breaking out of the loop keeps the request while the call is awaited', async () => {
		const live = stream();
		const api = server(() => live.response);
		const call = clientOf(api).query(UserQuery);
		const final = call.then((data) => data);
		live.write(open + part(first));
		for await (const _ of call) break;
		await tick();
		expect(api.sent[0]?.signal.aborted).toBe(false);
		live.write(part(second) + end);
		live.close();
		expect(await final).toEqual({
			user: { __typename: 'User', id: '1', name: 'Ada' },
		});
	});

	test('a failed request rejects the promise and throws in the loop', async () => {
		const api = server(() => new Response(null, { status: 503 }));
		const call = clientOf(api, { retry: false }).query(UserQuery);
		await expect(call).rejects.toThrow();
		await expect(drain(call)).rejects.toThrow();
	});

	test('a plain document: one request for the promise and the iterator', async () => {
		const api = server(() => Response.json({ data: { user: { id: '1' } } }));
		const call = clientOf(api).query(PlainQuery);
		const [data, states] = await Promise.all([call, drain(call)]);
		expect(data).toEqual({ user: { id: '1' } });
		expect(states).toEqual([{ data, errors: [], dataState: 'complete' }]);
		expect(api.sent).toHaveLength(1);
	});

	test('a plain document refused rejects the promise, and the iterator throws what is not a GraphQL error reply', async () => {
		const api = server(() => new Response(null, { status: 503 }));
		const call = clientOf(api, { retry: false }).query(PlainQuery);
		await expect(call).rejects.toThrow();
		await expect(drain(call)).rejects.toThrow();
	});

	test('a mutation document is refused by query, as before', async () => {
		const api = server(() => whole(first, second));
		await expect(clientOf(api).query(RenameMutation as never)).rejects.toThrow(
			'query() was given a mutation',
		);
		expect(api.sent).toHaveLength(0);
	});
});

describe('one call, leaving it and failing', () => {
	const unhandled = async (run: () => void | Promise<void>) => {
		const fired: unknown[] = [];
		const onUnhandled = (reason: unknown) => fired.push(reason);
		process.on('unhandledRejection', onUnhandled);
		try {
			await run();
			await Bun.sleep(30);
		} finally {
			process.off('unhandledRejection', onUnhandled);
		}
		return fired;
	};
	const failing = () => server(() => new Response('down', { status: 503 }));

	test('an await started after a break rejects with an AbortError', async () => {
		const live = stream();
		const api = server(() => live.response);
		live.write(open + part(first));
		const call = clientOf(api).query(UserQuery);
		for await (const _ of call) break;
		expect(api.sent[0]?.signal.aborted).toBe(true);
		await expect(call).rejects.toMatchObject({ name: 'AbortError' });
	});

	test('a break while the call is awaited keeps the request for the promise', async () => {
		const live = stream();
		const api = server(() => live.response);
		live.write(open + part(first));
		const call = clientOf(api).query(UserQuery);
		const data = call.then((value) => value);
		for await (const _ of call) break;
		expect(api.sent[0]?.signal.aborted).toBe(false);
		live.write(part(second) + end);
		live.close();
		expect(await data).toEqual({
			user: { __typename: 'User', id: '1', name: 'Ada' },
		});
	});

	test('a signal aborts the request for the promise and the iterator alike', async () => {
		const controller = new AbortController();
		const live = stream(controller.signal);
		const api = server(() => live.response);
		live.write(open + part(first));
		const call = clientOf(api).query(UserQuery, undefined as never, {
			signal: controller.signal,
		});
		const awaited = call.then(
			() => undefined,
			(e: unknown) => e,
		);
		const iterated = drain(call).then(
			() => undefined,
			(e: unknown) => e,
		);
		await tick();
		controller.abort();
		expect(await awaited).toMatchObject({ name: 'AbortError' });
		expect(await iterated).toMatchObject({ name: 'AbortError' });
		expect(api.sent).toHaveLength(1);
	});

	test('a plain call that fails and is never consumed raises no unhandledRejection', async () => {
		const api = failing();
		expect(
			await unhandled(() => {
				clientOf(api).query(PlainQuery);
			}),
		).toEqual([]);
	});

	test('a plain call that fails and is only iterated raises none', async () => {
		const api = failing();
		expect(
			await unhandled(async () => {
				await drain(clientOf(api).query(PlainQuery)).catch(() => {});
			}),
		).toEqual([]);
	});

	test('an incremental call that fails and is never consumed raises none', async () => {
		const api = failing();
		expect(
			await unhandled(() => {
				clientOf(api).query(UserQuery);
			}),
		).toEqual([]);
	});

	test('an incremental call that fails and is only iterated raises none', async () => {
		const api = failing();
		expect(
			await unhandled(async () => {
				await drain(clientOf(api).query(UserQuery)).catch(() => {});
			}),
		).toEqual([]);
	});
});
