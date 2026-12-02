import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';

const native = new URL(`./native/linux-${process.arch}/alsa.node`, import.meta.url);

export class KeyBeep {
  supported = process.platform === 'linux' && ['arm64', 'x64'].includes(process.arch) && existsSync(native);
  error = null;
  child;
  timeout;
  pending = 0;
  retryAfter = 0;

  constructor(warn) {
    this.warn = warn;
  }

  configure(enabled) {
    this.enabled = enabled && this.supported;
    if (this.enabled) this.start();
    else {
      this.stop();
      this.error = null;
    }
  }

  start() {
    if (this.child || Date.now() < this.retryAfter) return;
    let child;
    try {
      child = fork(new URL('./beep-player.js', import.meta.url), {
        execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
    } catch (error) {
      this.fail(error.message);
      return;
    }
    this.child = child;
    this.armTimeout();
    child.on('message', (message) => {
      if (this.child !== child) return;
      if (message.fatal) return this.fail(message.error);
      if (!message.ready) this.pending--;
      this.armTimeout(this.pending > 0);
      if (message.error) {
        this.retryAfter = Date.now() + 1000;
        this.setError(message.error);
      } else if (message.played) this.error = null;
    });
    child.on('error', (error) => {
      if (this.child === child) this.fail(error.message);
    });
    child.on('exit', () => {
      if (this.child === child) this.fail('Key press audio worker stopped.');
    });
  }

  play() {
    if (!this.enabled || Date.now() < this.retryAfter) return;
    this.start();
    if (this.pending >= 4) return;
    const child = this.child;
    if (!child?.connected) return;
    if (this.pending++ === 0) this.armTimeout();
    // Send only a timestamp. Every accepted key plays exactly the same tone.
    child.send(Date.now(), (error) => {
      if (error && this.child === child) this.fail(error.message);
    });
  }

  armTimeout(pending = true) {
    clearTimeout(this.timeout);
    if (pending) this.timeout = setTimeout(() => this.fail('Key press audio timed out.'), 1500).unref();
  }

  setError(message) {
    if (this.error !== message) this.warn(message);
    this.error = message;
  }

  fail(message) {
    this.stop();
    this.retryAfter = Date.now() + 1000;
    this.setError(message);
  }

  stop() {
    const child = this.child;
    this.child = undefined;
    this.pending = 0;
    this.armTimeout(false);
    child?.kill('SIGKILL');
  }
}
