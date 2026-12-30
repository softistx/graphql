---
'@softistx/graphql-validation': minor
'@softistx/graphql-codegen-msw': minor
---

`fieldIssueOf` now writes a refused bound or multiple as `params`, under
`invalidInputOf`'s keys (`{ min }`, `{ max }`, `{ exclusiveMin }`,
`{ exclusiveMax }`, `{ multipleOf }`), and codegen-msw's default refusal
answers them, so a UI built on the mocks sees them. A format still has no
params.
