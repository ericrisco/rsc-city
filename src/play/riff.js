// The music of a run on the skatepark: a punk riff played here, note by note. No files and nobody else's song.
const BPM = 176, S8 = 60 / BPM / 2; // an eighth note
const HZ = (n) => 440 * 2 ** ((n - 69) / 12);
// two parts of eight bars: the chord of each bar (its lowest note) and how the guitar plays it
const VERSE = [40, 40, 43, 45, 40, 40, 47, 45], CHORUS = [45, 40, 43, 38, 45, 40, 47, 47];
const CHUG = [1, 1, 1, 1, 1, 1, 1, 1], OPEN = [2, 0, 0, 1, 2, 0, 2, 0];
const LEAD = [64, 67, 71, 69, 67, 64, 62, 64, 67, 71, 74, 71, 69, 67, 66, 67];

export function createRiff(sound) {
  const { ctx, master } = sound;
  let bus = null, timer = null, at = 0, step = 0, paused = false;
  const hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
  { const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const curve = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; curve[i] = Math.tanh(x * 9); }
  function amp() { // a loud guitar: distortion and a dull speaker
    bus = ctx.createGain(); bus.gain.value = 0.34; bus.connect(master);
    const d = ctx.createWaveShaper(), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), g = ctx.createGain();
    d.curve = curve; low.type = 'lowpass'; low.frequency.value = 3300; high.type = 'highpass'; high.frequency.value = 95; g.gain.value = 0.3;
    d.connect(low); low.connect(high); high.connect(g); g.connect(bus);
    bus.guitar = d;
  }
  const env = (g, t, v, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + d); };
  function tone(type, hz, t, d, v, to, slide = null) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(hz, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d); env(g, t, v, d); o.connect(g); g.connect(to); o.start(t); o.stop(t + d + 0.02); }
  function hit(t, d, v, hz, type = 'highpass') { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = hiss; f.type = type; f.frequency.value = hz; env(g, t, v, d); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + d + 0.02); }
  function play(i, t) {
    const bar = Math.floor(i / 8) % 32, k = i % 8, chorus = bar % 16 >= 8, root = (chorus ? CHORUS : VERSE)[bar % 8], how = (chorus ? OPEN : CHUG)[k];
    if (bar < 2 && Math.floor(i / 256) === 0) { hit(t, 0.05, 0.5, 6000); if (bar === 1 && k > 3) hit(t, 0.14, 0.9, 1500, 'bandpass'); return; } // the count
    if (how) for (const n of [0, 7, 12]) tone('sawtooth', HZ(root + n), t, how === 2 ? S8 * 2.6 : S8 * 0.8, 0.2, bus.guitar);
    tone('triangle', HZ(root - 12), t, S8 * 0.95, 0.75, bus);
    if (k === 0 || k === 3 || (chorus && k === 5)) tone('sine', 150, t, 0.14, 1.5, bus, 42);
    if (k === 2 || k === 6) { hit(t, 0.13, 0.95, 1700, 'bandpass'); tone('triangle', 210, t, 0.08, 0.5, bus, 130); }
    hit(t, chorus ? 0.12 : 0.04, chorus && k % 2 === 0 ? 0.42 : 0.26, 7000);
    if (chorus && bar % 32 >= 16 && k % 2 === 0) tone('square', HZ(LEAD[(bar % 4) * 4 + k / 2] + 12), t, S8 * 1.7, 0.11, bus);
    if (bar % 8 === 7 && k > 4) hit(t, 0.1, 0.8, 900, 'bandpass');
  }
  return {
    get on() { return !!timer; },
    start() {
      if (timer) return;
      amp(); step = 0; at = ctx.currentTime + 0.08;
      // a little ahead of time, so that a slow frame does not break the beat
      timer = setInterval(() => { if (paused || ctx.state !== 'running') { at = Math.max(at, ctx.currentTime + 0.05); return; } while (at < ctx.currentTime + 0.25) { play(step++, Math.max(at, ctx.currentTime)); at += S8; } }, 60);
    },
    stop() { if (!timer) return; clearInterval(timer); timer = null; const b = bus; bus = null; b.gain.setTargetAtTime(0, ctx.currentTime, 0.12); setTimeout(() => b.disconnect(), 700); },
    pause(on) { paused = on; },
    hush(on) { bus?.gain.setTargetAtTime(on ? 0.05 : 0.34, ctx.currentTime, 0.1); }, // when you fall
  };
}
