// Remembers which shaders each game uses and creates them before it starts. Creating them
// when an effect shows up for the first time makes the game freeze for a moment.
import { KNOWN_SHADERS } from './known-shaders.js';

const PREFIX = 'shaders:';
// Needs to change along with SHADERCAPS in the core, since the numbers then have another meaning.
// Other updates of the core can keep what was found before.
const FORMAT = 's1';
// Same thing as s1, from when this was the version of the core
const SAME_FORMATS = ['26'];
const MAX_COUNT = 1000;
const MAX_WAIT = 60000;

export class ShaderCache {
  constructor(core, game, serial) {
    this.core = core;
    this.key = `${PREFIX}${FORMAT}:${game}`;
    this.shaders = new Set(KNOWN_SHADERS[serial] ?? []);
  }

  // Never prevents the game from starting
  async prepare() {
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(PREFIX) || key.startsWith(`${PREFIX}${FORMAT}:`)) continue;
        const separator = key.indexOf(':', PREFIX.length);
        const newKey = `${PREFIX}${FORMAT}${key.slice(separator)}`;
        if (SAME_FORMATS.includes(key.slice(PREFIX.length, separator)) && !localStorage.getItem(newKey)) {
          localStorage.setItem(newKey, localStorage.getItem(key));
        }
        localStorage.removeItem(key);
      }
      const saved = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      for (const shader of saved) if (Number.isSafeInteger(shader) && shader >= 0) this.shaders.add(shader);
    } catch (err) {
      console.warn('Saved shaders are not available:', err);
    }
    if (!this.shaders.size) return;
    this.core.prepareShaders([...this.shaders].slice(0, MAX_COUNT));
    const start = performance.now();
    while (this.core.isPreparingShaders() && performance.now() - start < MAX_WAIT) {
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  }

  start() {
    setInterval(() => this.save(), 5000);
    addEventListener('pagehide', () => this.save());
  }

  save() {
    const added = this.core.takeNewShaders();
    if (!added.length || this.shaders.size > MAX_COUNT) return;
    for (const shader of added) this.shaders.add(shader);
    try {
      localStorage.setItem(this.key, JSON.stringify([...this.shaders]));
    } catch {}
  }
}
