import type { ApiErrorEntry } from '../errors';
import { ApiUnavailableError } from '../errors';
import type { Snapshot } from './result';

type Key = string | number;
type Path = readonly Key[];

/**
 * The parts merged so far. `data` is `undefined` until the first part;
 * `pending` maps the ids of graphql-js 17's `pending` entries to their paths.
 */
export interface MergeState extends Snapshot {
	readonly pending: ReadonlyMap<string, Path>;
}

export const initial: MergeState = {
	data: undefined,
	errors: [],
	hasNext: true,
	pending: new Map(),
};

/**
 * One part merged into the state, and the state it makes; the given one is
 * untouched, and so is every object a former state holds.
 *
 * Both formats are read, entry by entry: graphql-js 17's (`pending` with an
 * `id` and a `path`; `incremental` entries naming their `id` and an optional
 * `subPath`, holding `data` or `items`; `completed`) and the 2022 one
 * (`incremental` entries with a `path`, holding `data` or `items`, where an
 * `items` path ends with the index of the first item). `errors` and
 * `extensions` accumulate. An empty object, a server's heartbeat, changes
 * nothing and returns the state itself.
 */
export function merge(state: MergeState, part: unknown): MergeState {
	if (!isRecord(part)) throw invalid('a part is not an object');
	if (Object.keys(part).length === 0) return state;
	const pending = new Map(state.pending);
	for (const entry of list(part['pending'])) {
		const { id, path } = isRecord(entry) ? entry : { id: 0, path: 0 };
		if (typeof id !== 'string' || !isPath(path))
			throw invalid('a pending entry has no id and path');
		pending.set(id, path);
	}
	let data = state.data;
	if (data === undefined && 'data' in part) data = part['data'] ?? null;
	const errors = [...state.errors, ...errorsOf(part)];
	let extensions = extensionsOf(state.extensions, part);
	for (const entry of list(part['incremental'])) {
		if (!isRecord(entry))
			throw invalid('an incremental entry is not an object');
		data = apply(data, entry, pending);
		errors.push(...errorsOf(entry));
		extensions = extensionsOf(extensions, entry);
	}
	for (const entry of list(part['completed'])) {
		if (!isRecord(entry)) throw invalid('a completed entry is not an object');
		errors.push(...errorsOf(entry));
		if (typeof entry['id'] === 'string') pending.delete(entry['id']);
	}
	return {
		data,
		errors,
		...(extensions && { extensions }),
		hasNext: part['hasNext'] === true,
		pending,
	};
}

/** The state without its bookkeeping: what a caller is given. */
export function snapshotOf(state: MergeState): Snapshot {
	const { pending: _pending, ...snapshot } = state;
	return snapshot;
}

function apply(
	data: unknown,
	entry: Record<string, unknown>,
	pending: ReadonlyMap<string, Path>,
): unknown {
	const id = entry['id'];
	if (id !== undefined) {
		const base = typeof id === 'string' ? pending.get(id) : undefined;
		if (!base) throw invalid(`an incremental entry names no pending id: ${id}`);
		const sub = entry['subPath'];
		const path = [...base, ...(isPath(sub) ? sub : [])];
		if ('items' in entry)
			return update(data, path, (list) => append(list, entry['items']));
		return update(data, path, (target) => mergeValue(target, entry['data']));
	}
	const path = entry['path'];
	if (!isPath(path)) throw invalid('an incremental entry has no id nor path');
	if ('items' in entry) {
		const at = path[path.length - 1];
		if (typeof at !== 'number')
			throw invalid('a stream path ends with no index');
		return update(data, path.slice(0, -1), (list) =>
			place(list, at, entry['items']),
		);
	}
	return update(data, path, (target) => mergeValue(target, entry['data']));
}

/** `node` with `fn` applied to what `path` reaches: only that path is copied. */
function update(
	node: unknown,
	path: Path,
	fn: (target: unknown) => unknown,
): unknown {
	const [key, ...rest] = path;
	if (key === undefined) return fn(node);
	if (Array.isArray(node)) {
		const copy = [...node];
		copy[key as number] = update(node[key as number], rest, fn);
		return copy;
	}
	// A parent nulled by an error: nothing to merge into.
	if (!isRecord(node)) return node;
	return { ...node, [key]: update(node[key], rest, fn) };
}

function mergeValue(target: unknown, source: unknown): unknown {
	if (isRecord(target) && isRecord(source)) {
		const merged: Record<string, unknown> = { ...target };
		for (const [key, value] of Object.entries(source))
			merged[key] = key in target ? mergeValue(target[key], value) : value;
		return merged;
	}
	if (
		Array.isArray(target) &&
		Array.isArray(source) &&
		target.length === source.length
	)
		return target.map((item, index) => mergeValue(item, source[index]));
	return source;
}

function append(target: unknown, items: unknown): unknown {
	if (!Array.isArray(target) || !Array.isArray(items))
		throw invalid('streamed items have no list');
	return [...target, ...items];
}

function place(target: unknown, at: number, items: unknown): unknown {
	if (!Array.isArray(target) || !Array.isArray(items))
		throw invalid('streamed items have no list');
	const copy = [...target];
	items.forEach((item, index) => {
		copy[at + index] = item;
	});
	return copy;
}

function errorsOf(part: Record<string, unknown>): ApiErrorEntry[] {
	return list(part['errors']) as ApiErrorEntry[];
}

function extensionsOf(
	known: Record<string, unknown> | undefined,
	part: Record<string, unknown>,
): Record<string, unknown> | undefined {
	const added = part['extensions'];
	if (!isRecord(added)) return known;
	return { ...known, ...added };
}

function list(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function isPath(value: unknown): value is Path {
	return (
		Array.isArray(value) &&
		value.every((key) => typeof key === 'string' || typeof key === 'number')
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(reason: string): ApiUnavailableError {
	return new ApiUnavailableError('invalid-response', {
		cause: new TypeError(`Incremental delivery: ${reason}`),
	});
}
