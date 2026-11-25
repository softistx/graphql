import { describe, expect, test } from 'bun:test';
import { buildSchema, parse } from 'graphql';
import type { z } from 'zod';
import { plugin } from './index';

/** No module is read: the run does not depend on the working directory. */
const config = {};
const info = { outputFile: 'defer.ts' };

const schema = buildSchema(`
	type User { id: ID! name: String! email: String! friends: [User!]! }
	type Query { me: User! users: [User!]! }
`);

/** The schemas the plugin writes for `source`, by exported name. */
async function build(source: string): Promise<Record<string, z.ZodType>> {
	const out = await plugin(schema, [{ document: parse(source) }], config, info);
	const body = new Bun.Transpiler({ loader: 'ts' })
		.transformSync(out.replace(/^import .*$/gm, ''))
		.replaceAll(/^export /gm, '');
	const names = [...body.matchAll(/^const (z\w+) =/gm)].map(([, name]) => name);
	const { z } = await import('zod');
	return new Function('z', `${body}\nreturn { ${names.join(', ')} };`)(
		z,
	) as Record<string, z.ZodType>;
}

const me = { id: 'u_1', name: 'Al', email: 'a@b.c' };

describe('@defer in a result schema', () => {
	test('a deferred fragment spread leaves its fields out until they arrive', async () => {
		const { zMeQuery, zNameFragment } = await build(`
			query Me { me { id ...Name @defer } }
			fragment Name on User { name email }
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(true);
		expect(zMeQuery?.parse({ me })).toEqual({ me });
		expect(zMeQuery?.safeParse({ me: { name: 'Al' } }).success).toBe(false);
		// The fragment itself, parsed on its own, still needs its fields.
		expect(zNameFragment?.safeParse({}).success).toBe(false);
	});

	test('a deferred inline fragment, with a label or a condition, is optional', async () => {
		const { zMeQuery } = await build(`
			query Me($d: Boolean!) {
				me { id ... on User @defer(label: "a") { name } ... @defer(if: $d) { email } }
			}
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(true);
		expect(zMeQuery?.parse({ me })).toEqual({ me });
	});

	test('a nested defer is optional at every level, its sub-fields kept', async () => {
		const { zMeQuery } = await build(`
			query Me {
				me { id ... @defer { friends { id ... @defer { name } } } }
			}
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(true);
		expect(
			zMeQuery?.safeParse({ me: { id: 'u_1', friends: [{ id: 'u_2' }] } })
				.success,
		).toBe(true);
		// `id` is selected outside every defer: always there.
		expect(
			zMeQuery?.safeParse({ me: { id: 'u_1', friends: [{}] } }).success,
		).toBe(false);
	});

	test('@defer(if: false) never defers: its fields are required', async () => {
		const { zMeQuery } = await build(`
			query Me { me { id ... @defer(if: false) { name } } }
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(false);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1', name: 'Al' } }).success).toBe(
			true,
		);
	});

	test('@defer(if: true) on a fragment spread defers it', async () => {
		const { zMeQuery } = await build(`
			query Me { me { id ...Name @defer(if: true) } }
			fragment Name on User { name email }
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(true);
	});

	test('@defer(if: false) on a fragment spread keeps its fields required', async () => {
		const { zMeQuery } = await build(`
			query Me { me { id ...Name @defer(if: false) } }
			fragment Name on User { name email }
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(false);
		expect(zMeQuery?.parse({ me })).toEqual({ me });
	});

	test('a field under a literal @skip(if: false) stays optional', async () => {
		const { zMeQuery } = await build(`
			query Me { me { id name @skip(if: false) } }
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(true);
	});

	test('a field also selected outside the defer stays required', async () => {
		const { zMeQuery } = await build(`
			query Me { me { id name ... @defer { name email } } }
		`);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1' } }).success).toBe(false);
		expect(zMeQuery?.safeParse({ me: { id: 'u_1', name: 'Al' } }).success).toBe(
			true,
		);
	});

	test('a fragment definition holding a defer has its fields optional', async () => {
		const { zCardFragment } = await build(`
			fragment Card on User { id ... @defer { email } }
		`);
		expect(zCardFragment?.safeParse({ id: 'u_1' }).success).toBe(true);
	});

	test('@stream keeps the element schema, the list valid at any length', async () => {
		const { zUsersQuery } = await build(`
			query Users { users @stream(initialCount: 1) { id name } }
		`);
		expect(zUsersQuery?.safeParse({ users: [] }).success).toBe(true);
		expect(
			zUsersQuery?.safeParse({ users: [{ id: 'u_1', name: 'A' }] }).success,
		).toBe(true);
		expect(zUsersQuery?.safeParse({ users: [{ id: 'u_1' }] }).success).toBe(
			false,
		);
	});
});
