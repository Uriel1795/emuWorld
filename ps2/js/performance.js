// Finds where the PS2 processor's time goes, for the core log and for frame captures.
// The core only keeps track of what it's doing right now, this looks at it many times per second.
const SAMPLE_INTERVAL = 7; // milliseconds, not a divider of a frame so that every part of it is seen
const REPORT_INTERVAL = 5; // seconds, short enough to see where a short drop comes from
const LOG_INTERVAL = 20; // seconds between two lines in the log, unless the game gets slower
const STOPPED_SECONDS = 15;
const FULL_SPEED = 57; // nothing to report when the game runs at least this fast

// Same order as WEB_ACTIVITY in the core
const NAMES = ['other', 'waiting', 'translating', 'EE', 'VU0', 'VU1', 'GIF', 'DMA', 'IOP', 'sound', '3D data', 'waiting for VU1'];
// Same order as WEB_COUNT in the core
const COUNTS = ['VIF1 transfers', 'KB', 'VU1 programs', 'VU1 uploads', 'GIF transfers', 'SPR transfers', 'VIF1 reads'];
// Same order as blockKinds in the core
const KINDS = ['EE', 'EE joined', 'IOP', 'VU0', 'VU1'];
// Same as VU1_WAIT_REASON in the core. Anything else is the address of a register, with 8 in front when it's written to.
const WAIT_REASONS = { 1: 'other', 2: 'vblank', 3: 'next transfer', 4: 'nothing else to do', 5: 'PATH3',
  6: 'program change', 7: 'program start', 8: 'VIF1 register', 9: 'dependent transfer' };
const WITH_ADDRESS = { 3: 'EE', 5: 'VU1', 8: 'IOP' };

export class PerformanceReport {
  constructor(core, log) {
    this.core = core;
    this.log = log;
    this.latest = '';
    this.lastLogTime = -Infinity;
    this.lastLogFps = 0;
    this.secondsWithoutDrawing = 0;
    this.drawCount = -1;
    this.clear();
    setInterval(() => document.hidden || this.sample(), SAMPLE_INTERVAL);
  }

  clear() {
    this.seconds = 0;
    this.frames = 0;
    this.processor = 0;
    this.graphics = 0;
    this.samples = 0;
    this.activities = new Array(NAMES.length).fill(0);
    this.vu1Samples = new Array(NAMES.length).fill(0); // only used when VU1 has its own core
    this.addresses = new Map();
    this.counts = this.getCounts();
    this.vu1Waits = this.getVu1Waits();
    this.kinds = this.core.getCompiledKinds().split(',').map(Number);
  }

  getVu1Waits() {
    const waits = this.core.getVu1Waits();
    return new Map(waits ? waits.split(',').map((wait) => {
      const [reason, count, time] = wait.split(':');
      return [reason, [Number(count), Number(time)]];
    }) : []);
  }

  getCounts() {
    return this.core.getCounts().split(',').map(Number);
  }

  sample() {
    const value = this.core.getActivity();
    const activity = value % 16;
    this.samples++;
    this.activities[activity]++;
    this.vu1Samples[this.core.getVu1Activity() % 16]++;
    if (!WITH_ADDRESS[activity]) return;
    this.addresses.set(value, (this.addresses.get(value) ?? 0) + 1);
  }

  // Called every second
  addSecond(fps, processor, graphics) {
    if (document.hidden) return this.clear();
    this.followDrawing();
    this.seconds++;
    this.frames += fps;
    this.processor += processor;
    this.graphics += graphics;
    if (this.seconds < REPORT_INTERVAL) return;
    this.latest = this.describe();
    const average = this.frames / this.seconds;
    const now = performance.now() / 1000;
    if (average < FULL_SPEED && (now - this.lastLogTime >= LOG_INTERVAL || average < this.lastLogFps - 5)) {
      this.log(this.latest);
      this.lastLogTime = now;
      this.lastLogFps = average;
    }
    this.clear();
  }

  // A game that crashed still gets 60 frames per second, all of them empty
  followDrawing() {
    const counts = this.getCounts();
    const drawCount = counts[0] + counts[4];
    this.secondsWithoutDrawing = drawCount === this.drawCount ? this.secondsWithoutDrawing + 1 : 0;
    this.drawCount = drawCount;
    if (this.secondsWithoutDrawing === STOPPED_SECONDS) this.log(`The game didn't draw anything for ${STOPPED_SECONDS} seconds. ${this.describe()}`);
  }

  describe() {
    if (!this.seconds || !this.samples) return this.latest;
    const average = (total) => (total / this.seconds).toFixed(0);
    const percent = (count) => `${((count * 100) / this.samples).toFixed(0)}%`;
    const parts = this.activities
      .map((count, i) => ({ name: NAMES[i], count }))
      .filter(({ count }) => count * 100 >= this.samples)
      .sort((a, b) => b.count - a.count)
      .map(({ name, count }) => `${name} ${percent(count)}`);
    const busiest = [...this.addresses].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, count], i) => {
      const name = WITH_ADDRESS[value % 16];
      const address = Math.floor(value / 16);
      // A game that waits for something shows up as a few instructions that take a lot of time
      const code = name === 'EE' && i < 3 ? ` [${this.core.getInstructions(address, 8)}]` : '';
      return `${name} ${address.toString(16).padStart(8, '0')} ${percent(count)}${code}`;
    });
    const vu1Busy = this.vu1Samples.reduce((total, count, i) => total + (NAMES[i] === 'waiting' || NAMES[i] === 'other' ? 0 : count), 0);
    if (vu1Busy) parts.push(`(VU1's own core: ${percent(vu1Busy)})`);
    const waits = [...this.getVu1Waits()].map(([reason, [count, time]]) => {
      const [oldCount, oldTime] = this.vu1Waits.get(reason) ?? [0, 0];
      return { name: WAIT_REASONS[reason] ?? reason, count: count - oldCount, time: (time - oldTime) / 1000 };
    }).filter(({ time }) => time > 1).sort((a, b) => b.time - a.time).slice(0, 5)
      .map(({ name, count, time }) => `${name} ${(time / Math.max(this.frames, 1)).toFixed(1)} ms x${(count / Math.max(this.frames, 1)).toFixed(1)}`);
    if (waits.length) parts.push(`[waits for VU1, per frame: ${waits.join(', ')}]`);
    // For each frame, what the 3D part of the PS2 has to do
    const frames = Math.max(this.frames, 1);
    const kinds = this.core.getCompiledKinds().split(',').map(Number);
    const translated = KINDS.map((name, i) => `${name} ${kinds[i] - this.kinds[i]}`).join(', ');
    const counts = this.getCounts().map((count, i) => {
      const amount = ((count - this.counts[i]) >>> 0) / (COUNTS[i] === 'KB' ? 64 : 1) / frames;
      return `${COUNTS[i]} ${amount.toFixed(amount < 10 ? 1 : 0)}`;
    });
    return `Performance: ${average(this.frames)} FPS, PS2 CPU ${average(this.processor)}%, graphics ${average(this.graphics)}%`
      + ` | ${parts.join(', ')} | per frame: ${counts.join(', ')} | translated while playing: ${translated} | busiest: ${busiest.join(', ')}`;
  }
}

// What the page runs on
export function describeDevice() {
  let gpu = 'unknown';
  try {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    gpu = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* only for information */ }
  return [
    `Browser: ${navigator.userAgent}`,
    `Graphics: ${gpu}`,
    `Processor cores: ${navigator.hardwareConcurrency}, memory: ${navigator.deviceMemory ?? 'unknown'} GB`,
  ].join('\n');
}
