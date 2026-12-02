#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -z "${PACKAGE_ARCHIVE:-}" ]; then
  temporary=$(mktemp -d)
  trap 'rm -rf "$temporary"' EXIT
  archive=$(npm pack --pack-destination "$temporary" --quiet)
  PACKAGE_ARCHIVE="$temporary/$archive"
fi
test -r "$PACKAGE_ARCHIVE"

if [ "$#" -eq 0 ]; then
  set -- "$(node -p 'process.arch === "x64" ? "amd64" : process.arch')"
fi
for platform do
  docker run --rm --platform "linux/$platform" --entrypoint sh \
    -v "$PACKAGE_ARCHIVE:/tmp/plugin.tgz:ro" luligu/matterbridge:3.11.5 -ec '
      npm install --global --offline --ignore-scripts --no-audit --no-fund /tmp/plugin.tgz
      cd /usr/local/lib/node_modules/matterbridge-macjl-securitysystem-keypad
      echo "pcm.!default { type null }" > /tmp/keypad-alsa.conf
      ALSA_CONFIG_PATH=/tmp/keypad-alsa.conf node --input-type=module -e "
        import assert from \"node:assert/strict\";
        import { discoverKeypads } from \"./input.js\";
        import { on } from \"node:events\";
        import { KeyBeep } from \"./beep.js\";
        assert.deepEqual(await discoverKeypads(), { devices: [], error: null });
        const beep = new KeyBeep(() => {});
        assert.equal(beep.supported, true);
        beep.configure(false);
        assert.equal(beep.child, undefined);
        beep.configure(true);
        const messages = on(beep.child, \"message\", { signal: AbortSignal.timeout(3000) });
        try {
          assert.deepEqual((await messages.next()).value[0], { ready: true });
          beep.play();
          assert.deepEqual((await messages.next()).value[0], { played: true });
        } finally { beep.stop(); }
      "
    '
done
