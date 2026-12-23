/** Keeps the screen on while a session runs, and reports what the browser really granted. */

export type WakeState = 'off' | 'on' | 'refused' | 'unsupported';

export class ScreenWake {
  private wanted = false;
  private pending = false;
  private sentinel: WakeLockSentinel | null = null;
  private readonly onChange: (state: WakeState) => void;

  constructor(onChange: (state: WakeState) => void) {
    this.onChange = onChange;
    // The browser drops the lock whenever the page is hidden.
    document.addEventListener('visibilitychange', () => void this.acquire());
  }

  enable(): void {
    this.wanted = true;
    void this.acquire();
  }

  disable(): void {
    this.wanted = false;
    void this.sentinel?.release().catch(() => {});
    this.sentinel = null;
    this.onChange('wakeLock' in navigator ? 'off' : 'unsupported');
  }

  private async acquire(): Promise<void> {
    if (!this.wanted || this.pending || this.sentinel) return;
    if (document.visibilityState !== 'visible') return;
    if (!('wakeLock' in navigator)) {
      this.onChange('unsupported');
      return;
    }
    this.pending = true;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!this.wanted) {
        await sentinel.release();
        return;
      }
      this.sentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.sentinel !== sentinel) return;
        this.sentinel = null;
        this.onChange('off');
      });
      this.onChange('on');
    } catch {
      // Typically low-power mode or a browser policy.
      if (this.wanted) this.onChange('refused');
    } finally {
      this.pending = false;
    }
  }
}
