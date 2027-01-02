// Keeps what the log says in the browser, so that it can still be sent after the page froze, crashed or was reloaded.
const CURRENT = 'sessionLog';
const PREVIOUS = 'previousSessionLog';
const MAX_LENGTH = 200000; // the end is what matters
const SAVE_INTERVAL = 2000; // milliseconds

// Storage can be full or not allowed, the log is never worth an error
const read = (key) => {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
};
const write = (key, text) => {
  try { localStorage.setItem(key, text); } catch { /* see above */ }
};

export class SessionLog {
  constructor(getText) {
    this.getText = getText;
    this.saved = '';
    this.active = false;
    this.previous = read(PREVIOUS);
  }

  // Called when a game starts, so that opening the page again doesn't replace the log of the last game
  start() {
    const last = read(CURRENT);
    if (last) {
      this.previous = last;
      write(PREVIOUS, last);
    }
    this.active = true;
    this.startTime = new Date().toLocaleString();
    setInterval(() => this.save(), SAVE_INTERVAL);
    addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => this.save());
  }

  save() {
    if (!this.active) return;
    const text = `Started ${this.startTime}\n${this.getText()}`.slice(-MAX_LENGTH);
    if (text === this.saved) return;
    this.saved = text;
    write(CURRENT, text);
  }

  getLastGame() {
    return this.active ? this.previous : read(CURRENT) || this.previous;
  }
}
