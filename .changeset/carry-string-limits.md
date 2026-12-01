---
"@softistx/graphql-codegen-msw": minor
---

The default `invalidInput` refusal (`invalidInputRefusal`) now carries a string's declared length as `params` on the field: `{ max }` for `too-long` and `{ min }` for `too-short`, as an API built on `@softistx/graphql-validation` reshapes it, and `translate(code, params)` receives them. Other fields are unchanged. A mock that copied `issue.maximum` / `issue.minimum` into `params` by hand can drop its wrap.
