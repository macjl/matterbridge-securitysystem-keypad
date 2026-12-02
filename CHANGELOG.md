# Changelog

## 0.2.0-beta.3

- Add optional local audio feedback for USB key presses. The feature starts disabled and uses the default ALSA output on Linux amd64 and arm64.
- Bundle the playback backend so the feature works in a stock Matterbridge container with audio device access.

## 0.2.0-beta.2

- Ship precompiled Linux amd64 and arm64 USB modules in the npm package.

## 0.2.0-beta.1

- Publish under the new npm package name `matterbridge-macjl-securitysystem-keypad`.
- Prefer persistent USB paths and verify device identity before reopening a numbered evdev path.

- Offer English and French configuration interfaces based on browser language.
- Show PINs, sequences, paired devices and recent commands in tables.
- List bridged accessories with identifiers and let users rename them locally.
- Detect accessible Linux keypads and keep manual device path entry.

## 0.2.0-alpha.2

- Adopt the package name `matterbridge-securitysystem-keypad` in the repository, Docker image, and configuration interface.
- Preserve Matter accessory and controller IDs.

## 0.2.0-alpha.1 — 2026-11-27

- Prepare the first public preview from local prototype 0.1.1.
- Standardize tabs, collapsible editors, empty states, keyboard navigation, dark mode, and mobile layouts.
- Use native Matterbridge authentication.
- Add the Apache-2.0 license, locked dependencies, and reproducible CI and tests.
- Preserve technical names, Matter identities, and storage.

Earlier versions were local prototypes.
