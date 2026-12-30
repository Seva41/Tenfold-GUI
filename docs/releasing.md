# Building the editor's installers

```sh
npm run dist                      # this system and processor, into release/
npx tsx tools/dist.ts --arm64 --x64   # both kinds of Mac (after npm run build)
npx tsx tools/dist.ts --dir       # just the app, without an installer
```

On macOS this creates a `.dmg`. On Windows it creates an `.exe` installer that doesn't need administrator rights. Each one has to
be built on its own system.

The app uses esbuild to compile plugins, so `tools/dist.ts` downloads the esbuild binary for each processor and checks it against
`package-lock.json`. Installer settings are in `apps/editor/electron-builder.config.mjs`, and `npx tsx tools/make-icon.ts`
generates the icon. On a Mac, you need Xcode 26 or later to include the dark version of the icon. Without it, the build shows a
warning and uses the standard one.

## Checking a build

```sh
npx tsx tools/check-export.ts shots "release/mac-arm64/Tenfold Studio.app/Contents/MacOS/Tenfold Studio"
npx tsx tools/check-export.ts shots "release/win-unpacked/Tenfold Studio.exe"
```

This opens the packaged app, compiles a plugin, exports the village for every target this system can make, and plays the web build
and the desktop app. Without the second argument, it uses the development build. Some failures only happen in the packaged app, so
check that one before a release.

## GitHub Actions

Every push runs the type check, the unit tests, the player's check, the editor's check and the agent's check on Linux. Windows and macOS runners use more minutes, so the
apps are only built and tested when you push a tag or start the workflow by hand (Actions, CI, *Run workflow*).

To make a release:

1. Raise `version` in `apps/editor/package.json`.
2. Add a section titled `## <version>` to `CHANGELOG.md`. It's used as the release notes.
3. Commit, then push the tag `v<version>`.
4. When everything passes, a draft release appears with the installers. Test them and publish it by hand.

## Signing

Without certificates, the installers work but Windows and macOS show a warning when they're opened. To sign them, add these
repository secrets:

| Secret | What it is |
| --- | --- |
| `MAC_CERTIFICATE`, `MAC_CERTIFICATE_PASSWORD` | A *Developer ID Application* certificate (`.p12`, in base64) and its password. |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Credentials to notarize the app with Apple. |
| `WIN_CERTIFICATE`, `WIN_CERTIFICATE_PASSWORD` | A code signing certificate (`.pfx`, in base64) and its password. |

To sign on your own computer, set `CSC_LINK` and `CSC_KEY_PASSWORD` (or `CSC_NAME`, for a certificate in the keychain) and the
`APPLE_*` variables. The build only uses a certificate from the keychain if you name it.
