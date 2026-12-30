# Answering invalid input as one error

Some APIs answer invalid input as **one 400 error with a list of fields**,
each with a code a client translates or a message already translated, rather
than as [`BAD_USER_INPUT`](errors.md) with Zod's issues. `invalidInputError`
and `fieldsError` build that error, so every resolver and every module words
it the same way. They do not change what `withValidation` and `validated`
raise: those still throw `BAD_USER_INPUT`.

## The error

```ts
import { invalidInputError } from '@softistx/graphql-validation';

throw invalidInputError(
  [
    { path: 'person.lastName', code: 'validation.errors.required' },
    { path: 'person.firstName', code: 'validation.errors.too-short', params: { min: 2 } },
  ],
  { translate: (code, params) => t(code, params) }, // your i18n function
);
```

```json
{
  "errors": [
    {
      "message": "Invalid input",
      "path": ["createPerson"],
      "extensions": {
        "code": "validation.errors.invalid-input",
        "http": { "status": 400 },
        "fields": [
          { "path": "person.lastName", "code": "validation.errors.required", "message": "Required" },
          { "path": "person.firstName", "code": "validation.errors.too-short", "message": "At least 2 characters", "params": { "min": 2 } }
        ]
      }
    }
  ],
  "data": { "createPerson": null }
}
```

- `message` is `translate('validation.errors.invalid-input')`, or that code
  itself without `translate` (also exported as `INVALID_INPUT`).
- `extensions.code` is `validation.errors.invalid-input`, and
  `extensions.http.status` is `400`, for a server that sets the response's
  HTTP status from it (GraphQL Yoga and Apollo Server read this key).
- `extensions.fields` holds one entry per issue, **in the order given**
  (duplicates kept): `path` and `code` as you wrote them, `message` as
  `translate(code, params)` or the code itself, and `params` only when the
  issue has some.
- **`params` is never `{}`**: an issue whose `params` has no key is written
  without it, and `translate` receives `undefined` for it.
- A `translate` that returns `undefined` at run time (a missing key in some
  i18n libraries) falls back to the code, as if there were none.

## GraphQL's options

The second argument also takes `GraphQLError`'s own options, so the error
keeps its cause and its place in the response:

```ts
throw invalidInputError(issues, {
  translate,
  originalError: zodError, // kept: error.originalError
  path: info.path ? [info.path.key] : undefined,
});
```

**`extensions` among them is replaced**, not merged: the error's
`extensions` is always exactly the shape above. Put anything else your
server needs in a `formatError` hook.

## From a resolver

A check that needs the database, or a rule your schema cannot say, ends with
the same error:

```ts
import { type FieldIssue, invalidInputError } from '@softistx/graphql-validation';

const resolvers = {
  Mutation: {
    async createPerson(_: unknown, { input }: { input: PersonInput }, { t }: Context) {
      const issues: FieldIssue[] = [];
      if (!input.person.lastName.trim())
        issues.push({ path: 'person.lastName', code: 'validation.errors.required' });
      if (input.person.birthDate > new Date())
        issues.push({ path: 'person.birthDate', code: 'validation.errors.in-the-future' });
      if (issues.length) throw invalidInputError(issues, { translate: t });
      return people.create(input.person);
    },
  },
};
```

## From a zod parse

`fieldIssueOf(issue)` maps one Zod issue to a `FieldIssue`: its path through
`inputPath`, a code under `validation.errors.`, and the bound as `params`:

| Zod issue | `code` |
| --- | --- |
| a string too short or too long (`min`, `max`, `length`) | `validation.errors.too-short` / `validation.errors.too-long` |
| a number or bigint out of its bounds, or not a multiple | `validation.errors.out-of-range` |
| a list or set too small or too big | `validation.errors.too-few` / `validation.errors.too-many` |
| a named format (`email`, `uuid`, …) or a pattern (`regex`) | `validation.errors.invalid-format` |
| anything else: `startsWith`, `endsWith`, `includes`, a refinement, a wrong type, a date's bound | `validation.errors.invalid` |

A refused bound or multiple is written as `params`, under the same keys as
`invalidInputOf`: `{ min }` / `{ max }` (a string's length, a list's size, an
inclusive number bound), `{ exclusiveMin }` / `{ exclusiveMax }`,
`{ multipleOf }`. A bigint past 2⁵³ is written as its digits, a string. A
format has no `params`: Zod's name for it is not the `@constraint` one.

The codes are also exported as `FIELD_CODES` (`FIELD_CODES.tooShort`, …),
for your translations.

```ts
import { fieldIssueOf, invalidInputError } from '@softistx/graphql-validation';
import { z } from 'zod';

const PersonInput = z.object({
  person: z.object({
    firstName: z.string().min(2),
    email: z.email(),
  }),
});

const result = PersonInput.safeParse(input);
if (!result.success)
  throw invalidInputError(result.error.issues.map(fieldIssueOf), {
    translate: t,
    originalError: result.error,
  });
// fields: person.firstName (validation.errors.too-short),
//         person.email (validation.errors.invalid-format)
```

[`@softistx/graphql-codegen-msw`](https://github.com/softistx/graphql/blob/develop/packages/graphql-codegen-msw/docs/guide/handlers.md)'s
mocks apply the same mapping by default, so a mocked refusal reads as the
server's. For a code or params of your own, map the issue yourself and keep
`fieldIssueOf` for the rest:

```ts
import { type FieldIssue, fieldIssueOf } from '@softistx/graphql-validation';

const issueOf = (issue: z.core.$ZodIssue): FieldIssue =>
  issue.code === 'invalid_format' && issue.format === 'email'
    ? { ...fieldIssueOf(issue), params: { format: 'email' } }
    : fieldIssueOf(issue);
```

## From a `@constraint` refusal

`invalidInputOf(error, { translate })` turns the `BAD_USER_INPUT`
error of `withValidation` / `validated`, thrown directly or wrapped by
graphql-js (its `originalError`), into `invalidInputError`'s shape, so a
server answers one error whatever raised it. Any other error comes back as
it is, and the given error becomes the new one's `originalError`; the
location (`nodes`, `source`, `positions`, `path`) is kept.

| `@constraint` argument | `code` (under `validation.errors.`) | `params` |
| --- | --- | --- |
| `minLength` / `maxLength` | `too-short` / `too-long` | `{ min }` / `{ max }` |
| `min` / `max` | `out-of-range` | `{ min }` / `{ max }` |
| `exclusiveMin` / `exclusiveMax` | `out-of-range` | `{ exclusiveMin }` / `{ exclusiveMax }` |
| `multipleOf` | `out-of-range` | `{ multipleOf }` |
| `minItems` / `maxItems` | `too-few` / `too-many` | `{ min }` / `{ max }` |
| `format` | `invalid-format` | `{ format }` (`'email'`) |
| `pattern` | `invalid-format` | none, the regex never reaches a client |
| `startsWith`, `endsWith`, `contains`, `notContains`, or an issue with no `constraint` | `invalid` | none |

The exclusive bounds keep their own keys, so a message can say "more than
{exclusiveMin}" rather than "at least {min}" for a refused `0`.

```ts
import { invalidInputOf } from '@softistx/graphql-validation';

const plugin = {
  onExecute: () => ({
    onExecuteDone: ({ result, setResult }) => {
      if (!('errors' in result) || !result.errors) return;
      setResult({
        ...result,
        errors: result.errors.map((error) =>
          invalidInputOf(error, { translate: t }),
        ),
      });
    },
  }),
};
// maxLength: 100 refused:
// fields: [{ path: 'person.name', code: 'validation.errors.too-long',
//            message: '…', params: { max: 100 } }]
```

`inputPath` turns a GraphQL or Zod path into a dotted one, dropping the
leading `input` argument: `inputPath(['input', 'person', 'firstName'])` is
`person.firstName`, `['input', 'tags', 1]` is `tags.1`; a path that does not
start with `input` (`['first']`), or is `['input']` alone, is only joined
with dots. It takes a Zod issue's path as it is, a symbol key written as
`String(key)`.

The same mapping reads [`BAD_USER_INPUT`](errors.md)'s `issues[].path`, which
starts with the argument name.

## A refusal that names fields: `fieldsError`

For a refusal of your own that is not a 400, a 409 conflict for instance,
that still points at the fields at fault:

```ts
import { fieldsError } from '@softistx/graphql-validation';

throw fieldsError(
  'person.errors.duplicate',
  [{ path: 'person.email', code: 'person.errors.email-taken' }],
  { translate: t, status: 409, params: { name: existing.name } },
);
```

```json
{
  "message": "Already registered as Ada",
  "extensions": {
    "code": "person.errors.duplicate",
    "params": { "name": "Ada" },
    "http": { "status": 409 },
    "fields": [
      { "path": "person.email", "code": "person.errors.email-taken", "message": "This email is taken" }
    ]
  }
}
```

- `message` is `translate(code, params)`, or `code`.
- `extensions` is `{ code, params?, http?, fields }`, in that order:
  `params` only when it has a key, `http: { status }` only when `status` is
  given, `fields` worded as `invalidInputError` words them.
- GraphQL's options are kept and an `extensions` among them is replaced, as
  above.

## Types

```ts
import type { GraphQLError, GraphQLErrorOptions } from 'graphql';
import type { z } from 'zod';

type IssueParams = Record<string, string | number>;

interface FieldIssue {
  readonly path: string;
  readonly code: string;
  readonly params?: IssueParams; // {} counts as none
}

/** One entry of `extensions.fields`. */
interface FieldError {
  readonly path: string;
  readonly code: string;
  readonly message: string;
  readonly params?: IssueParams;
}

type Translate = (code: string, params?: IssueParams) => string;

/** A `@constraint` refusal as `invalidInputError`; any other error as it is. */
declare function invalidInputOf(
  error: GraphQLError,
  options?: { readonly translate?: Translate },
): GraphQLError;

type InvalidInputOptions = GraphQLErrorOptions & { readonly translate?: Translate };
type FieldsErrorOptions = InvalidInputOptions & {
  readonly status?: number;
  readonly params?: IssueParams;
};

declare const INVALID_INPUT: 'validation.errors.invalid-input';
declare function invalidInputError(issues: readonly FieldIssue[], options?: InvalidInputOptions): GraphQLError;
declare function fieldsError(code: string, issues: readonly FieldIssue[], options?: FieldsErrorOptions): GraphQLError;
declare function inputPath(path: readonly PropertyKey[]): string;

declare const FIELD_CODES: {
  readonly tooShort: 'validation.errors.too-short';
  readonly tooLong: 'validation.errors.too-long';
  readonly outOfRange: 'validation.errors.out-of-range';
  readonly tooFew: 'validation.errors.too-few';
  readonly tooMany: 'validation.errors.too-many';
  readonly invalidFormat: 'validation.errors.invalid-format';
  readonly invalid: 'validation.errors.invalid';
};
declare function fieldIssueOf(issue: z.core.$ZodIssue): FieldIssue;
```
