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

Pushing the tag starts the build. The `spec` job first fails unless the tag
equals `v<package.json version>`, then runs `drift check`; only then does the
installer matrix build and publish the GitHub Release.

## Rules

- Do not tag by hand. If the tag and the version disagree, the build fails.
- Bump with `npm version patch|minor|major|X.Y.Z`, never by editing the version
  alone.
- Local installers: `npm run dist`. Publish (CI does this): `npm run release`.
