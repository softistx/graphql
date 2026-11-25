---
"@softistx/graphql-codegen-zod": minor
---

A deferred fragment's fields are optional in an operation's result schema, so the partial results of `@defer` parse (a nested defer too). `@defer(if: false)` never defers: its fields stay required. A `@stream` list keeps its element schema.
