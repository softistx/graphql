import type { z } from 'zod';
import { type FieldIssue, type IssueParams, inputPath } from './invalid-input';

/**
 * The codes `fieldIssueOf` gives, each under `validation.errors.`: a string's
 * length (`too-short`, `too-long`), a number's or bigint's bound or multiple
 * (`out-of-range`), a list's or set's size (`too-few`, `too-many`), a named
 * format or a pattern (`invalid-format`), anything else (`invalid`).
 */
export const FIELD_CODES = {
	tooShort: 'validation.errors.too-short',
	tooLong: 'validation.errors.too-long',
	outOfRange: 'validation.errors.out-of-range',
	tooFew: 'validation.errors.too-few',
	tooMany: 'validation.errors.too-many',
	invalidFormat: 'validation.errors.invalid-format',
	invalid: 'validation.errors.invalid',
} as const;

/** The string checks Zod reports as `invalid_format` that are not a format. */
const TEXT_CHECKS: ReadonlySet<string> = new Set([
	'starts_with',
	'ends_with',
	'includes',
]);

/**
 * A Zod issue as a `FieldIssue`, for `invalidInputError`: its path through
 * `inputPath` (dotted, a leading `input` dropped) and one of `FIELD_CODES`.
 * `too-short` / `too-long` for a string's length, `out-of-range` for a
 * number's or bigint's bound or a multiple, `too-few` / `too-many` for a
 * list's or set's size, `invalid-format` for a named format or a pattern,
 * `invalid` for anything else (a prefix, a suffix or a substring included).
 * A bound or a multiple is written as `params`, under `invalidInputOf`'s
 * keys: `{ min }`, `{ max }`, `{ exclusiveMin }`, `{ exclusiveMax }`,
 * `{ multipleOf }`. A format has none: Zod's name for it is not the
 * `@constraint` one.
 */
export function fieldIssueOf(issue: z.core.$ZodIssue): FieldIssue {
	const params = paramsOf(issue);
	return {
		path: inputPath(issue.path),
		code: codeOf(issue),
		...(params && { params }),
	};
}

/** The declared bound or divisor of an issue whose code names it. */
function paramsOf(issue: z.core.$ZodIssue): IssueParams | undefined {
	if (issue.code === 'not_multiple_of') {
		return { multipleOf: paramOf(issue.divisor) };
	}
	if (issue.code !== 'too_small' && issue.code !== 'too_big') return undefined;
	const small = issue.code === 'too_small';
	const limit = paramOf(small ? issue.minimum : issue.maximum);
	switch (issue.origin) {
		case 'string':
		case 'array':
		case 'set':
			return small ? { min: limit } : { max: limit };
		case 'number':
		case 'bigint':
			if (issue.inclusive === false) {
				return small ? { exclusiveMin: limit } : { exclusiveMax: limit };
			}
			return small ? { min: limit } : { max: limit };
		default:
			return undefined;
	}
}

/** A bigint JSON cannot hold as a number is written as its digits. */
function paramOf(value: number | bigint): number | string {
	const number = Number(value);
	return typeof value === 'bigint' && !Number.isSafeInteger(number)
		? String(value)
		: number;
}

function codeOf(issue: z.core.$ZodIssue): string {
	switch (issue.code) {
		case 'too_small':
		case 'too_big': {
			const small = issue.code === 'too_small';
			switch (issue.origin) {
				case 'string':
					return small ? FIELD_CODES.tooShort : FIELD_CODES.tooLong;
				case 'number':
				case 'bigint':
					return FIELD_CODES.outOfRange;
				case 'array':
				case 'set':
					return small ? FIELD_CODES.tooFew : FIELD_CODES.tooMany;
				default:
					return FIELD_CODES.invalid;
			}
		}
		case 'not_multiple_of':
			return FIELD_CODES.outOfRange;
		case 'invalid_format':
			// A prefix, a suffix or a substring is not a format: only a named
			// format (`email`, `uuid`, …) or a pattern is.
			return TEXT_CHECKS.has(issue.format)
				? FIELD_CODES.invalid
				: FIELD_CODES.invalidFormat;
		default:
			return FIELD_CODES.invalid;
	}
}
