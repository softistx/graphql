---
"@softistx/graphql-codegen-msw": minor
---

A query or mutation handler answers `@defer` and `@stream` over `multipart/mixed`: `mock<Operation>(resolver, { incremental: { execute, delay } })` splits the resolver's data into graphql 17's incremental parts when the request accepts `multipart/mixed` and the operation selects the directives, with `incrementalExecutorOf(schema)` (graphql 17's `experimentalExecuteIncrementally`) from the `./runtime` subpath. Every other request, and graphql 16, keep the JSON answer.
