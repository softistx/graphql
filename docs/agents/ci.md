# CI and the newest peers

## The green bar

CI runs the green bar of `AGENTS.md`, in this order, with no service container. Its "Newest
peers" job runs `scripts/newest-peers.ts`, deletes `bun.lock`, installs and
runs build, typecheck, test and `verify:artifacts` again against the newest
end of every peer range: graphql 17, the latest zod 4 and TypeScript 7. A spec
that drives TypeScript's compiler API imports TypeScript 6 as `typescript-api`
(TypeScript 7 has no compiler API). It resolves without
a lockfile, so an upstream release can turn it red with no change here: read
it, do not make it a required check. `.github/workflows/newest-peers.yml` runs
the same job weekly (Mondays 06:00 UTC) and on demand (`workflow_dispatch`),
so an upstream release is seen without waiting for a pull request.

**Before a release, or when a new zod 4.x (or graphql 17, TypeScript 7)
appears, the newest-peers run must pass**, `another-zod.spec.ts` and
`marked.spec.ts` included: run the workflow from the Actions tab, or locally
`bun scripts/newest-peers.ts && rm bun.lock && bun install`, then build,
typecheck, test and `verify:artifacts`, and restore with `git checkout -- .
&& bun install`. A zod upgrade also re-runs the `rewrites` audit.
