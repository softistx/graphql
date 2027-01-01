# Duplication and divergences

## Deliberate duplication: do not "clean this up"

| Kept twice | Why |
| --- | --- |
| `LICENSE`, at the root and in each `packages/*/` | npm ships only the `LICENSE` in the package's own directory. `verify:artifacts` fails a tarball without one. Change them all together |
| `bunfig.toml`, `.gitignore`, `LICENSE`, `tsconfig.base.json`, `tsconfig.json`, `scripts/tsconfig.json`, `build.ts`, `biome.json` | byte copies of nxgt-data's: each repository releases on its own. Fix a drift in nxgt-data first, then carry it here |
| `scripts/artifacts/` (every module and spec), `scripts/verify-artifacts.ts` | nxgt-data's, byte for byte except two lines (see below). A check added to one copy belongs in the others; nxgt-data's `docs/agents/duplication.md` lists where each copy stands |
| `scripts/workspace.ts`, `scripts/publish.ts` and their specs | copies of nxgt-data's (alxia's originally); `publish.ts` also tracks `@softistx/` dependencies for the order and sends `NPM_TOKEN` when it checks the registry |
| `scripts/close-released-issues.ts`, `close-released-issues-lib.ts`, `close-released-issues-git.ts`, `close-released-issues.spec.ts` | byte copies of nxgt-core's (`plugins/nxgt-issues/scripts/release/`, nxgt-core 816d626): re-copy on change, never edit. They read the `published-packages` output of the release job and close the issues a release fixed |
| `scripts/newest-peers.ts`, its spec, and the "Newest peers" job in `ci.yml` | byte copies of nxgt-data's script and spec; the job is nxgt-data's without its four server caches and `REDISMS_DISABLE_POSTINSTALL`, and its comment names TypeScript 7, which these peers accept. The script reads `examples/*` too, which matches nothing here |
| The "Newest peers" job, in `ci.yml` and in `.github/workflows/newest-peers.yml` | this repository's own: the second file runs the job weekly and on `workflow_dispatch` and adds a step listing the resolved peers; it is a separate workflow so `ci.yml` stays nxgt-data's job and the `ci` job never runs on a schedule. A step changed in one is changed in the other. nxgt-data has no scheduled run |
| `.github/actions/setup/action.yml`, `.github/workflows/release.yml`, `.github/workflows/deprecate.yml`, the `ci` job of `ci.yml` | nxgt-di's, which are nxgt-data's without its servers (`deprecate.yml` is nxgt-telemetry's). `release.yml` departs on purpose: it only opens the changesets Version PR and publishes nothing (owner, 2026-11-11: npm publishes in CI from a tag or a release, `.github/workflows/publish.yml`, org secret `NPM_TOKEN`, no `environment: npm`). The former `close-issues` job went with the publish step it depended on; `scripts/close-released-issues.ts` stays, to be run by hand until a job after `publish.yml` takes it over |
| `CLAUDE.md`, `.claude/settings.json` | nxgt-di's, byte for byte |
| `src/cli.ts` and `src/typedefs-command.ts` in `graphql-scalars` and `graphql-validation` | each package ships its own `typedefs` bin and no package depends on the other. `cli.ts` is the same file apart from its doc comment; `typedefs-command.ts` shares `--out` and `--help`, the usage layout, the exit codes and `--help`. A change to one bin's flags or exit codes is made in the other |
| `naming.ts` in `graphql-codegen-zod` and `graphql-codegen-msw` | the msw plugin must name every type and schema exactly as codegen-zod does, and codegen-zod's public API stays `plugin` plus `variablesSchemaName` (`./naming`); its `Naming` class stays internal. msw keeps its own copy on purpose (decision, 2026-10-27): it has codegen-zod only as a devDependency, and a runtime dependency for one helper is not worth it. The msw copy drops what it does not name (args, fragments, input types) and adds `handler()`. A naming change is made in both |
| `imports.ts` in `graphql-codegen-zod` and `graphql-codegen-msw` | codegen-zod's public API does not include its `Imports`, so the msw plugin cannot reuse it. The msw copy has drifted on purpose: it drops the `zod` import codegen-zod puts first (the msw file imports no `zod`), keeps the modules in the order they were first asked for, replaces `add()` with `value()` and `type()`, and writes `import type` for a module whose every name is a type (`type` before a type name in a mixed one). The aliasing (`<name>2`, `<name>3` past a taken name, the declared names reserved) is the same: an aliasing fix is made in both |
| graphql 17's coercion in `graphql-codegen-msw/src/runtime/coercion/` (`validate.ts`, `messages.ts`, `suggestions.ts`, `inspect.ts`, `cross-inspect.ts`) | the mock words a refused variable exactly as graphql-yoga on graphql 17 does, and the application's own `graphql` may be 16, whose functions word it otherwise; so they are ported, not called: `validate.ts` from `@graphql-tools/executor` 2.0.3's copy of `validateInputValue` (the one the executor runs on each variable), the scalars' and enums' messages and `suggestionList`/`didYouMean`/`naturalCompare` from graphql 17.0.2, graphql-js 17.0.2's `inspect` for graphql's own messages and `cross-inspect` 1.0.1 for the executor's. Each file carries a `/*! … @license MIT */` header naming its source, version and copyright holder, and `THIRD-PARTY-NOTICES.md` (shipped) holds the full MIT texts. A graphql or `@graphql-tools/executor` release that rewords them is followed here, checked with a probe yoga server |
| The 65 scalar names (GraphQL names and `<name>Schema` exports) | copied outside this repository: `@nxgt/typespec` (softistx/nxgt-http) declares each as a TypeSpec scalar and OpenAPI component of the same name, with `x-nxgt-scalar: <Name>`, and pins the list in its `test/scalars/index.ts` (`GRAPHQL_SCALARS`); the rules are no longer copied: they live in `@nxgt/zod` (softistx/nxgt-zod), whose schemas this package re-exports, the same instances. Adding or renaming a scalar means a PR in `@nxgt/zod` first and the same change in `@nxgt/typespec`: tell the session or open the PR in each |

## Declared divergences from nxgt-data

- **Packages are public from the start**: no `"private": true`, against the
  skill's rule that a new package starts private. The owner decided that the
  repository and its packages are public; the first release still waits for
  the owner's go-ahead, since it is the merge of a Version PR.
- `ci.yml` has no service caches and does not run on `push` to `develop`
  (nothing is cached). The timeouts are 15 minutes, against nxgt-data's 25.
- `.github/workflows/newest-peers.yml`, the "Newest peers" job on a weekly
  schedule and `workflow_dispatch`, which nxgt-data does not have.
- No `check-nxgt-versions`, `meilisearch`, `redis` or `seaweedfs` scripts, and
  no `nxgt-versions.yml`: they serve nxgt-data's servers and packages.
- No `examples/` workspace.
- The artifact probe and the verify temp folder are named `nxgt-graphql-*`
  (`scripts/artifacts/install.ts`, `scripts/verify-artifacts.ts`), not
  `nxgt-data-*`, as nxgt-di and nxgt-telemetry do. These are the only two
  lines in `scripts/` that differ from nxgt-data's (`cmp`).
