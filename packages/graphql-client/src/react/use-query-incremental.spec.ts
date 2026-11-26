import '../../test/dom';
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import type { TypedDocumentNode } from '@graphql-typed-document-node/core';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react/pure';
import { parse } from 'graphql';
import { createElement, StrictMode } from 'react';
import { useDom } from '../../test/dom';
import { flush, url, withClient } from '../../test/react';
import { normalizedCache } from '../cache/normalized-cache';
import { createGraphQLClient } from '../client';
import { ApiError } from '../errors';
import { useQuery } from './use-query';

useDom(cleanup);

type Data = { user: { id: string; name?: string } };
const UserQuery = parse(
	'query User { user { id ... @defer { name } } }',
) as TypedDocumentNode<Data, Record<string, never>>;

const encoder = new TextEncoder();
const type = 'multipart/mixed; boundary="-"; deferSpec=20220824';
const open = '---';
const part = (value: unknown) =>
	`\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(value)}\r\n---`;
const end = '--\r\n';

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

/** A GraphQL server whose multipart answers the spec feeds by hand. */
function streaming() {
	const writers: {
		write(text: string): void;
		close(): void;
	}[] = [];
	const fetch = async () => {
		let controller!: ReadableStreamDefaultController<Uint8Array>;
		const body = new ReadableStream<Uint8Array>({
			start(c) {
				controller = c;
			},
		});
		writers.push({
			write: (text) => controller.enqueue(encoder.encode(text)),
			close: () => controller.close(),
		});
		return new Response(body, { headers: { 'content-type': type } });
	};
	return { fetch, writers };
}

/** Writes to a response inside `act`, so the renders it causes are counted. */
const feed = (
	writer: { write(text: string): void; close(): void } | undefined,
	text: string,
	close = false,
) =>
	act(async () => {
		writer?.write(text);
		if (close) writer?.close();
		await flush();
	});

let consoleError: ReturnType<typeof spyOn>;
beforeEach(() => {
	consoleError = spyOn(console, 'error');
});
afterEach(() => {
	expect(consoleError).not.toHaveBeenCalled();
	consoleError.mockRestore();
});

describe('useQuery with @defer', () => {
	test('renders each part as it arrives: loading and streaming until the last', async () => {
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		expect(result.current).toMatchObject({
			loading: true,
			dataState: 'empty',
			data: undefined,
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(first));
		await waitFor(() => expect(result.current.dataState).toBe('streaming'));
		expect(result.current.loading).toBe(true);
		expect(result.current.data).toEqual({ user: { id: '1' } });
		await feed(api.writers[0], part(second) + end, true);
		await waitFor(() => expect(result.current.dataState).toBe('complete'));
		expect(result.current.loading).toBe(false);
		expect(result.current.data).toEqual({ user: { id: '1', name: 'Ada' } });
		expect(result.current.error).toBeUndefined();
	});

	test('an error in a later part is the error, beside the data so far', async () => {
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(
			api.writers[0],
			open +
				part(first) +
				part({
					completed: [{ id: '0', errors: [{ message: 'late' }] }],
					hasNext: false,
				}) +
				end,
			true,
		);
		await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiError));
		expect(result.current.data).toEqual({ user: { id: '1' } });
		expect(result.current.loading).toBe(false);
		expect(result.current.dataState).toBe('complete');
	});

	test('a 401 in a part calls onUnauthenticated once', async () => {
		const api = streaming();
		const calls: unknown[] = [];
		const client = createGraphQLClient({
			url,
			fetch: api.fetch,
			onUnauthenticated: (error) => {
				calls.push(error);
			},
		});
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(
			api.writers[0],
			open +
				part(first) +
				part({
					completed: [
						{
							id: '0',
							errors: [
								{
									message: 'Signed out',
									extensions: { http: { status: 401 } },
								},
							],
						},
					],
					hasNext: false,
				}) +
				end,
			true,
		);
		await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiError));
		expect(calls).toHaveLength(1);
	});

	test('with a cache, the parts show before the cache holds the whole result', async () => {
		const api = streaming();
		const client = createGraphQLClient({
			url,
			fetch: api.fetch,
			cache: normalizedCache(),
		});
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(first));
		await waitFor(() =>
			expect(result.current.data).toEqual({ user: { id: '1' } }),
		);
		expect(result.current).toMatchObject({
			dataState: 'streaming',
			loading: true,
		});
		await feed(api.writers[0], part(second) + end, true);
		await waitFor(() => expect(result.current.data?.user.name).toBe('Ada'));
		expect(result.current).toMatchObject({
			dataState: 'complete',
			loading: false,
		});
	});

	test('refetch reads the parts again', async () => {
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(first) + part(second) + end, true);
		await waitFor(() => expect(result.current.data?.user.name).toBe('Ada'));
		let refetched!: Promise<unknown>;
		act(() => {
			refetched = result.current.refetch();
		});
		await waitFor(() => expect(api.writers).toHaveLength(2));
		await feed(
			api.writers[1],
			open +
				part({ ...first, data: { user: { id: '1' } } }) +
				part({
					incremental: [{ id: '0', data: { name: 'Grace' } }],
					hasNext: false,
				}) +
				end,
			true,
		);
		await act(async () => {
			await refetched;
		});
		await waitFor(() => expect(result.current.data?.user.name).toBe('Grace'));
		expect(result.current.dataState).toBe('complete');
		expect(result.current.loading).toBe(false);
	});

	test('a refetch keeps the previous whole result, complete and loading, until the new one is whole', async () => {
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(first) + part(second) + end, true);
		await waitFor(() => expect(result.current.dataState).toBe('complete'));
		let refetched!: Promise<unknown>;
		act(() => {
			refetched = result.current.refetch();
		});
		expect(result.current).toMatchObject({
			dataState: 'complete',
			loading: true,
			data: { user: { id: '1', name: 'Ada' } },
		});
		await waitFor(() => expect(api.writers).toHaveLength(2));
		await feed(api.writers[1], open + part(first));
		// The first part of the new result is not shown over the whole one.
		expect(result.current).toMatchObject({
			dataState: 'complete',
			loading: true,
			data: { user: { id: '1', name: 'Ada' } },
		});
		await feed(
			api.writers[1],
			part({
				incremental: [{ id: '0', data: { name: 'Grace' } }],
				completed: [{ id: '0' }],
				hasNext: false,
			}) + end,
			true,
		);
		await act(async () => {
			await refetched;
		});
		expect(result.current).toMatchObject({
			dataState: 'complete',
			loading: false,
			data: { user: { id: '1', name: 'Grace' } },
		});
	});

	test('a refetch with a cache holds the new parts back from the cache too', async () => {
		const Aged = parse(
			'query Aged { user { id age ... @defer { name } } }',
		) as TypedDocumentNode<
			{ user: { id: string; age: number; name?: string } },
			Record<string, never>
		>;
		const aged = (age: number) => ({
			data: { user: { __typename: 'User', id: '1', age } },
			pending: [{ id: '0', path: ['user'] }],
			hasNext: true,
		});
		const api = streaming();
		const client = createGraphQLClient({
			url,
			fetch: api.fetch,
			cache: normalizedCache(),
		});
		const { result } = renderHook(() => useQuery(Aged), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(aged(1)) + part(second) + end, true);
		await waitFor(() => expect(result.current.dataState).toBe('complete'));
		let refetched!: Promise<unknown>;
		act(() => {
			refetched = result.current.refetch();
		});
		await waitFor(() => expect(api.writers).toHaveLength(2));
		await feed(api.writers[1], open + part(aged(2)));
		// No new field beside an old deferred one, on screen or in the cache.
		expect(result.current.data?.user).toMatchObject({ age: 1, name: 'Ada' });
		expect(client.cache?.read(Aged, {})?.user).toMatchObject({
			age: 1,
			name: 'Ada',
		});
		await feed(
			api.writers[1],
			part({
				incremental: [{ id: '0', data: { name: 'Grace' } }],
				completed: [{ id: '0' }],
				hasNext: false,
			}) + end,
			true,
		);
		await act(async () => {
			await refetched;
		});
		expect(result.current.data?.user).toMatchObject({ age: 2, name: 'Grace' });
		expect(client.cache?.read(Aged, {})?.user).toMatchObject({
			age: 2,
			name: 'Grace',
		});
	});

	test('in StrictMode the first request is aborted and the second streams then completes', async () => {
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const inner = withClient(client);
		const wrapper = ({ children }: { children: React.ReactNode }) =>
			createElement(StrictMode, null, inner({ children }));
		const { result } = renderHook(() => useQuery(UserQuery), { wrapper });
		await waitFor(() => expect(api.writers.length).toBeGreaterThanOrEqual(1));
		const last = () => api.writers.at(-1);
		await feed(last() as never, open + part(first));
		await waitFor(() => expect(result.current.dataState).toBe('streaming'));
		await feed(last() as never, part(second) + end, true);
		await waitFor(() => expect(result.current.dataState).toBe('complete'));
		expect(result.current).toMatchObject({
			loading: false,
			data: { user: { id: '1', name: 'Ada' } },
		});
	});

	test('new variables start again at empty', async () => {
		const Named = parse(
			'query Named($id: ID!) { user(id: $id) { id ... @defer { name } } }',
		) as TypedDocumentNode<Data, { id: string }>;
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const { result, rerender } = renderHook(
			({ id }) => useQuery(Named, { id }),
			{ wrapper: withClient(client), initialProps: { id: '1' } },
		);
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(first) + part(second) + end, true);
		await waitFor(() => expect(result.current.dataState).toBe('complete'));
		rerender({ id: '2' });
		expect(result.current).toMatchObject({
			dataState: 'empty',
			loading: true,
			data: undefined,
		});
		await waitFor(() => expect(api.writers).toHaveLength(2));
	});

	test('a request that fails before any part is empty, not loading', async () => {
		const client = createGraphQLClient({
			url,
			fetch: async () => new Response(null, { status: 503 }),
			retry: false,
		});
		const { result } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(result.current.error).toBeDefined());
		expect(result.current).toMatchObject({
			dataState: 'empty',
			loading: false,
			data: undefined,
		});
	});

	test('a plain query goes from empty to complete', async () => {
		const Plain = parse('query P { user { id } }') as TypedDocumentNode<
			{ user: { id: string } },
			Record<string, never>
		>;
		const client = createGraphQLClient({
			url,
			fetch: async () => Response.json({ data: { user: { id: '1' } } }),
		});
		const { result } = renderHook(() => useQuery(Plain), {
			wrapper: withClient(client),
		});
		expect(result.current).toMatchObject({ dataState: 'empty', loading: true });
		await waitFor(() => expect(result.current.dataState).toBe('complete'));
		expect(result.current).toMatchObject({
			loading: false,
			data: { user: { id: '1' } },
		});
	});

	test('unmounting mid-stream stops the request quietly', async () => {
		const api = streaming();
		const client = createGraphQLClient({ url, fetch: api.fetch });
		const { unmount } = renderHook(() => useQuery(UserQuery), {
			wrapper: withClient(client),
		});
		await waitFor(() => expect(api.writers).toHaveLength(1));
		await feed(api.writers[0], open + part(first));
		await flush();
		unmount();
		await flush();
	});
});
