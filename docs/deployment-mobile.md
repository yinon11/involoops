# Mobile app deployment (InvoLoops)

The phone app lives in `mobile/`. Short version, including the rule against creating another Expo project: [`mobile/README.md`](../mobile/README.md).

It is an Expo app (SDK 57). The installable Android app is a local build. From the repository root, `./mobile_deploy.sh` runs it. The hand command, from `mobile/` only:

```bash
npx eas-cli@latest build -p android --profile preview --local
```

Never run that from the repository root. If EAS says the project is not configured, stop. Do not run `eas init`.

Identifiers already set in `app.json`:

| | |
|---|---|
| Name | InvoLoops |
| Slug | `involoops` |
| iOS bundle id | `com.ttpgo.involoops` |
| Android package | `com.ttpgo.involoops` |
| User-facing version | `expo.version` (currently `1.0.0`) |
| Expo account | `ttp-go` |
| EAS project id | `e11deda7-ffae-4405-a52f-061be40ed368` (in `app.json`) |

The `preview` profile in `eas.json` is the one this build uses. `cli.appVersionSource` is `local`, so the version comes from `app.json`.

## API host

The app reads `EXPO_PUBLIC_API_URL` (`mobile/src/utils/api.ts`). If that variable is missing at build time, the binary falls back to **`https://involoops.com`**.

`mobile/.env` is gitignored. `expo start` loads it. The local build does not. The `preview` profile carries the URL itself:

```json
"preview": {
  "distribution": "internal",
  "env": { "EXPO_PUBLIC_API_URL": "https://involoops.com" }
}
```

To point the APK somewhere else, change that `env` block. Confirm the build log shows `EXPO_PUBLIC_API_URL=https://involoops.com`.

## Installable Android build

The Android SDK lives at `$HOME/Android/Sdk`. `ANDROID_HOME` is exported from `~/.bashrc`. Load it in a shell that was opened before that line existed, or Gradle stops with `SDK location not found`.

From the repository root, `./mobile_deploy.sh` loads the SDK and runs the build from `mobile/`. By hand:

```bash
cd mobile
source ~/.bashrc
npx eas-cli@latest build -p android --profile preview --local
```

The APK is written to `mobile/build-<timestamp>.apk`. Copy that file to the phone and open it. The binary is signed with the existing `@ttp-go/involoops` keystore, so it updates the app already installed on the phone.

The project is already linked: `app.json` carries `owner` `ttp-go` and the `extra.eas.projectId` above. Do not run `eas init` — it writes a new project id, and a second one at the repository root would point builds at the wrong app.

## What this app does not do

`expo-updates` is not installed, and `app.json` has no `runtimeVersion` or `updates` URL. `eas update` will not ship a change. Every release is a new local build. Native modules, permissions, and `app.json` plugins always need a new build anyway.
