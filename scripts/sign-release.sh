#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
for name in POCKET_ARCADE_KEYSTORE POCKET_ARCADE_STORE_PASSWORD POCKET_ARCADE_KEY_ALIAS POCKET_ARCADE_KEY_PASSWORD POCKET_ARCADE_RELEASE_KEYSTORE POCKET_ARCADE_RELEASE_STORE_PASSWORD POCKET_ARCADE_RELEASE_KEY_ALIAS POCKET_ARCADE_RELEASE_KEY_PASSWORD; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing signing environment variable: $name" >&2
    exit 1
  fi
done

if [[ -z "${APKSIGNER:-}" ]]; then
  sdk_root="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  if [[ -z "$sdk_root" ]]; then
    echo 'Set ANDROID_HOME or APKSIGNER to locate Android SDK build-tools.' >&2
    exit 1
  fi
  APKSIGNER="$(find "$sdk_root/build-tools" -mindepth 2 -maxdepth 2 -type f -name apksigner | sort -V | tail -n 1)"
fi
if [[ ! -x "$APKSIGNER" ]]; then
  echo 'Android SDK apksigner was not found.' >&2
  exit 1
fi

unsigned=android/app/build/outputs/apk/release/app-release-unsigned.apk
signed=android/app/build/outputs/apk/release/app-release.apk
[[ -f "$unsigned" ]] || { echo "Missing unsigned APK: $unsigned" >&2; exit 1; }
rm -f "$signed"
"$APKSIGNER" sign --lineage signing/lineage.bin \
  --ks "$POCKET_ARCADE_KEYSTORE" --ks-key-alias "$POCKET_ARCADE_KEY_ALIAS" \
  --ks-pass env:POCKET_ARCADE_STORE_PASSWORD --key-pass env:POCKET_ARCADE_KEY_PASSWORD \
  --next-signer --ks "$POCKET_ARCADE_RELEASE_KEYSTORE" --ks-key-alias "$POCKET_ARCADE_RELEASE_KEY_ALIAS" \
  --ks-pass env:POCKET_ARCADE_RELEASE_STORE_PASSWORD --key-pass env:POCKET_ARCADE_RELEASE_KEY_PASSWORD \
  --out "$signed" "$unsigned"
"$APKSIGNER" verify --verbose "$signed"
