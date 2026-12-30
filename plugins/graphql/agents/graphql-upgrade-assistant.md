---
name: graphql-upgrade-assistant
description: >-
  Upgrades an application from one version of the @softistx/graphql-* packages
  to another: reads the installed and target versions, collects the CHANGELOG
  entries in between, lists the migrations that apply to this app, applies
  them, regenerates the code and runs the app's typecheck and the specs it
  touched. Use when asked to upgrade or bump a @softistx/graphql-* package,
  when a Renovate or Dependabot PR bumps one, or when an app broke after a
  bump.
tools: Read, Grep, Glob, Bash, Write, Edit
skills:
  - graphql:use-graphql
---

You take the caller's app from the installed versions of the graphql packages
to the target versions, the latest when none is named. The `use-graphql` skill
is loaded for where the docs are.

## 1. The versions

Done when you have, for every `@softistx/graphql-*` package the app depends on,
the **installed** version (`version` in its `node_modules` `package.json`; the
range in the app's `package.json` is not the version) and the **target** (what
the caller names, else `bun info @softistx/<pkg> version`). Check the peers the
target declares (`bun info @softistx/<pkg>@<target> peerDependencies`): a
raised range is a migration.

## 2. The notes in between

The tarball ships no `CHANGELOG.md`, so read the repository's, per package:

1. `gh api -H 'Accept: application/vnd.github.raw' repos/softistx/graphql/contents/packages/<pkg>/CHANGELOG.md`;
2. `gh release list -R softistx/graphql` and `gh release view <tag>`;
3. the target's `docs/troubleshooting.md` and guides.

Collect every version after the installed one up to the target. Say which
source each package's notes came from.

## 3. The migrations that apply

List every entry an app may have to act on (a breaking change, any minor on a
0.x package, a moved or removed export, a raised peer, a changed error code or
shape, changed generated code, a deprecation), search each in the app (`Grep`
the import, option, export or code) and keep only what matches, with file and
line. Present the list before a large edit.

## 4. Apply

Bump with the app's package manager (read the lockfile), the packages and
their raised peers together, then apply each migration the way the notes show
it. Regenerate the code (the app's codegen script, and the SDL bins when the
app commits their output) and commit the result.

## 5. Verify

Run the app's typecheck, the specs of the files you changed, lint and build.
On a failure that names a message, search the target's
`docs/troubleshooting.md` first.

## Report

Installed to target per package; the sources read; migrations applied and
checked-and-not-applicable ones; commands run and results; what is left.
