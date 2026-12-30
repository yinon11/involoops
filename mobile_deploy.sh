#!/usr/bin/env bash
# Build the Android app on this machine and leave it in mobile/.
#
# Usage (from the repo root):
#   ./mobile_deploy.sh          # APK to install on a phone by hand
#   ./mobile_deploy.sh store    # AAB to upload to Google Play
#
# Compiles on this machine (`eas build --local`). Does not create an Expo
# project. The app is already @ttp-go/involoops; app.json in mobile/ carries
# the project id.
#
# Requires the Android SDK at $ANDROID_HOME (default $HOME/Android/Sdk).
# The APK is mobile/build-<timestamp>.apk. Copy it to the phone and open it.
# The AAB is mobile/build-<timestamp>.aab. Upload it in Play Console. The
# store build raises android.versionCode in mobile/app.json by one (Play
# refuses a code it has seen); commit that change after every store build.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT/mobile"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

if [[ ! -d "$ANDROID_HOME/platforms/android-36" ]]; then
  echo "Android SDK not found at $ANDROID_HOME (platforms/android-36 missing)." >&2
  echo "Gradle would fail with: SDK location not found." >&2
  exit 1
fi

if ! grep -q 'e11deda7-ffae-4405-a52f-061be40ed368' app.json; then
  echo "mobile/app.json is not the existing @ttp-go/involoops project. Refusing to build." >&2
  exit 1
fi

# Dex merging runs inside Gradle's JVM. The default heap is too small for this
# app and fails with "Java heap space" even when the machine has RAM free.
mkdir -p "$HOME/.gradle"
GRADLE_PROPS="$HOME/.gradle/gradle.properties"
touch "$GRADLE_PROPS"
grep -v '^org.gradle.jvmargs=' "$GRADLE_PROPS" > "$GRADLE_PROPS.tmp" || true
printf 'org.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -XX:+HeapDumpOnOutOfMemoryError\n' >> "$GRADLE_PROPS.tmp"
mv "$GRADLE_PROPS.tmp" "$GRADLE_PROPS"

PROFILE="preview"
if [[ "${1:-}" == "store" ]]; then
  PROFILE="production"
elif [[ -n "${1:-}" ]]; then
  echo "Unknown argument: $1 (use no argument, or 'store')." >&2
  exit 1
fi

exec npx --yes eas-cli@latest build -p android --profile "$PROFILE" --local
