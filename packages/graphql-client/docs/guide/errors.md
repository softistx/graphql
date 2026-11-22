# Errors

A failure of `query`, `mutate` and `execute` from the API is one of three classes: an
`ApiError`, an `ApiStatusError` or an `ApiUnavailableError`. The call can also
reject with the signal's own reason, with a `CacheMissError` (a `cache-only`
query the cache cannot answer), or with a `TypeError` for a mistake in the
call itself (a wrong kind of document, `cache-only` without a cache, the rest
in [Troubleshooting](../troubleshooting.md)).

```ts
import {
  ApiStatusError,
  ApiUnavailableError,
  isApiError,
} from '@softistx/graphql-client';

try {
  await client.query(UserQuery, { id: '42' });
} catch (error) {
  if (isApiError(error)) console.log(error.code, error.status, error.message);
  else if (error instanceof ApiStatusError) console.log(error.status, error.body);
  else if (error instanceof ApiUnavailableError) console.log(error.reason, error.cause);
  else throw error;
}
```

| Class | When | Message |
| --- | --- | --- |
| `ApiError` | the response carries `errors` (for a refused subscription, its JSON body or its event stream's `next` event) | the first error's message |
| `ApiStatusError` | a non-2xx status with no GraphQL `errors`, or whose reply is labelled JSON but does not parse | `The API answered <status> with no GraphQL response` |
| `ApiUnavailableError` | no GraphQL answer to read | by `reason`, below |
| the signal's reason | the call's `signal` aborted | whatever the signal holds |
| `CacheMissError` | a `cache-only` query whose result the cache does not hold whole | `cache-only: the cache does not hold the whole result of <operation>` |
| `TypeError` | a mistake in the call, such as `fetchPolicy: 'cache-only'` on a client without `cache` | `fetchPolicy 'cache-only' needs a cache: pass cache: normalizedCache() to createGraphQLClient`, and the others in [Troubleshooting](../troubleshooting.md) |

## ApiError

The response carried `errors`. Its summaries read the first error; `errors`
keeps them all.

```ts
class ApiError extends Error {
  readonly errors: readonly ApiErrorEntry[];
  readonly data: unknown;
  readonly httpStatus: number;
  get extensions(): ApiErrorExtensions;
  get code(): string | undefined;
  get status(): number;
  get params(): ApiErrorParams;
  get fields(): readonly ApiFieldError[];
}
```

| Member | Value |
| --- | --- |
| `errors` | every entry of the response's `errors` |
| `data` | the response's `data`, when the API resolved part of it |
| `httpStatus` | the HTTP status the response came with, as it is: `200` for a refusal sent on a success |
| `extensions` | the first error's `extensions`, every key of them |
| `code` | `extensions.code` |
| `status` | a failure status unless `extensions.http.status` names another: `extensions.http.status`, else the HTTP status when it is 400 or above, else `400` |
| `params` | `extensions.params`: values a message interpolates, `{ retryAfter: 30 }` |
| `fields` | the refused fields, below |

`status` is meant to be answered with. A server that refuses on HTTP 200
without naming a status (graphql-yoga does, for an error thrown in a
resolver) gives `status` 400 and `httpStatus` 200; one that refuses on a
502 gives 502; an `extensions.http.status` always wins.

| The response | `status` | `httpStatus` |
| --- | --- | --- |
| `200 {"errors":[{"message":"x"}]}` | `400` | `200` |
| `502 {"errors":[{"message":"x"}]}` | `502` | `502` |
| `200 {"errors":[{"extensions":{"http":{"status":403}}}]}` | `403` | `200` |

Before 0.2.0, `status` read the HTTP status itself, `200` in the first row.
Code that told a refusal on HTTP 200 apart by `status === 200` reads
`httpStatus` now.

`fields` is `extensions.fields` as the API sends it. When there are none, it
reads `@softistx/graphql-validation`'s `extensions.issues`, joining each `path`
with dots (`['person', 'firstName']` becomes `person.firstName`).

```ts
try {
  await client.mutate(CreatePerson, { input });
} catch (error) {
  if (isApiError(error)) {
    for (const { path, code, message } of error.fields) {
      console.log(`${path}: ${code} (${message})`);
    }
    console.log(error.params['retryAfter'], error.extensions['custom']);
  }
}
```

### Typing your own extensions

`ApiErrorExtensions` is an interface: the keys your API puts in
`extensions` are typed by declaring them, once, in a `.d.ts` of the
application (or any module it compiles). They are typed on
`error.extensions` and on each `error.errors[i].extensions`.

```ts
// src/graphql-errors.d.ts
import '@softistx/graphql-client';

declare module '@softistx/graphql-client' {
  interface ApiErrorExtensions {
    field?: string;
  }
}
```

```ts
if (isApiError(error)) {
  const field = error.extensions.field; // string | undefined
  const same = error.errors[0]?.extensions?.field; // string | undefined
  if (field) form.setError(field, error.message);
}
```

The declaration says what the API sends; nothing checks it at runtime. Keep
each key optional: a key one error carries, another may not. A key of the
package's own (`code`, `http`, `params`, `fields`) can be repeated only
exactly, `readonly` included, and cannot be narrowed. To type your own codes,
put them under a key of your own, or read `code` as `string`. Every key not
declared stays `unknown`, read with `extensions['key']`.

### isApiError

`isApiError(error)` narrows to `ApiError`, and also recognises one from another
copy of this package (a second install in `node_modules`), where `instanceof`
fails. Prefer it to `instanceof ApiError`.

## ApiStatusError

A status that is not a success, with no GraphQL body: a 401, 403, 404, a
gateway's 503. A reply labelled JSON that does not parse (a gateway's HTML page
under a JSON header, a body that arrived whole but is not valid JSON) is the
same error with `body` undefined and `cause` set to the transport's parse
error. A body cut off mid-read is `ApiUnavailableError('unreachable')`, except
on a refused subscription: its status is known, so it stays this error, with
`body` undefined and the read error as `cause`. A subscription refused with an
event stream is this error only when no `next` event in it carries GraphQL
`errors`; `body` is then the stream's raw text. One that carries them is an
`ApiError` (since 0.4.0).

```ts
class ApiStatusError extends Error {
  constructor(status: number, body: unknown, options?: ApiStatusErrorOptions);
  readonly status: number;
  readonly statusText: string; // the reason phrase, 'Not Found'; '' when there was none
  readonly body: unknown; // read by its media type, when there was one
  // cause: the transport's parse error, for a non-2xx labelled JSON that does not parse
}

interface ApiStatusErrorOptions extends ErrorOptions {
  statusText?: string; // default ''
}
```

`statusText` is the response's `statusText`, so a server passing the
failure on keeps the reason phrase. It is `''` when the response had none
(HTTP/2 sends none) and for a reply labelled JSON that did not parse (the
transport keeps its status only). Build one yourself, in a test or a mock,
with `new ApiStatusError(404, undefined, { statusText: 'Not Found' })`; the
two-argument form is unchanged.

```ts
if (error instanceof ApiStatusError && error.body === undefined) {
  console.log(error.status, error.cause); // what did not parse, and why
}
```

## ApiUnavailableError

```ts
type UnavailableReason = 'unreachable' | 'timeout' | 'invalid-response';

class ApiUnavailableError extends Error {
  readonly reason: UnavailableReason;
  // cause: the transport's error, for unreachable, timeout, and an unparsable 2xx;
  // for a timeout, httpyz's TimeoutError, the answer's or its body's
  // (a DOMException for a body timeout when `http` is an httpyz copy before 0.4)
}
```

| `reason` | Message | When |
| --- | --- | --- |
| `unreachable` | `The API could not be reached` | the network failed, or a reply's body was cut off mid-read (the cause's message ends `reply body cut off`; not retried) |
| `timeout` | `The API did not answer in time` | the `timeout` passed, before the answer or while its body was read |
| `invalid-response` | `The API answered with neither data nor errors` | a 2xx with no `data` and no `errors`, or labelled JSON that does not parse |

New `UnavailableReason` values may come in a minor version: a `switch` on
`reason` should keep a `default` branch.

```ts
switch (error.reason) {
  case 'unreachable': return showOffline();
  case 'timeout': return showRetry();
  default: return showFailure(error); // invalid-response, and any reason added later
}
```

## CacheMissError

A query with `fetchPolicy: 'cache-only'` whose result the cache does not hold
whole: some field it selects, for these variables, was never written, or its
entity was evicted. Nothing is sent. Without a cache at all, `cache-only`
throws a `TypeError` instead, naming the fix.

```ts
class CacheMissError extends Error {
  readonly operationName: string | undefined; // 'Book'
}
```

```ts
import { CacheMissError } from '@softistx/graphql-client';

try {
  await client.query(BookQuery, { id: '1' }, { fetchPolicy: 'cache-only' });
} catch (error) {
  if (error instanceof CacheMissError) await client.query(BookQuery, { id: '1' });
  else throw error;
}
```

An error thrown by the cache itself after the network answered (a watch
callback, a `keys` function) never fails the call: it goes to the cache's
`onError` (default `console.error`), see
[Errors in the cache](cache.md#errors-in-the-cache).

## Aborts

When the call's `signal` aborts, the call rejects with the signal's reason, not
with an `ApiUnavailableError`. A signal already aborted wins over a cache hit
too. A subscription's loop does the same, and its
connection closes.

```ts
const controller = new AbortController();
const pending = client.query(UserQuery, { id: '42' }, { signal: controller.signal });
controller.abort(new Error('navigated away'));
await pending.catch((error) => console.log(error.message)); // navigated away
```

## onUnauthenticated

Runs when the API answers 401, as the HTTP status or as a GraphQL error's
`extensions.http.status`. What it throws is what the caller gets; when it
returns, the caller gets the `ApiError` or `ApiStatusError`. Without it, the
error surfaces unchanged. It may be async: the call waits for it.

- **HTTP 401**: it runs after `@nxgt/httpyz`'s `auth.refresh` did not save the
  call (a refresh that works never reaches it).
- **A GraphQL error with `extensions.http.status` 401 on an HTTP 200**: it runs
  directly. `auth.refresh` only replays on an HTTP 401, so no refresh is tried.
  Have the server answer HTTP 401 for it, or refresh inside the hook so the
  next call carries a fresh token.
- **On `subscribe`**: it runs for a refused connection's 401 (its HTTP status,
  or an `extensions.http.status` 401 in its JSON body or its event stream) and
  for a `next` event's GraphQL 401, before the loop rejects.
- **Once per caller.** Deduplicated callers share one request but each runs the
  hook, so a hook that throws a redirect reaches every caller. Keep its side
  effects idempotent.

```ts
import { createGraphQLClient } from '@softistx/graphql-client';

class SignedOut extends Error {}

const client = createGraphQLClient({
  url: 'https://api.example.com/graphql',
  auth: { token: () => session.token, refresh: () => session.renew() },
  onUnauthenticated: async () => {
    await session.forget(); // idempotent: every deduplicated caller runs it
    throw new SignedOut('Sign in again');
  },
});

declare const session: { token: string; renew(): Promise<void>; forget(): Promise<void> };
```

## Mapping errors to an HTTP response

A server route that answers its own caller from the API's failure. The code is
framework-agnostic: it returns a standard `Response`.

```ts
import {
  ApiStatusError,
  ApiUnavailableError,
  isApiError,
} from '@softistx/graphql-client';

export function toResponse(error: unknown): Response {
  if (isApiError(error)) {
    return Response.json(
      { code: error.code, message: error.message, params: error.params, fields: error.fields },
      { status: error.status }, // a failure status: a refusal sent on 200 answers 400
    );
  }
  if (error instanceof ApiStatusError) {
    return Response.json(
      { message: error.message },
      { status: error.status, statusText: error.statusText },
    );
  }
  if (error instanceof ApiUnavailableError) {
    const status = error.reason === 'timeout' ? 504 : 502;
    return Response.json({ message: error.message, reason: error.reason }, { status });
  }
  throw error; // an abort, or a bug: not the API's failure
}

export async function handle(request: Request): Promise<Response> {
  try {
    const data = await client.query(UserQuery, { id: '42' }, { signal: request.signal });
    return Response.json(data);
  } catch (error) {
    return toResponse(error);
  }
}
```

Problems: [Troubleshooting](../troubleshooting.md). Back to [Client](client.md).
