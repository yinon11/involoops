# InvoLoops phone app

Expo app (SDK 57) for the InvoLoops account on a phone. It calls the same server as the website. Screens live in `src/app/`: sign-in, home, invoices, insights, account, capture, review, and issued documents.

This app is already on Expo. Do not create another one.

| | |
|---|---|
| Expo account | `ttp-go` |
| EAS project | `@ttp-go/involoops` |
| Project id | `e11deda7-ffae-4405-a52f-061be40ed368` |
| Android package | `com.ttpgo.involoops` |
| iOS bundle id | `com.ttpgo.involoops` |

`@ttp-go/ttp-mobile` is a different product (TalkToPC), in `smartTerminalBrowser/mobile`. Leave it alone. Do not build it from this folder, and do not delete it.

## Deploying

Ship an installable Android app with a local build. Run it from this directory (`mobile/`), never from the invoices repository root. The root is the Next.js site. EAS treats a directory with no `extra.eas.projectId` as a new app and will create one named after that folder (`@ttp-go/invoices`). That happened once. Do not do it again.

Do not run `eas init`, `eas project:init` or `eas project:new` here either. The project id is already in `app.json`; running those replaces it.

The Android SDK is installed at `$HOME/Android/Sdk`, and `ANDROID_HOME` is set from `~/.bashrc`. A terminal that was already open does not see it until you load that file. Gradle fails with `SDK location not found` when the variable is missing.

From the repository root:

```bash
./mobile_deploy.sh
```

That script loads the Android SDK and runs, from `mobile/`:

```bash
npx eas-cli@latest build -p android --profile preview --local
```

`--local` compiles on this machine. The finished file is `mobile/build-<timestamp>.apk`. Copy it to the phone and open it. It is signed with the existing `@ttp-go/involoops` key, so it updates the InvoLoops app already installed there.

The longer notes — the SDK path, the API host, the project id — are in [`../docs/deployment-mobile.md`](../docs/deployment-mobile.md).

## Which server the app talks to

`EXPO_PUBLIC_API_URL` decides, and it falls back to `https://involoops.com` when nothing sets it (`src/utils/api.ts`).

- `mobile/.env` is gitignored and only `expo start` reads it.
- The `preview` profile in `eas.json` sets the variable itself, so the APK does not depend on that file.
- The Account screen prints the base URL at the bottom. That is the quickest way to tell what a running build is pointed at.

To run against local fixtures rather than production, set the variable on the command rather than editing `.env`:

```bash
EXPO_PUBLIC_API_URL=http://localhost:4100 npx expo start --web
```

`expo-updates` is not installed, so `eas update` will not ship a change. Every release is a new local build.
