#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
temporary=$(mktemp -d)
trap 'rm -rf "$temporary"' EXIT
archive=$(npm pack --pack-destination "$temporary" --quiet | tail -n 1)

if [ "$#" -eq 0 ]; then
  set -- "$(node -p 'process.arch === "x64" ? "amd64" : process.arch')"
fi
for platform do
  docker run --rm --platform "linux/$platform" --entrypoint sh \
    -v "$temporary/$archive:/tmp/plugin.tgz:ro" luligu/matterbridge:3.11.5 -ec '
      npm install --global --offline --ignore-scripts --no-audit --no-fund /tmp/plugin.tgz
      cd /usr/local/lib/node_modules/matterbridge-macjl-securitysystem-keypad
      node --input-type=module -e "
        import assert from \"node:assert/strict\";
        import { discoverKeypads } from \"./input.js\";
        assert.deepEqual(await discoverKeypads(), { devices: [], error: null });
      "
    '
done
