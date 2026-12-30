# Building the editor's installers

```sh
npm run dist                      # this system and processor, into release/
npx tsx tools/dist.ts --arm64 --x64   # both kinds of Mac (after npm run build)
npx tsx tools/dist.ts --dir       # just the app, without an installer
```

macOS makes a `.dmg`; Windows, an `.exe` installer that needs no administrator. Each has to be built on its own system.

`tools/dist.ts` fetches the esbuild binary of each processor and compares it with `package-lock.json`: the app uses it to compile
plugins. Settings are in `apps/editor/electron-builder.config.mjs`, and the icon comes from `npx tsx tools/make-icon.ts`.
On a Mac, Xcode 26 or later adds the icon's dark version; without it the build warns and uses the plain one.

## Checking a build

```sh
npx tsx tools/check-export.ts shots "release/mac-arm64/Tenfold Studio.app/Contents/MacOS/Tenfold Studio"
npx tsx tools/check-export.ts shots "release/win-unpacked/Tenfold Studio.exe"
```

Drives the packaged app: compiles a plugin, exports the village for every target this system can make, and plays the web build
and the desktop app. Without the second argument it uses the development build. Some failures only happen packaged, so run it on
the real thing.

## GitHub Actions

Every push runs types, unit tests and the village on Linux. Windows and macOS runners use up more minutes, so the apps are only
built and tested when you ask for it (Actions, CI, *Run workflow*) or push a tag.

To release: raise `version` in `apps/editor/package.json`, add its section to `CHANGELOG.md` (titled `## <version>`: it becomes the
release notes), commit, and push the tag `v<version>`. When everything passes, a **draft**
release appears with the installers. Try them and publish it by hand.

## Signing

Without certificates the installers work, but Windows and macOS warn whoever opens them. Signing turns on by itself when these
repository secrets exist:

| Secret | What it is |
| --- | --- |
| `MAC_CERTIFICATE`, `MAC_CERTIFICATE_PASSWORD` | A *Developer ID Application* certificate (`.p12`, in base64) and its password. |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | To notarize with Apple. |
| `WIN_CERTIFICATE`, `WIN_CERTIFICATE_PASSWORD` | A code signing certificate (`.pfx`, in base64) and its password. |

On your own computer, set `CSC_LINK` and `CSC_KEY_PASSWORD` (or `CSC_NAME`, for a certificate in the keychain) and the
`APPLE_*` variables. A build never picks a certificate from the keychain unless you name it.
