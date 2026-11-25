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
import { ENDPOINT, schema } from '../../test/fixture';
import type { UserProfileQuery, UserQuery } from '../../test/graphql';
import * as defaults from '../../test/msw';
import { setupFetchNetwork } from '../../test/network';
import {
	type IncrementalExecutor,
	type IncrementalInput,
	incrementalExecutorOf,
} from './mock-incremental';

// The generated handlers, served by msw's network in this process and read by
// graphql-client's `queryIncremental`.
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
	const seen: { data: unknown; hasNext: boolean }[] = [];
	for await (const { data, hasNext } of client.queryIncremental(ProfileQuery, {
		id: 'u_1',
	}))
		seen.push({ data, hasNext });
	return seen;
}

const client = () => createGraphQLClient({ url: ENDPOINT });

describe('a query handler with incremental delivery', () => {
	test('answers queryIncremental part by part from the resolver data', async () => {
		const calls: IncrementalInput[] = [];
		server.use(
			defaults.mockUserProfileQuery(answer, {
				incremental: { execute: profileExecutor(calls) },
			}),
		);
		const seen = await states(client());
		expect(seen).toEqual([
			{ data: { user: { id: 'u_1' } }, hasNext: true },
			{ data: DATA, hasNext: false },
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
		for await (const _state of client().queryIncremental(ProfileQuery, {
			id: 'u_1',
		}))
			arrived.push(performance.now() - started);
		expect(arrived).toHaveLength(2);
		expect(arrived[1]).toBeGreaterThanOrEqual(55);
		expect((arrived[1] ?? 0) - (arrived[0] ?? 0)).toBeGreaterThanOrEqual(50);
	});

	test('answers one JSON body without an executor', async () => {
		server.use(defaults.mockUserProfileQuery(answer, { incremental: {} }));
		expect(await states(client())).toEqual([{ data: DATA, hasNext: false }]);
	});

	test('answers one JSON body without the incremental option', async () => {
		server.use(defaults.mockUserProfileQuery(answer));
		expect(await states(client())).toEqual([{ data: DATA, hasNext: false }]);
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
		expect(await states(client())).toEqual([{ data: DATA, hasNext: false }]);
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

describe('incrementalExecutorOf', () => {
	test('is graphql 17 executor, or undefined under graphql 16', async () => {
		const has =
			typeof (graphqlJs as { experimentalExecuteIncrementally?: unknown })
				.experimentalExecuteIncrementally === 'function';
		const execute = incrementalExecutorOf(schema);
		expect(typeof execute).toBe(has ? 'function' : 'undefined');
	});
});
