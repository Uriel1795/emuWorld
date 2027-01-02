// Tells the player why a game stutters when it's only because its code is being translated for the first time.
const SLOW_FPS = 50; // PAL games run at 50
const BUSY = 0.15; // part of the time spent translating
const SECONDS_IN_A_ROW = 2;
const QUIET_TIME = 90; // seconds before saying it again

export class SlowNotice {
  constructor(show, codeCache) {
    this.show = show;
    this.codeCache = codeCache;
    this.slowSeconds = 0;
    this.quiet = 0;
  }

  // What to expect from the next session
  get nextTime() {
    return this.codeCache.isSaving ? ' It will be smoother next time.' : '';
  }

  start() {
    // Played before, or most of it was translated ahead of time
    if (this.codeCache.size || this.codeCache.prepared) return;
    const reason = this.codeCache.cleared
      ? 'The player was updated, so this game has to get ready again.'
      : 'This is the first time this game runs in this browser.';
    this.show(`${reason} Expect some stutters while you play.${this.nextTime}`, 14);
    this.quiet = QUIET_TIME;
  }

  // Called every second
  addSecond(fps, translating) {
    if (document.hidden) return;
    if (this.quiet > 0) this.quiet--;
    this.slowSeconds = fps < SLOW_FPS && translating > BUSY ? this.slowSeconds + 1 : 0;
    if (this.slowSeconds < SECONDS_IN_A_ROW || this.quiet > 0) return;
    this.show(`Getting a new part of the game ready.${this.nextTime}`, 7);
    this.quiet = QUIET_TIME;
  }
}
