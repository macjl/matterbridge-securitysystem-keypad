import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const folder = new URL(`./native/linux-${process.arch}/`, import.meta.url);
const require = createRequire(import.meta.url);
const sampleRate = 48000;
const frames = 1920;
const pcm = Buffer.alloc(frames * 4);

// 40 ms at 850 Hz with a short fade to avoid clicks, stereo signed 16-bit PCM.
for (let frame = 0; frame < frames; frame++) {
  const edge = Math.min(1, frame / 96, (frames - 1 - frame) / 96);
  const sample = Math.round(6000 * edge * Math.sin(2 * Math.PI * 850 * frame / sampleRate));
  pcm.writeInt16LE(sample, frame * 4);
  pcm.writeInt16LE(sample, frame * 4 + 2);
}

if (process.send) {
  try {
    process.env.ALSA_CONFIG_DIR ??= fileURLToPath(new URL('alsa', folder));
    const alsa = require(fileURLToPath(new URL('alsa.node', folder)));
    process.once('disconnect', () => process.exit());
    process.on('message', (pressedAt) => {
      if (Date.now() - pressedAt > 150) return process.send({});
      try {
        const stream = alsa.open('default');
        try { alsa.write(stream, pcm); }
        finally { alsa.drain(stream); }
        process.send({ played: true });
      } catch (error) {
        process.send({ error: error.message });
      }
    });
    process.send({ ready: true });
  } catch (error) {
    process.send({ fatal: true, error: error.message }, () => process.exit(1));
  }
}
