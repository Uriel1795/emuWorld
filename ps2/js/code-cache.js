// Keeps the game code that the core translated, so that it doesn't have to do it again next time.
// Everything stays in this browser, separately for each game.
import { CORE_VERSION } from './version.js';

const MAX_SIZE = 128 * 1024 * 1024; // for each game
const SAVE_INTERVAL = 5000;

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (transaction) => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  transaction.onabort = transaction.onerror = () => reject(transaction.error);
});

function openDatabase() {
  const request = indexedDB.open('ps2-code', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('parts', { autoIncrement: true }).createIndex('game', 'game');
  };
  return done(request);
}

export class CodeCache {
  constructor(core, game) {
    this.core = core;
    // Code made by another version of the core can't be used
    this.game = `${CORE_VERSION}:${game}`;
    this.size = 0;
    this.db = null;
    this.saving = false;
    this.cleared = false; // had code from another version of the core
    this.prepared = false; // the game's main program was already translated
  }

  // Code from this session will be there next time
  get isSaving() { return !!this.db && this.size <= MAX_SIZE; }

  // Has to be done before the game starts. Never prevents it from starting.
  async load() {
    try {
      this.db = await openDatabase();
      const transaction = this.db.transaction('parts', 'readwrite');
      const store = transaction.objectStore('parts');

      const games = store.index('game');
      const oldVersions = IDBKeyRange.bound('', `${CORE_VERSION}:`, false, true);
      const newerThanThis = IDBKeyRange.lowerBound(`${CORE_VERSION};`); // ';' comes right after ':'
      for (const range of [oldVersions, newerThanThis]) {
        const request = games.openKeyCursor(range);
        for (let cursor; (cursor = await done(request));) {
          if (cursor.key.slice(cursor.key.indexOf(':')) === this.game.slice(this.game.indexOf(':'))) this.cleared = true;
          store.delete(cursor.primaryKey);
          cursor.continue();
        }
      }

      const keys = await done(games.getAllKeys(this.game));
      const records = await done(games.getAll(this.game));
      const parts = records.map((part) => part.data);
      this.prepared = records.some((part) => part.prepared);
      this.size = parts.reduce((total, part) => total + part.length, 0);
      if (!this.size) return;
      if (parts.length > 50) {
        // Each session adds many small parts, make a single one out of them
        const code = new Uint8Array(this.size);
        let offset = 0;
        for (const part of parts) {
          code.set(part, offset);
          offset += part.length;
        }
        for (const key of keys) store.delete(key);
        store.add({ game: this.game, data: code, prepared: this.prepared });
      }
      await finished(transaction);
      for (const part of parts) {
        if (!part.length) continue;
        const address = this.core.beginAddSavedCode(part.length);
        new Uint8Array(this.core.wasmMemory.buffer, address, part.length).set(part);
        this.core.endAddSavedCode();
      }
    } catch (err) {
      console.warn('Saved code is not available:', err);
    }
  }

  // Translates the game's main program before the game starts, so that it doesn't have to be done while playing.
  // It's read from the player's own disc. It takes a few seconds, only the first time.
  async prepare(program, onProgress) {
    if (this.prepared) return;
    try {
      this.core.FS.writeFile('/work/program.elf', program);
      // Phones only allow a few workers
      const maxThreads = matchMedia('(pointer: coarse)').matches ? 4 : 8;
      const threads = Math.min(Math.max((navigator.hardwareConcurrency || 4) - 1, 1), maxThreads);
      this.core.precompile('/work/program.elf', threads);
      const start = performance.now();
      let progress;
      while ((progress = this.core.getPrecompileProgress()) < 1) {
        if (!progress && performance.now() > start + 4000) {
          this.core.cancelPrecompile();
          throw new Error("the browser didn't start a worker for it");
        }
        if (performance.now() > start + 60000) throw new Error('it takes too long');
        onProgress(progress);
        await new Promise((resolve) => { setTimeout(resolve, 50); });
      }
      this.prepared = true;
      this.core.FS.unlink('/work/program.elf');
      await this.save();
    } catch (err) {
      console.warn("Couldn't translate the game ahead of time:", err); // then it's done while playing
    }
  }

  start() {
    setInterval(() => this.save(), SAVE_INTERVAL);
    document.addEventListener('visibilitychange', () => document.hidden && this.save());
    addEventListener('pagehide', () => this.save());
  }

  // Happens when saved code can't be loaded. Everything is translated while playing from then on.
  async discard() {
    const { db } = this;
    this.db = null;
    try {
      const transaction = db.transaction('parts', 'readwrite');
      const store = transaction.objectStore('parts');
      for (const key of await done(store.index('game').getAllKeys(this.game))) store.delete(key);
      // Trying again would give the same result
      store.add({ game: this.game, data: new Uint8Array(), prepared: true });
      await finished(transaction);
    } catch (err) {
      console.warn("Couldn't remove saved code:", err);
    }
  }

  async save() {
    if (!this.db || this.saving) return;
    if (this.core.isSavedCodeBroken()) return this.discard();
    if (this.size > MAX_SIZE) return;
    const data = this.core.takeNewCode();
    if (!data.length) return;
    this.saving = true;
    try {
      const transaction = this.db.transaction('parts', 'readwrite');
      transaction.objectStore('parts').add({ game: this.game, data, prepared: this.prepared });
      await finished(transaction);
      this.size += data.length;
    } catch (err) {
      console.warn("Couldn't save code:", err); // storage is full, for example
      this.db = null;
    }
    this.saving = false;
  }
}
