# Releasing

The version in `package.json` is the single source of truth. The git tag is
derived from it: version `X.Y.Z` is released as tag `vX.Y.Z`.

## Cut a release

Use `npm version`, which bumps `package.json`, runs the tests, makes a commit,
and creates the `vX.Y.Z` tag in one step:

```sh
npm version patch      # 0.0.2 -> 0.0.3
git push --follow-tags
```

Pushing the tag starts the workflows. The `spec` job first fails unless the tag
equals `v<package.json version>`, then runs `drift check`; only then does CI
decide what to build. Each workflow compares a content checksum of the files its
target uses with the previous version tag: the installers are skipped when only
the website changed, and the Fly deploy is skipped when only the desktop changed
or only the version moved. Manual dispatch forces the build.

Preview the decision locally:

```sh
node scripts/build-check.mjs web v0.1.20 HEAD
node scripts/build-check.mjs desktop v0.1.20 HEAD
```

## Rules

- Do not tag by hand. If the tag and the version disagree, the build fails.
- Bump with `npm version patch|minor|major|X.Y.Z`, never by editing the version
  alone.
- Local installers: `npm run dist`. Publish (CI does this): `npm run release`.
