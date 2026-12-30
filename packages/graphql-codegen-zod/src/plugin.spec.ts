import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import {
	constraintTypeDefs,
	withValidation,
} from '@softistx/graphql-validation';
import {
	buildClientSchema,
	buildSchema,
	type GraphQLScalarType,
	graphql,
	introspectionFromSchema,
	parse,
} from 'graphql';
import { z } from 'zod';
import { documents, schema, sdl } from '../test/fixture';
import { formatSchemas } from '../test/formats';
import * as generatedModule from '../test/generated';
import { scalarSchemas } from '../test/scalars';
import { skuSchema } from '../test/sku';
import { config, generated, info } from '../test/write-generated';
import { type CodegenZodConfig, plugin } from './index';

const GENERATED = new URL('../test/generated.ts', import.meta.url);
const schemas = generatedModule as unknown as Record<string, z.ZodType>;

/** What each resolver of the served schema last received, by field. */
const received = new Map<string, unknown>();

/** The fixture's schema served behind withValidation, resolvers answering. */
function server() {
	const schema = buildSchema(sdl);
	// DateTime decodes as a server with @softistx/graphql-scalars does.
	// graphql 17 reads coerceInputValue, graphql 16 parseValue.
	const dateTime = schema.getType('DateTime') as GraphQLScalarType & {
		coerceInputValue?: (value: unknown) => unknown;
	};
	const decode = (value: unknown) => scalarSchemas.DateTime.parse(value);
	dateTime.parseValue = decode;
	dateTime.coerceInputValue = decode;
	const answers: Record<string, unknown> = {
		user: { id: 'u_1', name: 'n' },
		users: [],
		reach: true,
		signUp: { id: 'u_1', name: 'n' },
		groups: true,
		log: true,
		rate: true,
		order: true,
		search: [
			{
				__typename: 'User',
				id: 'u_1',
				name: 'n',
				joined: '2020-01-01T00:00:00Z',
			},
			{
				__typename: 'Post',
				id: 'p_1',
				title: 'T',
				author: { id: 'u_1', name: 'n' },
			},
		],
		node: { __typename: 'Post', id: 'p_1', title: 'T' },
	};
	for (const root of [schema.getQueryType(), schema.getMutationType()]) {
		for (const field of Object.values(root?.getFields() ?? {})) {
			field.resolve = (_source, args) => {
				received.set(field.name, args);
				return answers[field.name];
			};
		}
	}
	// The application's formats, as the generated file imports them.
	return withValidation(schema, {
		formats: { ...formatSchemas, sku: skuSchema },
	});
}

const source = documents[0]?.document.loc?.source.body ?? '';

describe('the generated file', () => {
	test('is what the plugin writes', async () => {
		if ((await readFile(GENERATED, 'utf8')) !== (await generated())) {
			throw new Error(
				'test/generated.ts is stale: run `bun run generated:write` in packages/graphql-codegen-zod.',
			);
		}
	});

	test('refuses on the client what the server refuses, operation by operation', async () => {
		const served = server();
		const cases: [string, string, Record<string, unknown>][] = [
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'nope', name: 'Al' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'A' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', age: 12 } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', tags: [] } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', tags: 'toolongtag' } },
			],
			// A single input object for a list, as graphql wraps it.
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						contacts: { phone: '0612345678' },
					},
				},
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', contacts: { phone: '06' } } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						contacts: { phone: '0612345678', email: 'a@b.co' },
					},
				},
			],
			// graphql never wraps a null: a non-null list refuses it.
			[
				'Log',
				'zLogQueryVariables',
				{ at: '2020-01-01T00:00:00Z', groups: { name: 'Ops' } },
			],
			['Log', 'zLogQueryVariables', { at: null, groups: [] }],
			['Log', 'zLogQueryVariables', { at: [], groups: null }],
			['Log', 'zLogQueryVariables', { at: [], groups: [], nested: [null] }],
			[
				'Log',
				'zLogQueryVariables',
				{ at: [], groups: [], nested: { name: 'Ops' } },
			],
			['Log', 'zLogQueryVariables', { at: [null], groups: [null] }],
			// Through a cycle, at any depth.
			[
				'Groups',
				'zGroupsQueryVariables',
				{ where: { name: 'Ops', members: { person: 'Al' } } },
			],
			[
				'Groups',
				'zGroupsQueryVariables',
				{
					where: {
						name: 'Ops',
						members: {
							group: {
								name: 'Sub',
								members: { person: 'Bo' },
								since: '2020-01-01T00:00:00Z',
							},
						},
					},
				},
			],
			[
				'Groups',
				'zGroupsQueryVariables',
				{ where: { name: 'Ops', members: { person: 'A' } } },
			],
			[
				'Groups',
				'zGroupsQueryVariables',
				{
					where: {
						name: 'Ops',
						members: { group: { name: 'S', members: [] } },
					},
				},
			],
			[
				'Groups',
				'zGroupsQueryVariables',
				{
					where: {
						name: 'Ops',
						members: { group: { name: 'Sub', since: 'nope' } },
					},
				},
			],
			[
				'Groups',
				'zGroupsQueryVariables',
				{
					where: { name: 'Ops', members: [{ person: 'Al' }, { person: 'Bo' }] },
				},
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						prefs: { dates: '2020-01-01T00:00:00Z' },
					},
				},
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', prefs: { dates: 'nope' } } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', address: { street: 'S' } } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						address: { street: 'Main', zip: '7500' },
					},
				},
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						role: 'ADMIN',
						birth: '2020-01-01T00:00:00Z',
					},
				},
			],
			['User', 'zUserQueryVariables', { id: 'abc' }],
			['User', 'zUserQueryVariables', { id: 'ab' }],
			['Users', 'zUsersQueryVariables', {}],
			// graphql's Int is 32-bit.
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', prefs: { grid: 2 ** 31 } } },
			],
			['Users', 'zUsersQueryVariables', { name: 'nick', first: 50 }],
			['Users', 'zUsersQueryVariables', { name: 'bob' }],
			['Users', 'zUsersQueryVariables', { first: 0 }],
			['Rate', 'zRateMutationVariables', { score: 1.5, id: 'abc' }],
			['Rate', 'zRateMutationVariables', { score: 1.2, id: 'abc' }],
			['Rate', 'zRateMutationVariables', { score: 1, id: 'a' }],
			// graphql refuses a field the input type does not define.
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', extra: 1 } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						prefs: { tags: ['ab'], grid: [[1, null]] },
					},
				},
			],
			// A list too long with an invalid item: zod 4.6.6 stops at its size.
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						skus: ['bad', 'SKU-0002', 'SKU-0003'],
					},
				},
			],
			['Reach', 'zReachQueryVariables', { c: { email: 'a@b.co' } }],
			['Reach', 'zReachQueryVariables', { c: { phone: '123' } }],
			[
				'Reach',
				'zReachQueryVariables',
				{ c: { email: 'a@b.co', phone: '123456' } },
			],
			['Reach', 'zReachQueryVariables', { c: {} }],
			['ReachEmail', 'zReachEmailQueryVariables', { e: 'a@b.co' }],
			['ReachEmail', 'zReachEmailQueryVariables', { e: 'nope' }],
			// The application's own formats, and the rules chained on them.
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: { email: 'a@b.co', name: 'Al', handle: 'al-b', country: 'FR' },
				},
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', handle: 'Al B' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', handle: 'a-very-long-one' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', country: 'fr' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', country: 'FRA' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', skus: 'SKU-0001' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{ input: { email: 'a@b.co', name: 'Al', skus: 'SKU-1' } },
			],
			[
				'SignUp',
				'zSignUpMutationVariables',
				{
					input: {
						email: 'a@b.co',
						name: 'Al',
						skus: ['SKU-0001', 'SKU-0002', 'SKU-0003'],
					},
				},
			],
			['Order', 'zOrderMutationVariables', { sku: 'SKU-0001' }],
			['Order', 'zOrderMutationVariables', { sku: 'sku-0001' }],
		];
		for (const [operationName, schema, variableValues] of cases) {
			const result = await graphql({
				schema: served,
				source,
				operationName,
				variableValues,
			});
			const client = schemas[schema]?.safeParse(variableValues).success;
			expect([operationName, variableValues, client]).toEqual([
				operationName,
				variableValues,
				result.errors === undefined,
			]);
		}
	});

	test('parses arguments into what the resolver receives', async () => {
		const served = server();
		const sent = {
			input: { email: 'a@b.co', name: 'Al', address: { street: 'Main' } },
		};
		await graphql({
			schema: served,
			source,
			operationName: 'SignUp',
			variableValues: sent,
		});
		expect(received.get('signUp')).toEqual(
			schemas['zMutationSignUpArgs']?.parse(sent),
		);
		await graphql({
			schema: served,
			source,
			operationName: 'Users',
			variableValues: {},
		});
		expect(received.get('users')).toEqual(
			schemas['zQueryUsersArgs']?.parse({
				filter: { and: [{}] },
				first: 5,
			}),
		);
	});

	test('is stricter than graphql on one coercion, on purpose: an Int for an ID', async () => {
		const result = await graphql({
			schema: server(),
			source,
			operationName: 'User',
			variableValues: { id: 12345 },
		});
		expect(result.errors).toBeUndefined();
		expect(
			schemas['zUserQueryVariables']?.safeParse({ id: 12345 }).success,
		).toBe(false);
	});

	test('takes a single value for a list of scalars, as graphql does', async () => {
		const served = server();
		const input = {
			email: 'a@b.co',
			name: 'Al',
			tags: 'ok',
			prefs: { grid: 1 },
		};
		const result = await graphql({
			schema: served,
			source,
			operationName: 'SignUp',
			variableValues: { input },
		});
		expect(result.errors).toBeUndefined();
		const parsed = schemas['zMutationSignUpArgs']?.parse({ input });
		expect(received.get('signUp')).toEqual(parsed);
		// A single value a rule refuses: the client's issue is the server's,
		// same path, same message.
		const refused = { ...input, tags: 'toolongtag' };
		const answer = await graphql({
			schema: served,
			source,
			operationName: 'SignUp',
			variableValues: { input: refused },
		});
		const client = schemas['zSignUpMutationVariables']?.safeParse({
			input: refused,
		});
		const issue = client?.error?.issues[0];
		const issues = answer.errors?.[0]?.extensions['issues'] as
			| readonly { readonly message: string }[]
			| undefined;
		expect([issue?.path, issue?.message]).toEqual([
			['input', 'tags', 0],
			issues?.[0]?.message,
		]);
		expect(issue?.message).toBeDefined();
	});

	test('refuses a list too long as the server does, its items included, whatever zod', async () => {
		// The union only shapes the value; the list's own schema, the
		// server's, parses it once. zod 4.6.6 stops an oversized array before
		// its items (only too_big), 4.6.5 reports its items first: either
		// way the client says what the server says.
		const served = server();
		for (const skus of [
			['SKU-0001', 'SKU-0002', 'SKU-0003'],
			['bad', 'SKU-0002', 'SKU-0003'],
			'bad',
		]) {
			const input = { email: 'a@b.co', name: 'Al', skus };
			const answer = await graphql({
				schema: served,
				source,
				operationName: 'SignUp',
				variableValues: { input },
			});
			const client = schemas['zSignUpMutationVariables']?.safeParse({
				input,
			});
			const issues = answer.errors?.[0]?.extensions['issues'] as
				| readonly { readonly path: PropertyKey[]; readonly message: string }[]
				| undefined;
			expect(issues?.length).toBeGreaterThan(0);
			expect(
				client?.error?.issues.map(({ path, message }) => [path, message]),
			).toEqual(issues?.map(({ path, message }) => [path, message]));
			expect(client?.error?.issues.map(({ code }) => code)).not.toContain(
				'invalid_union',
			);
		}
	});

	test('refuses a wrong-typed item, or a single value, at its own path, as the server does', async () => {
		// The list's own schema parses the items: a wrong-typed one is
		// `invalid_type` at its index, a single value at `[0]`, never
		// `Invalid input` at the list's path.
		const served = server();
		const cases: [unknown, (string | number)[]][] = [
			[5, ['input', 'tags', 0]],
			[
				['a', 5],
				['input', 'tags', 1],
			],
		];
		for (const [tags, path] of cases) {
			const input = { email: 'a@b.co', name: 'Al', tags };
			const answer = await graphql({
				schema: served,
				source,
				operationName: 'SignUp',
				variableValues: { input },
			});
			expect(answer.errors?.length).toBeGreaterThan(0);
			const client = schemas['zSignUpMutationVariables']?.safeParse({ input });
			expect(
				client?.error?.issues.map(({ code, path }) => [code, path]),
			).toEqual([['invalid_type', path]]);
		}
	});

	test('types the arguments a resolver receives: the server parses them through the same rules', () => {
		expect(schemas['zQueryUsersArgs']?.parse({})).toEqual({ first: 10 });
		expect(
			schemas['zMutationSignUpArgs']?.parse({
				input: { email: 'a@b.co', name: 'Al' },
			}),
		).toEqual({
			input: {
				email: 'a@b.co',
				name: 'Al',
				role: 'USER',
				prefs: { tags: ['x'], grid: [[1]], owner: '7', ids: ['1'] },
				tags: ['new'],
				handle: 'new-user',
			},
		});
		expect(schemas['zContact']?.safeParse({ email: 'a@b.co' }).success).toBe(
			true,
		);
		expect(
			schemas['zContact']?.safeParse({ email: 'a@b.co', phone: '123456' })
				.success,
		).toBe(false);
		expect(
			schemas['zFilter']?.safeParse({ and: [{ and: [{ name: 'x' }] }] })
				.success,
		).toBe(false);
	});
});

const tiny = (body: string) => buildSchema(`${constraintTypeDefs}\n${body}`);

describe('plugin', () => {
	test('refuses a schema withValidation refuses, with its message', async () => {
		const schema = tiny(
			'type Query { a(n: Int @constraint(minLength: 1)): Int }',
		);
		await expect(plugin(schema, [])).rejects.toThrow(
			'@constraint(minLength) on Query.a(n:) needs a String or an ID, not Int.',
		);
	});

	test('fails on a custom scalar it cannot map, naming it', async () => {
		const schema = tiny('scalar Money\ntype Query { a(m: Money): Int }');
		await expect(plugin(schema, [])).rejects.toThrow(
			'@softistx/graphql-codegen-zod: the scalar Money is not in zodScalars, and no scalarSchemas is set.',
		);
		await expect(
			plugin(schema, [], { zodScalars: { Money: 'moneySchema' } }),
		).rejects.toThrow("write it '<module>#<export>'");
	});

	test('imports a mapped scalar, aliasing two exports of one name', async () => {
		const schema = tiny(
			'scalar Money\nscalar Cost\ninput I { m: Money!, c: Cost! }\ntype Query { a: Int }',
		);
		const out = await plugin(schema, [], {
			zodScalars: { Money: './money#schema', Cost: './cost#schema' },
		});
		expect(out).toContain('import { schema } from "./money";');
		expect(out).toContain('import { schema as schema2 } from "./cost";');
		expect(out).toContain('\tm: schema,\n\tc: schema2,');
	});

	test('checks a scalar against the scalarSchemas record when it can load it', async () => {
		const schema = tiny(
			'scalar DateTime\nscalar Money\ninput I { d: DateTime, m: Money }\ntype Query { a: Int }',
		);
		await expect(
			plugin(
				schema,
				[],
				{ scalarSchemas: './scalars.ts' },
				{ outputFile: 'test/out.ts' },
			),
		).rejects.toThrow(
			"the scalar Money is neither in zodScalars nor in ./scalars.ts's scalarSchemas",
		);
	});

	test('names as the typescript plugins do, honouring their options', async () => {
		const schema = tiny(
			'input sign_upInput { a: Int }\ntype Query { find_user(x: Int): Int }',
		);
		const operations = [
			{ document: parse('query findUserQuery($x: Int) { find_user(x: $x) }') },
		];
		const out = await plugin(schema, operations, {});
		expect(out).toContain('export const zSign_UpInput = ');
		expect(out).toContain('export type QueryFind_UserArgs = ');
		expect(out).toContain('export type FindUserQueryQueryVariables = ');
		const custom = await plugin(schema, operations, {
			namingConvention: 'keep',
			typesPrefix: 'I',
			schemaPrefix: 'schema',
			addUnderscoreToArgsType: true,
			dedupeOperationSuffix: true,
		});
		expect(custom).toContain('export const schemaIsign_upInput = ');
		expect(custom).toContain('export type IQuery_find_userArgs = ');
		expect(custom).toContain('export type IfindUserQueryVariables = ');
	});

	test('names results and fragments as typescript-operations does', async () => {
		const schema = tiny('type Query { a: Int }');
		const documents = [
			{
				document: parse(
					'query AQuery { a } fragment UFFragment on Query { a }',
				),
			},
		];
		const names = async (config: CodegenZodConfig) =>
			[
				...(await plugin(schema, documents, config, info)).matchAll(
					/^export type (\w+) /gm,
				),
			].map((m) => m[1]);
		expect(await names({})).toEqual(
			expect.arrayContaining(['UfFragmentFragment', 'AQueryQuery']),
		);
		expect(await names({ dedupeOperationSuffix: true })).toEqual(
			expect.arrayContaining(['UfFragment', 'AQuery']),
		);
		expect(await names({ omitOperationSuffix: true })).toEqual(
			expect.arrayContaining(['UfFragment', 'AQuery']),
		);
	});

	test('writes nothing for an anonymous operation', async () => {
		const out = await plugin(tiny('type Query { a: Int }'), [
			{ document: parse('{ a }') },
		]);
		expect(out).not.toContain('Variables');
	});
});

test('imports from zod on its one line', async () => {
	const schema = tiny(
		'scalar UUID\ninput I { id: UUID }\ntype Query { a: Int }',
	);
	const out = await plugin(schema, [], {
		zodScalars: { UUID: 'zod#uuidSchema' },
	});
	expect(out.startsWith('import { z, uuidSchema } from "zod";\n\n')).toBe(true);
});

describe('plugin, refusing what it cannot write faithfully', () => {
	test('a variable passed to two formats', async () => {
		const schema = tiny(
			'type Query { e(v: String @constraint(format: "email")): Int, u(v: String @constraint(format: "uuid")): Int }',
		);
		const operations = [
			{ document: parse('query Both($v: String) { e(v: $v) u(v: $v) }') },
		];
		await expect(plugin(schema, operations)).rejects.toThrow(
			'@softistx/graphql-codegen-zod: Both($v:) is passed to Query.e(v:) (format: "email") and to Query.u(v:) (format: "uuid"), whose schemas cannot both apply. Use one variable for each.',
		);
	});

	test('an introspected schema that declares @constraint', async () => {
		const schema = buildClientSchema(
			introspectionFromSchema(
				tiny('type Query { a(n: Int @constraint(min: 1)): Int }'),
			),
		);
		await expect(plugin(schema, [])).rejects.toThrow(
			"@softistx/graphql-codegen-zod: the schema declares @constraint, but Query has no SDL to read it from (an introspected schema?). Point codegen's schema at the SDL files.",
		);
	});

	test('keeps an introspected default when there is no @constraint', async () => {
		const schema = buildClientSchema(
			introspectionFromSchema(
				buildSchema('type Query { a(n: [Int] = 1): Int }'),
			),
		);
		expect(await plugin(schema, [])).toContain(
			'n: z.union([z.array(z.custom<number | null | undefined>()), z.custom<number>((value) => value != null && !Array.isArray(value)).transform((value): unknown[] => [value])]).pipe(z.array(z.int32().nullish())).prefault([1]).nullable(),',
		);
	});
});

describe('the generated file, output types', () => {
	const zUser = schemas['zUser'];
	const zSearchResult = schemas['zSearchResult'];
	const user = { id: 'u_1', name: 'Al', joined: '2020-01-01T00:00:00Z' };

	test('parses the wire value into what a resolver returns: scalars decoded, unknown fields dropped, no __typename needed', () => {
		expect(zUser?.parse({ ...user, extra: 1 })).toEqual({
			id: 'u_1',
			name: 'Al',
			joined: new Date('2020-01-01T00:00:00Z'),
		});
		expect(zUser?.safeParse({ ...user, __typename: 'Post' }).success).toBe(
			false,
		);
		expect(zUser?.safeParse({ ...user, joined: 'nope' }).success).toBe(false);
	});

	test('checks what a resolver returns by encoding it', () => {
		const returned = {
			id: 'u_1',
			name: 'Al',
			joined: new Date('2020-01-01T00:00:00Z'),
		};
		expect(z.safeEncode(zUser as z.ZodType, returned).data).toEqual({
			...user,
			joined: '2020-01-01T00:00:00.000Z',
		});
		expect(z.safeEncode(zUser as z.ZodType, user).success).toBe(false);
	});

	test('nests through getters, and reads an abstract type as a union of its objects', () => {
		const post = { id: 'p_1', title: 'T', author: user, tags: [['a', null]] };
		expect(
			zUser?.parse({ ...user, friends: [user], pinned: post }),
		).toMatchObject({ friends: [{ id: 'u_1' }], pinned: { title: 'T' } });
		expect(zSearchResult?.safeParse(post).success).toBe(true);
		expect(zSearchResult?.safeParse({ id: 'x' }).success).toBe(false);
		expect(schemas['zNode']?.safeParse(user).success).toBe(true);
		expect(schemas['zSolo']?.safeParse(user).success).toBe(true);
		expect(schemas['zLonely']?.safeParse(user).success).toBe(false);
		// A root type is written: a field may return it.
		expect(schemas['zSignUpPayload']).toBeDefined();
		expect(schemas['zQuery']).toBeDefined();
	});

	test('writes none with objects: false', async () => {
		const out = await plugin(
			schema,
			documents,
			{ ...config, objects: false },
			info,
		);
		expect(out).not.toContain('export const zUser =');
		expect(out).toContain('export const zSignUpInput =');
	});
});

describe('the generated file, operation results', () => {
	const zSearchQuery = schemas['zSearchQuery'];
	const author = { id: 'u_1', name: 'Al' };
	const response = {
		search: [
			{
				__typename: 'User',
				id: 'u_1',
				who: 'Al',
				joined: '2020-01-01T00:00:00Z',
				role: null,
			},
			{ __typename: 'Post', id: 'p_1', title: 'T', author },
		],
		node: { __typename: 'Post', id: 'p_1', kind: 'Post' },
	};

	test('parses a response: aliases, decoded scalars, members told apart by __typename', () => {
		expect(zSearchQuery?.parse(response)).toEqual({
			search: [
				{
					__typename: 'User',
					id: 'u_1',
					who: 'Al',
					joined: new Date('2020-01-01T00:00:00Z'),
					role: null,
				},
				{ __typename: 'Post', id: 'p_1', title: 'T', author },
			],
			node: { __typename: 'Post', id: 'p_1', kind: 'Post' },
		});
	});

	test('refuses a member it cannot tell apart, or a field the selection requires', () => {
		const typename = { ...response, search: [{ id: 'u_1', who: 'Al' }] };
		expect(zSearchQuery?.safeParse(typename).success).toBe(false);
		const missing = {
			...response,
			search: [{ __typename: 'Post', id: 'p_1', author }],
		};
		expect(zSearchQuery?.safeParse(missing).success).toBe(false);
		expect(
			zSearchQuery?.safeParse({
				...response,
				node: { __typename: 'Tag', id: 'x' },
			}).success,
		).toBe(false);
	});

	test('a field under @include may be absent', () => {
		const tagged = {
			__typename: 'Post',
			id: 'p_1',
			title: 'T',
			author,
			tags: [['a', null]],
		};
		expect(
			zSearchQuery?.safeParse({ ...response, search: [tagged] }).success,
		).toBe(true);
	});

	test('writes each fragment, its spreads inlined in the operations', () => {
		expect(
			schemas['zUserFieldsFragment']?.parse({ ...author, extra: 1 }),
		).toEqual(author);
		expect(schemas['zUserQuery']?.parse({ user: author })).toEqual({
			user: author,
		});
		expect(
			schemas['zPinnedFragment']?.parse({ pinned: { __typename: 'User' } }),
		).toEqual({ pinned: { __typename: 'User' } });
	});

	test('keeps a sub-field optional when only a conditional node selects it', () => {
		const zFriends = schemas['zFriendsQuery'];
		const response = {
			user: { friends: [{ id: 'u_2' }] },
			node: { __typename: 'Post', id: 'p_1' },
			plain: { id: 'p_1' },
		};
		expect(zFriends?.safeParse({ ...response, maybe: {} }).success).toBe(false);
		expect(zFriends?.safeParse(response).success).toBe(true);
		const named = {
			...response,
			node: { __typename: 'User', id: 'u_1', name: 'Al' },
		};
		expect(zFriends?.parse(named)).toEqual(named);
	});

	test('needs no __typename where every possible type selects the same', () => {
		expect(
			schemas['zFriendsQuery']?.parse({
				user: null,
				node: null,
				plain: { id: 'x', extra: 1 },
			}),
		).toEqual({ user: null, node: null, plain: { id: 'x' } });
	});

	test('declares a deep selection apart, so TypeScript infers it', async () => {
		const out = await plugin(schema, documents, config, info);
		expect(out).toMatch(/^const zDeepQuery\$1: z\.ZodType</m);
		let user: unknown = { id: 'u_0' };
		for (let i = 0; i < 16; i++) user = { friends: [user] };
		expect(schemas['zDeepQuery']?.safeParse({ user }).success).toBe(true);
	});

	test('fails on __typename under a different key for each member', async () => {
		const keys = [
			{
				document: parse(
					'query Keys { search(text: "a") { ... on User { t: __typename id } ... on Post { k: __typename title } } }',
				),
			},
		];
		await expect(plugin(schema, keys, config, info)).rejects.toThrow(
			'@softistx/graphql-codegen-zod: Keys.search selects __typename under a different key for each member of SearchResult (t, k). Select it under one key for every member, so the result tells its members apart.',
		);
		const conditional = [
			{
				document: parse(
					'query Maybe($v: Boolean!) { search(text: "a") { __typename @include(if: $v) ... on Post { title } } }',
				),
			},
		];
		await expect(plugin(schema, conditional, config, info)).rejects.toThrow(
			'without __typename for User',
		);
	});

	test('takes any alias, an interface nothing implements, an introspection field', async () => {
		const odd = [
			{
				document: parse(
					'query Odd { __TYPENAME__: search(text: "a") { __typename } info: __type(name: "User") { name } } fragment L on Lonely { id }',
				),
			},
		];
		const out = await plugin(schema, odd, config, info);
		expect(out).toContain('__TYPENAME__: z.array(');
		expect(out).toContain(
			'info: z.unknown().optional()'.replace('.optional()', ''),
		);
		expect(out).toContain('export const zLFragment = z.never();');
	});

	test('parses what the served schema answers, operation by operation', async () => {
		const served = server();
		const operations: [string, Record<string, unknown>][] = [
			['User', { id: 'u_1' }],
			['SignUp', { input: { email: 'a@b.co', name: 'Al' } }],
			['Users', {}],
			['Search', { text: 'a', id: 'p_1', withTags: true }],
			['PinnedUser', { id: 'u_1' }],
			['Friends', { id: 'u_1', v: true }],
			['Deep', { id: 'u_1' }],
		];
		for (const [operationName, variableValues] of operations) {
			const result = await graphql({
				schema: served,
				source,
				operationName,
				variableValues,
			});
			expect(result.errors).toBeUndefined();
			const kind = /^(SignUp)$/.test(operationName) ? 'Mutation' : 'Query';
			const data = JSON.parse(JSON.stringify(result.data));
			expect(schemas[`z${operationName}${kind}`]?.safeParse(data).success).toBe(
				true,
			);
		}
	});

	test('fails on an abstract selection without __typename', async () => {
		const bare = [
			{
				document: parse(
					'query Bare { search(text: "a") { ... on Post { title } } }',
				),
			},
		];
		await expect(plugin(schema, bare, config, info)).rejects.toThrow(
			'@softistx/graphql-codegen-zod: Bare.search selects the abstract type SearchResult without __typename for User. Select __typename there, so the result tells its members apart.',
		);
	});

	test('writes none with operations: false', async () => {
		const out = await plugin(
			schema,
			documents,
			{ ...config, operations: false },
			info,
		);
		expect(out).not.toContain('export const zUserQuery =');
		expect(out).toContain('export const zUserQueryVariables =');
	});
});

describe('plugin, naming', () => {
	const schema = tiny(
		'input sign_upInput { a: Int }\ntype Query { find_user(x: Int): Int }',
	);
	const name = async (
		namingConvention: NonNullable<CodegenZodConfig['namingConvention']>,
	) =>
		(await plugin(schema, [], { namingConvention })).match(
			/export type (\w+) /,
		)?.[1];

	test('reads namingConvention in every form the typescript plugins take', async () => {
		expect(await name('change-case-all#camelCase')).toBe('sign_upInput');
		expect(await name({ typeNames: 'keep' })).toBe('sign_upInput');
		expect(await name({ enumValues: 'keep' })).toBe('Sign_UpInput');
		expect(await name({ transformUnderscore: true })).toBe('SignUpInput');
		expect(await name({ typeNames: 'change-case-all#pascalCase' })).toBe(
			'SignUpInput',
		);
		expect(
			await name({
				typeNames: 'change-case-all#pascalCase',
				transformUnderscore: false,
			}),
			// As upstream: with typeNames, transformUnderscore is not read.
		).toBe('SignUpInput');
		expect(await name('change-case-all#constantCase')).toBe('SIGN_UP_INPUT');
		await expect(name('my-module#myCase')).rejects.toThrow(
			'@softistx/graphql-codegen-zod: namingConvention "my-module#myCase" is not one this plugin reads.',
		);
	});

	test("ignores the typescript plugins' scalars, which a root config shares", async () => {
		const out = await plugin(
			tiny('scalar DateTime\ntype Query { a(d: DateTime): Int }'),
			[],
			{
				scalarSchemas: '../test/scalars.ts',
				scalars: { DateTime: 'Date' },
			} as CodegenZodConfig,
		);
		expect(out).toContain('d: scalarSchemas.DateTime.nullish(),');
	});

	test('refuses an integer default a JavaScript number cannot keep exact', async () => {
		await expect(
			plugin(
				tiny('scalar Long\ntype Query { a(n: Long = 9007199254740993): Int }'),
				[],
				{
					zodScalars: { Long: './long#longSchema' },
				},
			),
		).rejects.toThrow(
			'@softistx/graphql-codegen-zod: the default of Query.a(n:) holds 9007199254740993, which a JavaScript number cannot keep exact. Write it as a string, if its scalar takes one.',
		);
		// An Int or a Float rounds on the server too: written as it is.
		const float = await plugin(
			tiny('type Query { a(x: Float = 9007199254740993): Int }'),
			[],
		);
		expect(float).toContain('.prefault(9007199254740992)');
	});

	test('refuses to declare one name twice', async () => {
		await expect(
			plugin(
				tiny(
					'input Filter { and: [Filter] }\ninput FilterInput { a: Int }\ntype Query { a(f: Filter, g: FilterInput): Int }',
				),
				[],
			),
		).rejects.toThrow(
			'@softistx/graphql-codegen-zod: the file would declare FilterInput twice: two GraphQL names, or a type in a cycle and its Input or Wire type, give the same name. Rename one of the GraphQL types or operations, set typesSuffix, or set objects: false or operations: false.',
		);
	});

	test('refuses two operations that write one schema name', async () => {
		const schema = tiny('type Query { a(x: Int): Int }');
		const documents = [
			{
				document: parse(
					'query getThing($x: Int) { a(x: $x) } query getTHING($x: Int) { a(x: $x) }',
				),
			},
		];
		await expect(
			plugin(schema, documents, {
				namingConvention: 'change-case-all#upperCase',
			}),
		).rejects.toThrow('the file would declare zGETTHINGQUERYVARIABLES twice');
	});

	test('refuses an output type or a result named like another declaration', async () => {
		const wire = tiny(
			'type User { friends: [User] }\ntype UserWire { a: Int }\ntype Query { u: User, w: UserWire }',
		);
		await expect(plugin(wire, [])).rejects.toThrow(
			'the file would declare UserWire twice: two GraphQL names, or a type in a cycle and its Input or Wire type, give the same name. Rename one of the GraphQL types or operations, set typesSuffix, or set objects: false or operations: false.',
		);
		const result = tiny(
			'type UserQuery { a: Int }\ntype Query { u: UserQuery }',
		);
		await expect(
			plugin(result, [{ document: parse('query User { u { a } }') }]),
		).rejects.toThrow(
			'the file would declare zUserQuery twice: two GraphQL names, or a type in a cycle and its Input or Wire type, give the same name. Rename one of the GraphQL types or operations, set typesSuffix, or set objects: false or operations: false.',
		);
	});

	test('gives no import the name of a deep selection declared apart', async () => {
		const deep = tiny(
			'scalar Money\ntype N { n: N, v: Money }\ntype Query { n: N }',
		);
		const out = await plugin(
			deep,
			[
				{
					document: parse('query D { n { n { n { n { n { n { v } } } } } } }'),
				},
			],
			{ zodScalars: { Money: './money#zDQuery$1' } },
		);
		expect(out).toContain('import { zDQuery$1 as zDQuery$12 } from "./money";');
		expect(out).toMatch(/^const zDQuery\$1: /m);
	});

	test('gives no import a name the file declares', async () => {
		const out = await plugin(
			tiny('scalar Money\ninput money { m: Money }\ntype Query { a: Int }'),
			[],
			{
				schemaPrefix: '',
				namingConvention: 'keep',
				zodScalars: { Money: './money#money' },
			},
		);
		expect(out).toContain('import { money as money2 } from "./money";');
		expect(out).toContain(
			'export const money = z.strictObject({\n\tm: money2.nullish(),',
		);
	});
});
