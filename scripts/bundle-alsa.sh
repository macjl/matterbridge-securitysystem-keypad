#!/bin/sh
set -eu

# Reuse the published, self-contained N-API/ALSA backend built for this base image.
# This is a build-time input. Neither the Audio plugin nor npm is called at runtime.
arch=$(node -p process.arch)
case "$arch" in x64|arm64) ;; *) echo "Unsupported ALSA architecture: $arch" >&2; exit 1 ;; esac
version=0.3.0-beta.2
integrity='pnqRPzaze02AKPhU8HVIu/chiASjKip2to4ni9WDFcyA+mR5ERxHlMelUMd5rs5HmWl1NUGIZHaVCoeT5T7CfA=='
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
npm pack "matterbridge-macjl-securitysystem-audio@$version" --silent --ignore-scripts --pack-destination "$tmp"
archive="$tmp/matterbridge-macjl-securitysystem-audio-$version.tgz"
node -e 'const h = require("node:crypto").createHash("sha512").update(require("node:fs").readFileSync(process.argv[1])).digest("base64"); if (h !== process.argv[2]) throw Error("Unexpected ALSA bundle checksum");' "$archive" "$integrity"
out="native/linux-$arch"
mkdir -p "$out"
tar -xzf "$archive" -C "$out" --strip-components=3 "package/native/linux-$arch"
tar -xOzf "$archive" package/native/alsa.c > "$out/alsa-source/addon.c"
test -f "$out/alsa.node"
test -f "$out/libasound.so.2"
test -f "$out/alsa-source/COPYRIGHT"
