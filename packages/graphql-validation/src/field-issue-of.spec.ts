import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { FIELD_CODES, fieldIssueOf } from './field-issue-of';

const issuesOf = (schema: z.ZodType, value: unknown) => {
	const result = schema.safeParse(value);
	if (result.success) throw new Error('expected a refusal');
	return result.error.issues;
};

const signUp = z.object({
	input: z.object({
		person: z.object({ firstName: z.string().min(2), email: z.email() }),
		tags: z.array(z.string()).max(1).nullish(),
	}),
});

describe('fieldIssueOf', () => {
	const codeOf = (schema: z.ZodType, value: unknown) =>
		issuesOf(z.object({ v: schema }), { v: value }).map(fieldIssueOf);

	test.each([
		['a string too short', z.string().min(2), 'a', 'too-short', { min: 2 }],
		[
			'a string of an exact length',
			z.string().length(3),
			'ab',
			'too-short',
			{ min: 3 },
		],
		['a string too long', z.string().max(2), 'abc', 'too-long', { max: 2 }],
		[
			'a number below its minimum',
			z.number().gte(1),
			0,
			'out-of-range',
			{ min: 1 },
		],
		[
			'a number above its maximum',
			z.number().lte(50),
			51,
			'out-of-range',
			{ max: 50 },
		],
		[
			'an int below its minimum',
			z.int32().gte(1),
			0,
			'out-of-range',
			{ min: 1 },
		],
		[
			'a bigint above its maximum',
			z.bigint().max(2n),
			3n,
			'out-of-range',
			{ max: 2 },
		],
		[
			'a number not a multiple',
			z.number().multipleOf(2),
			3,
			'out-of-range',
			{ multipleOf: 2 },
		],
		[
			'a list too short',
			z.array(z.string()).min(2),
			['a'],
			'too-few',
			{ min: 2 },
		],
		[
			'a list too long',
			z.array(z.string()).max(1),
			['a', 'b'],
			'too-many',
			{ max: 1 },
		],
		[
			'a set too small',
			z.set(z.string()).min(2),
			new Set(['a']),
			'too-few',
			{ min: 2 },
		],
		[
			'a set too big',
			z.set(z.string()).max(1),
			new Set(['a', 'b']),
			'too-many',
			{ max: 1 },
		],
		['a format', z.email(), 'nope', 'invalid-format', undefined],
		['a pattern', z.string().regex(/^a/), 'b', 'invalid-format', undefined],
		['a prefix', z.string().startsWith('a'), 'b', 'invalid', undefined],
		['a suffix', z.string().endsWith('a'), 'b', 'invalid', undefined],
		['a substring', z.string().includes('a'), 'b', 'invalid', undefined],
		[
			'a date too early',
			z.date().min(new Date(2020, 0, 1)),
			new Date(2000, 0, 1),
			'invalid',
			undefined,
		],
		['a refinement', z.string().refine(() => false), 'a', 'invalid', undefined],
		['a wrong type, when called directly', z.string(), 1, 'invalid', undefined],
	])('%s is validation.errors.%s', (_, schema, value, code, params) => {
		expect(codeOf(schema, value)).toStrictEqual([
			{
				path: 'v',
				code: `validation.errors.${code}`,
				...(params && { params }),
			},
		]);
	});

	test('drops the leading input and writes each bound, no format', () => {
		const issues = issuesOf(signUp, {
			input: { person: { firstName: 'A', email: 'x' }, tags: ['a', 'b'] },
		});
		expect(issues.map(fieldIssueOf)).toEqual([
			{
				path: 'person.firstName',
				code: 'validation.errors.too-short',
				params: { min: 2 },
			},
			{ path: 'person.email', code: 'validation.errors.invalid-format' },
			{ path: 'tags', code: 'validation.errors.too-many', params: { max: 1 } },
		]);
	});

	test.each([
		['a minimum', z.number().min(2), 1, { min: 2 }],
		['a maximum', z.number().max(2), 3, { max: 2 }],
		['an exclusive minimum', z.number().gt(2), 2, { exclusiveMin: 2 }],
		['an exclusive maximum', z.number().lt(2), 2, { exclusiveMax: 2 }],
		['a multiple', z.number().multipleOf(5), 3, { multipleOf: 5 }],
		['a list minimum', z.array(z.string()).min(1), [], { min: 1 }],
		['a bigint bound', z.bigint().max(2n), 3n, { max: 2 }],
		[
			'a bigint past 2^53',
			z.bigint().max(9007199254740993n),
			9007199254740994n,
			{ max: '9007199254740993' },
		],
	])('writes %s as params', (_name, schema, value, params) => {
		const [issue] = issuesOf(z.object({ v: schema }), { v: value });
		expect(issue && fieldIssueOf(issue).params).toEqual(params);
	});

	test('reads a list index as a path segment', () => {
		const [issue] = issuesOf(z.object({ ids: z.array(z.string().min(2)) }), {
			ids: ['ab', 'c'],
		});
		expect(issue && fieldIssueOf(issue).path).toBe('ids.1');
	});

	test('writes a symbol key as String(key)', () => {
		const key = Symbol('tag');
		expect(
			fieldIssueOf({
				code: 'custom',
				message: 'no',
				input: 1,
				path: ['input', key, 0],
			}).path,
		).toBe('Symbol(tag).0');
	});
});

describe('FIELD_CODES', () => {
	test('are the codes agreed with the API, under validation.errors.', () => {
		expect(Object.values(FIELD_CODES)).toEqual([
			'validation.errors.too-short',
			'validation.errors.too-long',
			'validation.errors.out-of-range',
			'validation.errors.too-few',
			'validation.errors.too-many',
			'validation.errors.invalid-format',
			'validation.errors.invalid',
		]);
	});
});
