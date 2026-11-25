---
'@softistx/graphql-client': minor
---

Deprecate `normalizedCache` (with its types and `CacheMissError`) and the `./react` subpath in favour of `@softistx/riva-graphql` and `@softistx/riva-react`. Both are marked `@deprecated` in their JSDoc and keep working unchanged; they are removed in the next major. The new [Migrate to riva](https://github.com/softistx/graphql/blob/develop/packages/graphql-client/docs/guide/migrate-to-riva.md) guide maps each API to its riva equivalent. Fixes [#167](https://github.com/softistx/graphql/issues/167).
