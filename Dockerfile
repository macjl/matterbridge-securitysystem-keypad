ARG MATTERBRIDGE_BASE_IMAGE=luligu/matterbridge:3.11.5
ARG NATIVE_BASE_IMAGE=luligu/matterbridge:3.11.5
FROM ${NATIVE_BASE_IMAGE} AS build
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev linux-libc-dev
WORKDIR /build
COPY native/evdev.c native/
COPY scripts/build-native.mjs scripts/
COPY scripts/bundle-alsa.sh scripts/
RUN node scripts/build-native.mjs && sh scripts/bundle-alsa.sh

FROM scratch AS native-files
COPY --from=build /build/native/ /native/

FROM ${MATTERBRIDGE_BASE_IMAGE}
COPY package.json index.js store.js credentials.js engine.js input.js actions.js content.js beep.js beep-player.js /usr/local/lib/node_modules/matterbridge-macjl-securitysystem-keypad/
COPY --from=build /build/native/ /usr/local/lib/node_modules/matterbridge-macjl-securitysystem-keypad/native/
COPY apps/frontend/build/ /usr/local/lib/node_modules/matterbridge-macjl-securitysystem-keypad/apps/frontend/build/
COPY docker-start.sh /usr/local/bin/matterbridge-macjl-securitysystem-keypad-start
CMD ["/bin/sh", "/usr/local/bin/matterbridge-macjl-securitysystem-keypad-start"]
