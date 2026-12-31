// The sounds of play mode, made up on the spot: no files. Everything that happens away from you gets quieter with the distance.
export function createSound() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = localStorage.getItem('rsc-mute') === '1' ? 0 : 0.5;
  const press = ctx.createDynamicsCompressor(); // so that ten things at once do not crackle
  master.connect(press); press.connect(ctx.destination);

  // one second of noise, used by all
  const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  let ear = null; // where you are
  const far = (at) => (at && ear ? 1 / (1 + (Math.hypot(at.x - ear.x, at.z - ear.z) / 16) ** 2) : 1);
  const now = () => ctx.currentTime;

  function blip(freq, to, dur, type = 'square', vol = 0.25, at = null, delay = 0) {
    vol *= far(at); if (vol < 0.004) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = now() + delay;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
  }
  // to: the filter slides there, which is what makes a bang sound like one
  function noise(dur, vol = 0.3, freq = 900, { to = freq, type = 'bandpass', at = null, delay = 0, q = 0.8 } = {}) {
    vol *= far(at); if (vol < 0.004) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = now() + delay;
    s.buffer = hiss; s.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.9); s.stop(t + dur);
  }

  const shot = (id, at = null) => {
    if (id === 'ak') { noise(0.05, 0.75, 5200, { to: 1500, type: 'lowpass', at }); noise(0.24, 0.32, 1300, { to: 180, type: 'lowpass', at }); blip(170, 48, 0.1, 'triangle', 0.5, at); } else if (id === 'mg') { noise(0.05, 0.4, 3400, { to: 900, type: 'lowpass', at }); blip(150, 50, 0.06, 'triangle', 0.3, at); } else if (id === 'cop') { noise(0.05, 0.4, 3800, { to: 1200, type: 'lowpass', at }); noise(0.16, 0.14, 900, { to: 200, type: 'lowpass', at }); } else { noise(0.04, 0.6, 6500, { to: 2200, type: 'lowpass', at }); noise(0.18, 0.24, 1800, { to: 260, type: 'lowpass', at }); blip(260, 70, 0.08, 'triangle', 0.35, at); }
  };
  const boom = (at = null, power = 1) => { noise(0.12, 0.9 * power, 4200, { to: 400, type: 'lowpass', at }); noise(1.6, 0.85 * power, 700, { to: 45, type: 'lowpass', at }); blip(95, 24, 0.9, 'sine', 0.8 * power, at); };
  const launch = () => { noise(0.16, 0.7, 900, { to: 3200, type: 'bandpass' }); noise(0.9, 0.4, 2600, { to: 380, type: 'bandpass' }); blip(140, 40, 0.25, 'sine', 0.5); };
  const click = () => noise(0.03, 0.25, 4200);
  const reload = (dur) => { for (const [k, f] of [[0.12, 2400], [0.55, 1500], [0.62, 3000], [0.92, 2100]]) noise(0.045, 0.32, f, { delay: dur * k, q: 2 }); };
  const draw = () => { noise(0.05, 0.16, 2600, { q: 2 }); noise(0.05, 0.14, 3600, { delay: 0.07, q: 2 }); };
  const whoosh = () => noise(0.17, 0.26, 1800, { to: 5200, q: 1.4 });
  const thud = (v = 0.4, at = null) => { noise(0.14, v, 420, { to: 90, type: 'lowpass', at }); blip(110, 45, 0.1, 'sine', v * 0.8, at); };
  const crash = (v = 0.5, at = null) => { noise(0.35, v, 2600, { to: 260, type: 'lowpass', at }); noise(0.2, v * 0.5, 5200, { to: 2600, at, delay: 0.03 }); blip(130, 40, 0.18, 'triangle', v * 0.7, at); };
  const whizz = () => noise(0.09, 0.14, 3600, { to: 1400, q: 5 }); // a bullet that passes near
  const pickup = () => { blip(620, 930, 0.09, 'triangle', 0.2); blip(930, 1400, 0.14, 'triangle', 0.18, null, 0.08); };
  // the court and the café
  const bounce = (v, at = null) => { blip(150, 62, 0.09, 'sine', 0.42 * v, at); noise(0.04, 0.12 * v, 900, { to: 300, type: 'lowpass', at }); };
  const swish = (at = null) => noise(0.28, 0.3, 5200, { to: 2400, q: 1.6, at });
  const rim = (at = null) => { blip(415, 398, 0.3, 'triangle', 0.22, at); blip(1130, 1090, 0.16, 'sine', 0.09, at); };
  const perfect = () => { blip(880, 880, 0.08, 'sine', 0.16); blip(1320, 1320, 0.16, 'sine', 0.16, null, 0.07); };
  const cheer = (v = 1) => { for (const [f, q, d] of [[900, 1.2, 0], [1500, 1.6, 0.05], [2300, 2, 0.1]]) noise(1.3, 0.13 * v, f, { to: f * 1.25, q, delay: d }); };
  const whistle = () => { for (const d of [0, 0.05, 0.1, 0.15, 0.2]) blip(2350, 2280, 0.07, 'square', 0.05, null, d); };
  // the match: a buzzer, glass that breaks, something that catches fire, and the people of the stands
  const buzzer = () => { blip(196, 194, 0.9, 'sawtooth', 0.16); blip(147, 146, 0.9, 'square', 0.1); };
  const glass = () => { noise(0.5, 0.5, 6800, { to: 3200, q: 1.2 }); for (let i = 0; i < 9; i++) blip(2200 + Math.random() * 3800, 1800, 0.18 + Math.random() * 0.2, 'sine', 0.07, null, Math.random() * 0.5); };
  const ignite = () => { noise(0.9, 0.5, 300, { to: 2600, type: 'lowpass' }); noise(1.3, 0.3, 900, { to: 160, type: 'lowpass', delay: 0.35 }); blip(70, 160, 0.6, 'sine', 0.4); };
  const clink = () => { blip(2600, 2560, 0.35, 'sine', 0.14); blip(3900, 3860, 0.25, 'sine', 0.08, null, 0.015); };
  const horn = () => { blip(392, 392, 0.35, 'square', 0.14); blip(494, 494, 0.35, 'square', 0.1); };

  // --- what sounds without a break: engine, tyres and rotor ---
  const hum = (type) => { const o = ctx.createOscillator(); o.type = type; o.start(); return o; };
  const engA = hum('sawtooth'), engB = hum('square'), engF = ctx.createBiquadFilter(), engG = ctx.createGain();
  engF.type = 'lowpass'; engF.frequency.value = 400; engG.gain.value = 0;
  engA.connect(engF); engB.connect(engF); engF.connect(engG); engG.connect(master);
  const loop = (freq, q, type = 'bandpass') => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = hiss; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); return { f, g }; };
  const stands = loop(620, 0.6), high = loop(1500, 1.4);
  const tyre = loop(1150, 7), wheels = loop(420, 0.7), steel = loop(3100, 5), blades = loop(260, 1.2, 'lowpass');
  const chop = hum('square'), chopG = ctx.createGain();
  chop.frequency.value = 11; chopG.gain.value = 0; chop.connect(chopG); chopG.connect(blades.g.gain);
  // what you fly: the blades that beat the air, or the engine that sings
  const lift = loop(260, 1.1, 'lowpass'), beat = hum('square'), beatG = ctx.createGain(), song = hum('sawtooth'), songF = ctx.createBiquadFilter(), songG = ctx.createGain();
  beat.frequency.value = 11; beatG.gain.value = 0; beat.connect(beatG); beatG.connect(lift.g.gain);
  songF.type = 'lowpass'; songF.frequency.value = 500; songG.gain.value = 0; song.connect(songF); songF.connect(songG); songG.connect(master);
  const glide = (p, v, k = 0.06) => p.setTargetAtTime(v, now(), k);
  // gears: the note climbs, falls and climbs again
  function engine(speed, throttle, top = 30, on = true) {
    if (!on) { glide(engG.gain, 0, 0.12); return; }
    const x = Math.min(1.25, speed / top) * 4, gear = Math.min(3, Math.floor(x)), f = 46 + gear * 9 + (x - gear) * 62 + throttle * 8;
    glide(engA.frequency, f); glide(engB.frequency, f * 0.5); glide(engF.frequency, 260 + f * 5 + throttle * 420);
    glide(engG.gain, 0.055 + throttle * 0.05 + Math.min(0.03, speed / 900), 0.1);
  }
  // the skateboard: wheels on the concrete, and metal on a rail
  const roll = (v, rough = false) => { glide(wheels.g.gain, v * (rough ? 0.42 : 0.2), 0.05); glide(wheels.f.frequency, (rough ? 240 : 380) + v * 520); };
  const scrape = (v) => glide(steel.g.gain, v * 0.12, 0.03);
  const crowd = (v) => { glide(stands.g.gain, v * 0.09, 0.25); glide(high.g.gain, Math.max(0, v - 0.45) * 0.1, 0.2); glide(stands.f.frequency, 480 + v * 420, 0.3); };
  const skid = (v) => glide(tyre.g.gain, Math.min(0.13, v * 0.13), 0.05);
  // power: 0-1 · push: how fast it goes
  const HOVER = { heli: { hiss: 0.26, beat: 0.24, hz: 11, air: 260, song: 0.012, note: 74 }, tilt: { hiss: 0.17, beat: 0.1, hz: 26, air: 620, song: 0.03, note: 168 }, ship: { hiss: 0.2, beat: 0, hz: 6, air: 340, song: 0.05, note: 58 }, dragon: { hiss: 0.16, beat: 0, hz: 6, air: 380, song: 0, note: 60 } };
  function hover(kind, power = 0, push = 0) {
    const h = HOVER[kind], on = h ? power : 0, wind = kind === 'dragon' ? push : 0.75 + push * 0.45;
    glide(lift.g.gain, h ? h.hiss * on * wind : 0, 0.12); glide(beatG.gain, h ? h.beat * on : 0, 0.12); glide(songG.gain, h ? h.song * on * (0.7 + push * 0.6) : 0, 0.12);
    if (!h) return;
    glide(beat.frequency, h.hz * (0.35 + on * 0.65 + push * 0.12)); glide(lift.f.frequency, h.air * (0.7 + push * 0.9)); glide(song.frequency, h.note * (0.45 + on * 0.55 + push * 0.6)); glide(songF.frequency, 260 + push * 900);
  }
  function rotor(at) { const v = at ? far(at) : 0; glide(blades.g.gain, v * 0.3, 0.15); glide(chopG.gain, v * 0.28, 0.15); }

  return {
    ctx, master, blip, noise, shot, boom, launch, click, reload, draw, whoosh, thud, crash, whizz, pickup, horn, bounce, swish, rim, perfect, cheer, whistle, buzzer, glass, ignite, crowd, clink, engine, skid, roll, scrape, rotor, hover,
    listen(p) { ear = p; },
    quiet() { engine(0, 0, 1, false); skid(0); roll(0); scrape(0); crowd(0); rotor(null); hover(null); },
    mute() { const m = master.gain.value > 0; master.gain.value = m ? 0 : 0.5; localStorage.setItem('rsc-mute', m ? '1' : '0'); return m; },
  };
}
