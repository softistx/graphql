import { describe, expect, test } from 'bun:test';
import { ApiUnavailableError } from '../errors';
import { initial, type MergeState, merge, snapshotOf } from './merge';

/** The state after each part, in order. */
function run(...parts: unknown[]): MergeState[] {
	const states: MergeState[] = [];
	let state = initial;
	for (const part of parts) {
		state = merge(state, part);
		states.push(state);
	}
	return states;
}

const last = (...parts: unknown[]) => snapshotOf(run(...parts).at(-1) as never);

describe('graphql-js 17 format', () => {
	const first = {
		data: { user: { id: 1 } },
		pending: [{ id: '0', path: ['user'] }],
		hasNext: true,
	};

	test('merges a deferred fragment at its pending path', () => {
		expect(
			last(first, {
				incremental: [{ id: '0', data: { name: 'Ada' } }],
				completed: [{ id: '0' }],
				hasNext: false,
			}),
		).toEqual({
			data: { user: { id: 1, name: 'Ada' } },
			errors: [],
			hasNext: false,
		});
	});

	test('reaches below the pending path with subPath', () => {
		const states = run(
			{
				data: { user: { id: 1 } },
				pending: [{ id: '0', path: ['user'] }],
				hasNext: true,
			},
			{
				incremental: [
					{ id: '0', subPath: ['address'], data: { city: 'Paris' } },
				],
				hasNext: true,
			},
		);
		expect(states[1]?.data).toEqual({
			user: { id: 1, address: { city: 'Paris' } },
		});
	});

	test('appends streamed items to the pending list', () => {
		const states = run(
			{
				data: { tags: ['a'] },
				pending: [{ id: '0', path: ['tags'] }],
				hasNext: true,
			},
			{ incremental: [{ id: '0', items: ['b', 'c'] }], hasNext: true },
			{
				incremental: [{ id: '0', items: ['d'] }],
				completed: [{ id: '0' }],
				hasNext: false,
			},
		);
		expect(states.map((s) => s.data)).toEqual([
			{ tags: ['a'] },
			{ tags: ['a', 'b', 'c'] },
			{ tags: ['a', 'b', 'c', 'd'] },
		]);
		expect(states.map((s) => s.hasNext)).toEqual([true, true, false]);
	});

	test('a pending entry may arrive in a later part', () => {
		expect(
			last(
				{ data: { a: {} }, pending: [{ id: '0', path: ['a'] }], hasNext: true },
				{
					pending: [{ id: '1', path: ['a', 'b'] }],
					incremental: [{ id: '0', data: { b: {} } }],
					hasNext: true,
				},
				{ incremental: [{ id: '1', data: { c: 1 } }], hasNext: false },
			).data,
		).toEqual({ a: { b: { c: 1 } } });
	});

	test('errors of a completed entry accumulate', () => {
		const snapshot = last(first, {
			completed: [{ id: '0', errors: [{ message: 'slow field failed' }] }],
			hasNext: false,
		});
		expect(snapshot.errors).toEqual([{ message: 'slow field failed' }]);
		expect(snapshot.data).toEqual({ user: { id: 1 } });
	});

	test('an unknown pending id is an invalid response', () => {
		expect(() =>
			last(first, { incremental: [{ id: '9', data: {} }], hasNext: false }),
		).toThrow(ApiUnavailableError);
	});
});

describe('2022 format', () => {
	test('merges a deferred fragment at its path', () => {
		expect(
			last(
				{ data: { user: { id: 1 } }, hasNext: true },
				{
					incremental: [{ path: ['user'], data: { name: 'Ada' } }],
					hasNext: false,
				},
			),
		).toEqual({
			data: { user: { id: 1, name: 'Ada' } },
			errors: [],
			hasNext: false,
		});
	});

	test('places streamed items at the index their path ends with', () => {
		const states = run(
			{ data: { list: ['a'] }, hasNext: true },
			{
				incremental: [{ path: ['list', 1], items: ['b', 'c'] }],
				hasNext: true,
			},
			{ incremental: [{ path: ['list', 3], items: ['d'] }], hasNext: false },
		);
		expect(states.at(-1)?.data).toEqual({ list: ['a', 'b', 'c', 'd'] });
	});

	test('reaches into list items by index', () => {
		expect(
			last(
				{ data: { users: [{ id: 1 }, { id: 2 }] }, hasNext: true },
				{
					incremental: [{ path: ['users', 1], data: { name: 'Bo' } }],
					hasNext: false,
				},
			).data,
		).toEqual({ users: [{ id: 1 }, { id: 2, name: 'Bo' }] });
	});

	test('accumulates the errors of every entry and part', () => {
		expect(
			last(
				{ data: { a: 1 }, errors: [{ message: 'one' }], hasNext: true },
				{
					incremental: [
						{ path: [], data: { b: 2 }, errors: [{ message: 'two' }] },
					],
					errors: [{ message: 'three' }],
					hasNext: false,
				},
			).errors,
		).toEqual([{ message: 'one' }, { message: 'three' }, { message: 'two' }]);
	});

	test('a stream path with no index is an invalid response', () => {
		expect(() =>
			last(
				{ data: { list: [] }, hasNext: true },
				{ incremental: [{ path: ['list'], items: ['a'] }], hasNext: false },
			),
		).toThrow(ApiUnavailableError);
	});
});

describe('both formats', () => {
	test('merges extensions key by key', () => {
		expect(
			last(
				{ data: {}, extensions: { a: 1, b: 1 }, hasNext: true },
				{ incremental: [], extensions: { b: 2 }, hasNext: false },
			).extensions,
		).toEqual({ a: 1, b: 2 });
	});

	test('a heartbeat changes nothing', () => {
		const [one, beat] = run({ data: { a: 1 }, hasNext: true }, {});
		expect(beat).toBe(one as MergeState);
	});

	test('a missing hasNext ends the stream', () => {
		expect(last({ data: { a: 1 } }).hasNext).toBe(false);
	});

	test('never changes a former state', () => {
		const [one] = run({
			data: { user: { id: 1 } },
			pending: [{ id: '0', path: ['user'] }],
			hasNext: true,
		});
		const before = structuredClone(snapshotOf(one as MergeState));
		merge(one as MergeState, {
			incremental: [{ id: '0', data: { name: 'Ada' } }],
			hasNext: false,
		});
		expect(snapshotOf(one as MergeState)).toEqual(before);
	});

	test('shares the parts of the data a merge does not reach', () => {
		const [one, two] = run(
			{
				data: { user: { id: 1 }, other: { deep: true } },
				pending: [{ id: '0', path: ['user'] }],
				hasNext: true,
			},
			{ incremental: [{ id: '0', data: { name: 'Ada' } }], hasNext: false },
		);
		const before = one?.data as { other: unknown };
		const after = two?.data as { other: unknown };
		expect(after.other).toBe(before.other);
	});

	test('a null at the pending path is replaced by the fragment', () => {
		expect(
			last(
				{
					data: { user: null },
					pending: [{ id: '0', path: ['user'] }],
					hasNext: true,
				},
				{ incremental: [{ id: '0', data: { name: 'Ada' } }], hasNext: false },
			).data,
		).toEqual({ user: { name: 'Ada' } });
	});

	test('a part that is not an object is an invalid response', () => {
		for (const part of [null, 'x', [], 3])
			expect(() => merge(initial, part)).toThrow(ApiUnavailableError);
	});
});
