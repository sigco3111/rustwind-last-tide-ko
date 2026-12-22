// Recorded one-shots (generated sound effects, announcer lines) layered on top of the synthesised audio.
// Every sample is optional: a name that was never loaded, or failed to decode, simply plays nothing,
// so the game sounds exactly like the all-synth version until files are added.

// Downloads start as soon as the game knows the file list (before any AudioContext exists), so the
// first sounds of a race — the countdown — are already decoded when they are needed.
const downloads = new Map();

/** Start (or reuse) the download of one file. Resolves to an ArrayBuffer. */
export function prefetch(url) {
  let job = downloads.get(url);
  if (!job) {
    job = fetch(url).then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))));
    job.catch(() => downloads.delete(url)); // allow a retry later
    downloads.set(url, job);
  }
  return job;
}

/** Where the sound really starts (seconds) and the gain that brings its peak to `level`. */
function measure(buffer, level) {
  const d = buffer.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak < 1e-4) return { offset: 0, gain: 1 };
  let i = 0;
  while (Math.abs(d[i]) < peak * 0.15) i++;
  return { offset: Math.max(0, i / buffer.sampleRate - 0.012), gain: level ? Math.min(12, level / peak) : 1 };
}

export class SampleBank {
  /**
   * @param ctx   AudioContext
   * @param buses { name: AudioNode } destinations a sample can be routed to
   */
  constructor(ctx, buses, levels = {}) {
    this.levels = levels; // name -> peak level the sample is brought to
    this.tuned = new Map();
    this.ctx = ctx;
    this.buses = buses;
    this.buffers = new Map();
    this.pending = new Map();
    this.lastPlayed = new Map();
  }

  has(name) {
    return this.buffers.has(name);
  }

  /** Fetch + decode `{ name: url }`. Safe to call repeatedly; failures are ignored. */
  load(manifest) {
    const jobs = [];
    for (const [name, url] of Object.entries(manifest || {})) {
      if (!url || this.buffers.has(name) || this.pending.has(name)) continue;
      const job = prefetch(url)
        .then((data) => this.ctx.decodeAudioData(data.slice(0))) // decode a copy: decoding detaches its input
        .then((buffer) => {
          this.tuned.set(name, measure(buffer, this.levels[name]));
          this.buffers.set(name, buffer);
        })
        .catch((err) => {
          if (typeof console !== 'undefined') console.warn('[audio] sample skipped:', name, err && err.message);
        })
        .finally(() => this.pending.delete(name));
      this.pending.set(name, job);
      jobs.push(job);
    }
    return Promise.all(jobs);
  }

  /**
   * Play a loaded sample once.
   * @param opts.bus      destination bus name (default 'sfx')
   * @param opts.gain     linear gain (default 1)
   * @param opts.rate     playback rate (default 1)
   * @param opts.cooldown seconds during which the same sample will not restart (default 0)
   * @returns true if it started
   */
  play(name, opts = {}) {
    const buffer = this.buffers.get(name);
    if (!buffer) {
      // still decoding: play it as soon as it is ready, unless that takes too long to still make sense
      const job = this.pending.get(name);
      if (!job || opts.late) return false;
      const asked = this.ctx.currentTime;
      job.then(() => {
        if (this.ctx.currentTime - asked < 0.4) this.play(name, { ...opts, late: true });
      });
      return true;
    }
    const now = this.ctx.currentTime;
    const cooldown = opts.cooldown || 0;
    if (cooldown > 0 && now - (this.lastPlayed.get(name) ?? -1e9) < cooldown) return false;
    this.lastPlayed.set(name, now);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = opts.rate || 1;
    const gain = this.ctx.createGain();
    const tune = this.tuned.get(name) || { offset: 0, gain: 1 };
    gain.gain.value = (opts.gain ?? 1) * tune.gain;
    src.connect(gain).connect(this.buses[opts.bus || 'sfx'] || this.buses.sfx);
    src.start(now + 0.005, tune.offset); // skip the silence in front of generated sounds
    return true;
  }
}
