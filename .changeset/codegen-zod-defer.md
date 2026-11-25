---
"@softistx/graphql-codegen-zod": minor
---

A literal `@defer(if: false)` is no longer read as a defer: the fields it wraps stay required in the result schema. `@defer` with no `if`, `if: true` or `if: $var` still makes its fields optional, as before.
