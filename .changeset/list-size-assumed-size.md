---
'@softistx/graphql-validation': minor
---

`maxListCost` honours `@listSize(assumedSize: N)`. A list (or connection) field declaring it in the SDL and given none of the size arguments by the query is counted as `N`, in place of its SDL default and `defaultFirst`, so a nested read of small bounded lists is no longer refused as `QUERY_TOO_COSTLY`. A size argument the query gives still wins; `slicingArguments`, `sizedFields` and `requireOneSlicingArgument` are not read.
