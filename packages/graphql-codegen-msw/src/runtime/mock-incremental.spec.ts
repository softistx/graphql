import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	test,
} from 'bun:test';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { createGraphQLClient } from '@softistx/graphql-client';
import * as graphqlJs from 'graphql';
import { parse } from 'graphql';
import { HttpResponse } from 'msw';
import { z } from 'zod';
import { ENDPOINT, schema } from '../../test/fixture';
import type { UserProfileQuery, UserQuery } from '../../test/graphql';
import * as defaults from '../../test/msw';
import { setupFetchNetwork } from '../../test/network';
import {
	type IncrementalExecutor,
	type IncrementalInput,
	incrementalAnswer,
	incrementalExecutorOf,
} from './mock-incremental';
import { mockOperation } from './mock-operation';

const hasGraphql17 =
	typeof (graphqlJs as { experimentalExecuteIncrementally?: unknown })
		.experimentalExecuteIncrementally === 'function';

// The generated handlers, served by msw's network in this process and read by
// graphql-client's `query`, iterated.
const server = setupFetchNetwork();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

type Profile = { user: { id: string; name?: string; joined?: string | null } };
const PROFILE =
	'query UserProfile($id: ID!) { user(id: $id) { id ... @defer { name joined } } }';
const ProfileQuery = parse(PROFILE) as TypedDocumentNode<
	Profile,
	{ id: string }
>;
const PlainQuery = parse(
	'query User($id: ID!) { user(id: $id) { id name } }',
) as TypedDocumentNode<Profile, { id: string }>;

const DATA = { user: { id: 'u_1', name: 'Ada', joined: null } } as const;
const answer = (): HttpResponse<{ data: UserQuery & UserProfileQuery }> =>
	HttpResponse.json({ data: DATA });

/**
 * graphql 17's `experimentalExecuteIncrementally` result for the profile
 * query, built by hand: this repository runs graphql 16, which has none.
 */
function profileExecutor(calls: IncrementalInput[] = []): IncrementalExecutor {
	return (input) => {
		calls.push(input);
		const { id, ...deferred } = (input.rootValue as typeof DATA).user;
		return {
			initialResult: {
				data: { user: { id } },
				pending: [{ id: '0', path: ['user'] }],
				hasNext: true,
			},
			subsequentResults: (async function* () {
				yield {
					incremental: [{ id: '0', data: deferred }],
					completed: [{ id: '0' }],
					hasNext: false,
				};
			})(),
		};
	};
}

async function states(client: ReturnType<typeof createGraphQLClient>) {
	const seen: { data: unknown; dataState: string }[] = [];
	for await (const { data, dataState } of client.query(ProfileQuery, {
		id: 'u_1',
	}))
		seen.push({ data, dataState });
	return seen;
}

const client = () => createGraphQLClient({ url: ENDPOINT });

describe('a query handler with incremental delivery', () => {
	test('answers an iterated query part by part from the resolver data', async () => {
		const calls: IncrementalInput[] = [];
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: profileExecutor(calls) },
			}),
		);
		const seen = await states(client());
		expect(seen).toEqual([
			{ data: { user: { id: 'u_1' } }, dataState: 'streaming' },
			{ data: DATA, dataState: 'complete' },
		]);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.variables).toEqual({ id: 'u_1' });
		expect(calls[0]?.operationName).toBe('UserProfile');
		expect(calls[0]?.rootValue).toEqual(DATA);
	});

	test('query resolves with the merged result', async () => {
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: profileExecutor() },
			}),
		);
		expect(await client().query(ProfileQuery, { id: 'u_1' })).toEqual(DATA);
	});

	test('waits `delay` before each part after the first', async () => {
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: profileExecutor(), delay: 60 },
			}),
		);
		const started = performance.now();
		const arrived: number[] = [];
		for await (const _state of client().query(ProfileQuery, {
			id: 'u_1',
		}))
			arrived.push(performance.now() - started);
		expect(arrived).toHaveLength(2);
		expect(arrived[1]).toBeGreaterThanOrEqual(55);
		expect((arrived[1] ?? 0) - (arrived[0] ?? 0)).toBeGreaterThanOrEqual(50);
	});

	test('answers one JSON body without an executor', async () => {
		server.use(defaults.mockUserProfileQuery(answer, { incremental: {} }));
		expect(await states(client())).toEqual([
			{ data: DATA, dataState: 'complete' },
		]);
	});

	test('answers one JSON body without the incremental option', async () => {
		server.use(defaults.mockUserProfileQuery(answer));
		expect(await states(client())).toEqual([
			{ data: DATA, dataState: 'complete' },
		]);
	});

	test('answers JSON when the request does not accept multipart/mixed', async () => {
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: profileExecutor() },
			}),
		);
		const response = await fetch(ENDPOINT, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ query: PROFILE, variables: { id: 'u_1' } }),
		});
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toEqual({ data: DATA });
	});

	test('an operation with no @defer or @stream still answers JSON', async () => {
		const calls: IncrementalInput[] = [];
		server.use(
			defaults.mockUserQuery(answer, {
				incremental: { execute: profileExecutor(calls) },
			}),
		);
		const response = await fetch(ENDPOINT, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'multipart/mixed;deferSpec=20220824, application/json;q=0.8',
			},
			body: JSON.stringify({
				query: 'query User($id: ID!) { user(id: $id) { id name } }',
				variables: { id: 'u_1' },
			}),
		});
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toEqual({ data: DATA });
		expect(calls).toHaveLength(0);
		expect(await client().query(PlainQuery, { id: 'u_1' })).toEqual(DATA);
	});

	test('an answer with errors stays JSON', async () => {
		const calls: IncrementalInput[] = [];
		server.use(
			defaults.mockUserProfileQuery(
				() => HttpResponse.json({ errors: [{ message: 'nope' }] }),
				{ incremental: { execute: profileExecutor(calls) } },
			),
		);
		const response = await fetch(ENDPOINT, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'multipart/mixed;deferSpec=20220824',
			},
			body: JSON.stringify({ query: PROFILE, variables: { id: 'u_1' } }),
		});
		expect(await response.json()).toEqual({ errors: [{ message: 'nope' }] });
		expect(calls).toHaveLength(0);
	});

	test('an executor that answers without parts leaves the JSON answer', async () => {
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: () => ({ data: DATA }) },
			}),
		);
		expect(await states(client())).toEqual([
			{ data: DATA, dataState: 'complete' },
		]);
	});

	test('still refuses invalid variables before anything is split', async () => {
		const calls: IncrementalInput[] = [];
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: profileExecutor(calls) },
			}),
		);
		const response = await fetch(ENDPOINT, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'multipart/mixed;deferSpec=20220824',
			},
			body: JSON.stringify({ query: PROFILE, variables: {} }),
		});
		expect(response.status).toBe(400);
		expect(calls).toHaveLength(0);
	});
});

describe('the multipart answer', () => {
	test('keeps the resolver headers, with its own content-type and no content-length', async () => {
		server.use(
			defaults.mockUserProfileQuery(
				() =>
					HttpResponse.json(
						{ data: DATA },
						{ headers: { 'x-mock': '1', 'set-cookie': 'a=b' } },
					),
				{ incremental: { execute: profileExecutor() } },
			),
		);
		const response = await fetch(ENDPOINT, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'multipart/mixed',
			},
			body: JSON.stringify({ query: PROFILE, variables: { id: 'u_1' } }),
		});
		expect(response.headers.get('x-mock')).toBe('1');
		expect(response.headers.get('content-type')).toBe(
			'multipart/mixed; boundary="-"',
		);
		expect(response.headers.get('content-length')).toBeNull();
		await response.text();
	});

	test('a cancel during a delay stops: no next() after return()', async () => {
		const calls = { next: 0, return: 0 };
		const subsequentResults: AsyncIterable<{ hasNext: boolean }> = {
			[Symbol.asyncIterator]: () => ({
				next: () => {
					calls.next++;
					return Promise.resolve({ done: false, value: { hasNext: false } });
				},
				return: () => {
					calls.return++;
					return Promise.resolve({ done: true, value: undefined });
				},
			}),
		};
		const response = await incrementalAnswer(
			HttpResponse.json({ data: DATA }),
			{
				query: PROFILE,
				operationName: 'UserProfile',
				variables: { id: 'u_1' },
				request: new Request('http://localhost/graphql', {
					method: 'POST',
					headers: { accept: 'multipart/mixed' },
				}),
			},
			{
				delay: 300,
				execute: () => ({
					initialResult: { data: {}, hasNext: true },
					subsequentResults,
				}),
			},
		);
		if (!response?.body) throw new Error('no multipart answer');
		const reader = response.body.getReader();
		await reader.read();
		await reader.read();
		const pending = reader.read();
		await Bun.sleep(20);
		await reader.cancel();
		await pending;
		await Bun.sleep(350);
		expect(calls).toEqual({ next: 0, return: 1 });
	});

	const abortable = (
		signal: AbortSignal,
		counts: { next: number; return: number },
		failReturn = false,
	) =>
		incrementalAnswer(
			HttpResponse.json({ data: DATA }),
			{
				query: PROFILE,
				operationName: 'UserProfile',
				variables: { id: 'u_1' },
				request: new Request('http://localhost/graphql', {
					method: 'POST',
					headers: { accept: 'multipart/mixed' },
					signal,
				}),
			},
			{
				delay: 300,
				execute: () => ({
					initialResult: { data: {}, hasNext: true },
					subsequentResults: {
						[Symbol.asyncIterator]: () => ({
							next: () => {
								counts.next++;
								return Promise.resolve({
									done: false,
									value: { hasNext: false },
								});
							},
							return: () => {
								counts.return++;
								return failReturn
									? Promise.reject(new Error('return failed'))
									: Promise.resolve({ done: true, value: undefined });
							},
						}),
					},
				}),
			},
		);

	test('an abort during a delay settles the pending read, with no next()', async () => {
		const counts = { next: 0, return: 0 };
		const controller = new AbortController();
		const response = await abortable(controller.signal, counts);
		if (!response?.body) throw new Error('no multipart answer');
		const reader = response.body.getReader();
		await reader.read();
		await reader.read();
		const pending = reader.read();
		await Bun.sleep(20);
		controller.abort(new Error('gone'));
		await expect(pending).rejects.toThrow('gone');
		await Bun.sleep(350);
		expect(counts).toEqual({ next: 0, return: 1 });
	});

	test('an already aborted request produces nothing', async () => {
		const counts = { next: 0, return: 0 };
		// The error is held here: Bun (seen on 1.5.0) can collect the reason of
		// a signal that nothing else references before anything reads it, and
		// `signal.reason` is then `undefined`.
		const early = new Error('early');
		const response = await abortable(AbortSignal.abort(early), counts);
		if (!response?.body) throw new Error('no multipart answer');
		await expect(response.body.getReader().read()).rejects.toBe(early);
		expect(counts.next).toBe(0);
	});

	test('an iterator whose return() throws leaks no rejection', async () => {
		const counts = { next: 0, return: 0 };
		const controller = new AbortController();
		const response = await abortable(controller.signal, counts, true);
		if (!response?.body) throw new Error('no multipart answer');
		const reader = response.body.getReader();
		await reader.read();
		await reader.read();
		const pending = reader.read();
		await Bun.sleep(20);
		controller.abort(new Error('gone'));
		await expect(pending).rejects.toThrow('gone');
		expect(counts.return).toBe(1);
	});

	test('an unparsable query is left to the JSON answer', async () => {
		const response = await incrementalAnswer(
			HttpResponse.json({ data: DATA }),
			{
				query: 'query {',
				operationName: 'X',
				variables: {},
				request: new Request('http://localhost/graphql', {
					headers: { accept: 'multipart/mixed' },
				}),
			},
			{ execute: profileExecutor() },
		);
		expect(response).toBeUndefined();
	});
});

describe.if(hasGraphql17)('incrementalExecutorOf on graphql 17', () => {
	const operation = (name: string) => ({
		type: 'query' as const,
		name,
		variables: z.object({}).loose(),
		endpoint: ENDPOINT,
		invalidInput: defaults.invalidInput,
	});

	test('splits an aliased @defer end to end', async () => {
		const doc = parse(
			'query Aliased { who: user(id: "u_1") { id ... @defer { name } } }',
		) as TypedDocumentNode<{ who: { id: string; name?: string } }, never>;
		server.use(
			mockOperation<
				{ who: { id: string; name: string } },
				Record<string, never>
			>(
				operation('Aliased'),
				() => HttpResponse.json({ data: { who: { id: 'u_1', name: 'Ada' } } }),
				{ incremental: { execute: incrementalExecutorOf(schema) } },
			),
		);
		const seen: unknown[] = [];
		for await (const { data } of client().query(doc, undefined as never))
			seen.push(data);
		expect(seen.length).toBeGreaterThan(1);
		expect(seen.at(-1)).toEqual({ who: { id: 'u_1', name: 'Ada' } });
	});

	test('splits a @stream list end to end', async () => {
		const doc = parse(
			'query Streamed { users @stream(initialCount: 1) { id } }',
		) as TypedDocumentNode<{ users: { id: string }[] }, never>;
		const users = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
		server.use(
			mockOperation<{ users: { id: string }[] }, Record<string, never>>(
				operation('Streamed'),
				() => HttpResponse.json({ data: { users } }),
				{
					incremental: { execute: incrementalExecutorOf(schema) },
				},
			),
		);
		const seen: unknown[] = [];
		for await (const { data } of client().query(doc, undefined as never))
			seen.push(data);
		expect(seen.length).toBeGreaterThan(1);
		expect(seen.at(-1)).toEqual({ users });
	});
});

describe('incrementalExecutorOf', () => {
	test('is graphql 17 executor, or undefined under graphql 16', async () => {
		const execute = incrementalExecutorOf(schema);
		expect(typeof execute).toBe(hasGraphql17 ? 'function' : 'undefined');
	});
});
