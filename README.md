# Matterbridge Keypad

[![CI](https://github.com/macjl/matterbridge-securitysystem-keypad/actions/workflows/ci.yml/badge.svg)](https://github.com/macjl/matterbridge-securitysystem-keypad/actions/workflows/ci.yml)

**Beta 0.2.0-beta.3 · Apache-2.0 · Matterbridge ≥ 3.11.2 · Node.js 24 recommended**

A web keypad and optional Linux USB keypad that authorize local PINs and send Matter commands directly to paired devices.

![Keypad configuration](docs/images/overview.png)

## How it works

1. In **Devices**, pair accessories using a Matter sharing code. Bridges list their accessories underneath. Use **Rename** to give a device or bridged accessory a local name that also appears in sequence commands.
2. Create named PINs with 4 to 12 digits. Leading zeros are allowed.
3. Create sequences with a unique prefix of 1 to 4 symbols from `+ - * / .`, authorized PINs, and commands in execution order.
4. Enter **prefix → PIN → Enter**, or select a sequence in the web keypad and then enter the PIN.

For example, use `+` for Away and `-` for Disarm. Backspace corrects a digit and Escape clears the entry. Web and USB entries are independent. The plugin salts and hashes PINs with scrypt. Entries expire, and failed attempts contribute to a shared lockout that survives restarts. A command error stops the sequence at that command. An On/Off command succeeds after the subscribed state confirms the requested value.

To control [Alarm](https://github.com/macjl/matterbridge-securitysystem-core), send **Turn on** to a mode endpoint or to Disarm. Authorize Matterbridge Keypad in the Alarm settings to let it disarm independently of Apple Home.

## USB keypad

USB input is optional. The npm package includes precompiled evdev modules for Linux amd64 and arm64. Install it in the standard Matterbridge container and map the device. Developers can build the local module with `npm run build:usb` using a C compiler and the Node.js and Linux headers.

Pass a dedicated keypad using a mapping such as `--device /dev/input/by-id/DEVICE-event-kbd:/dev/input/alarm-keypad:r`. In **Settings**, enable USB input and select the keypad from the list or enter its path inside the container manually. Use **Refresh keypads** to rescan. Discovery lists readable evdev devices with numeric keys and Enter. Exclusive mode reserves the selected device for the plugin.

Discovery prefers stable Linux aliases under `/dev/input/by-id` or `/dev/input/by-path`. A manually mapped `/dev/input/alarm-keypad` works inside Docker. If you select a numbered `/dev/input/eventN` path, the keypad must be connected when you save it so the plugin can verify its identity on subsequent opens.

The reader supports 32-bit and 64-bit Linux evdev records, ignores held-key repeats, and clears input after disconnect or loss of synchronization. The web keypad remains available when the USB device is absent. Reconnecting USB may require recreating the container so Docker can pass through the new device node. USB input and key press audio were tested with a dedicated Tenkey Keyboard on Linux arm64.

In **Settings**, enable **Beep on each USB key press** for immediate local feedback. It is off by default. On Linux amd64 and arm64 the packaged keypad plays a short tone through the default ALSA output using its bundled backend. In Docker, pass through the sound device (for example `--device /dev/snd`). The beep is independent of Matter, the Audio plugin, and PIN validation. If the output is unavailable or busy, keypad entry still works. The web keypad works on systems without ALSA.

## Install the beta

In the Matterbridge frontend, enter `matterbridge-macjl-securitysystem-keypad` under **Install plugins**, set **Tag or version** to `beta`, then select **Install**. Set a Matterbridge administrator password before configuring the plugins. Keep the administrative interface on a trusted network and serve it over HTTPS when accessed remotely.

## Local installation

```sh
git clone https://github.com/macjl/matterbridge-securitysystem-keypad.git
cd matterbridge-securitysystem-keypad
# Register the checkout with an existing Matterbridge installation.
matterbridge --add "$PWD"
```

Sign in to Matterbridge and open `/plugins/matterbridge-macjl-securitysystem-keypad/`. The web interface follows the browser’s preferred supported language, with English as the fallback. Matterbridge 3.11.2 or later provides authentication for the plugin API.


## Docker

```sh
docker build -t matterbridge-macjl-securitysystem-keypad:local .
docker compose up -d --no-build
```

The image uses Matterbridge 3.11.5 and stores configuration and pairings in `/data`. Keep that volume when replacing or rebuilding the container. HTTP defaults to port 8284 and Matter to UDP port 5545. Deployment parameters are `POC_HTTP_BIND`, `POC_HTTP_PORT`, `POC_MATTER_PORT`, `POC_MDNS_INTERFACE`, and `POC_DATA_DIR`.

To run all three plugins together, clone the repositories side by side. Run `scripts/build-stack.sh` from the Alarm repository and apply the Audio and Keypad `compose.stack.yaml` overrides. Each plugin also runs independently.


## Development and validation

```sh
npm ci
npm run check
npm test
npm pack --dry-run
```

CI checks the source, tests, and package on Node.js 24. Matterbridge supplies the Matter APIs at runtime. UI tests use simulated controllers, and network integration tests use disposable containers and storage.

With the full stack image built, run `KEYPAD_TEST_IMAGE=matterbridge-securitysystem-stack:local bash test/run-integration.sh` and `KEYPAD_TEST_IMAGE=matterbridge-securitysystem-stack:local bash test/run-auth.sh`. USB tests use simulated input.
