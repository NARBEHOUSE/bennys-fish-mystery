/**
 * Benny's Fish Mystery. One Web Audio context for local lake ambience,
 * equipment, guidance and the analyser on Walt's recorded dialogue.
 */
RT.audio = (function () {
  'use strict';

  const U = RT.util;

  let ctx = null;
  let master = null, lakeBus=null, nextBed=0, nextBird=0, ducked=false;
  let broken = false;
  let enabled = U.load('sound', true);

  /* Continuous engine drone */
  let engineOsc = null, engineSub = null, engineFilter = null, engineGain = null;
  let engineRunning = false;

  function ensure() {
    if (broken) return null;
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { broken = true; return null; }
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55 * RT.v2.settings.effects;
      lakeBus=ctx.createGain();
      lakeBus.gain.value=.5*RT.v2.settings.ambience;
      lakeBus.connect(ctx.destination);
      master.connect(ctx.destination);
    } catch (e) {
      broken = true;
      return null;
    }
    return ctx;
  }

  /** Browsers start the context suspended until a user gesture. */
  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  // Recorded voice goes directly to the output, never through the effects
  // fader. Its envelope animates Walt while silence closes his mouth.
  const sources=new WeakMap();
  function measure(clip){
    const c=ensure();
    if(!c || (c.state!=='running'&&!sources.has(clip)))return null;
    const analyser=c.createAnalyser();analyser.fftSize=1024;
    let source=sources.get(clip);
    if(!source){source=c.createMediaElementSource(clip);sources.set(clip,source)}
    source.connect(analyser);analyser.connect(c.destination);
    return {analyser,samples:new Uint8Array(analyser.fftSize),
      disconnect(){source.disconnect();analyser.disconnect()}};
  }
  let lastMix='',poll=0;
  function soundscape(dt,location){
    if(!ctx || ctx.state!=='running')return;
    poll-=dt;
    if(poll<=0){
      poll=.09;
      ducked=U.speaking();
      const s=RT.v2.settings;
      const signature=[s.effects,s.ambience,ducked,enabled].join('/');
      if(lastMix!==signature){
        lastMix=signature;
        master.gain.setTargetAtTime(enabled?.55*s.effects*(ducked?.73:1):0,now(),.045);
        lakeBus.gain.setTargetAtTime(enabled?.52*s.ambience*(ducked?.27:1):0,now(),.15);
      }
    }
    if(!enabled || location==='shop' || document.hidden)return;
    const t=now();
    if(t>=nextBed){
      // Wind laps against the dock and the hull at rest. The moving
      // boat supplies its own short bow waves, without a noise loop.
      nextBed=t+1.15+Math.random()*2.7;
      if(!craft)waterSound('lap',Math.sin(t)*.48,.079);
    }
    if(t>=nextBird && !ducked){
      nextBird=t+12+Math.random()*19;
      const pitch=480+Math.random()*86;
      for(const [delay,a,b,d] of [[0,1,1.22,.61],[.55,1.22,1.18,.43],[1.04,1.21,.89,.68]])
        tone(pitch*a,d,{slideTo:pitch*b,vol:.035,delay,ambient:true,pan:.35});
    }
  }
  function netSound(){
    noise(.28,{freq:1300,vol:.055});
    for(let i=0;i<7;i++)tone(290+Math.random()*350,.084,{slideTo:1020,delay:.45+i*.065,vol:.026});
  }
  function now() { return ctx ? ctx.currentTime : 0; }

  /**
   * Build a gain → (optional pan) → master chain.
   * StereoPannerNode is what makes the left/right cues land in the matching
   * ear, which is the whole point of the audio guidance.
   */
  let sceneMix=null, writingScene=false;
  function chain(pan,ambient) {
    const out=writingScene&&sceneMix?sceneMix:ambient?lakeBus:master;
    const g = ctx.createGain();
    if (pan !== undefined && pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = U.clamp(pan, -1, 1);
      g.connect(p);
      p.connect(out);
    } else {
      g.connect(out);
    }
    return g;
  }

  /** One shaped oscillator note. */
  function tone(freq, dur, opts) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    opts = opts || {};
    try {
      const t0 = now() + (opts.delay || 0);
      const g = chain(opts.pan,opts.ambient);
      const osc = c.createOscillator();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (opts.slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
      }
      const vol = (opts.vol === undefined ? 0.16 : opts.vol);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  /** Filtered white noise — crashes, whooshes, tyre scuffs. */
  function noise(dur, opts) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    opts = opts || {};
    try {
      const t0 = now() + (opts.delay || 0);
      const frames = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, frames, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

      const src = c.createBufferSource();
      src.buffer = buf;

      const filt = c.createBiquadFilter();
      filt.type = opts.filterType || 'lowpass';
      filt.frequency.setValueAtTime(opts.freq || 900, t0);
      if (opts.freqTo) filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqTo), t0 + dur);
      filt.Q.value = opts.q || 1;

      const g = chain(opts.pan,opts.ambient);
      const vol = (opts.vol === undefined ? 0.22 : opts.vol);
      if(opts.attack) {
        g.gain.setValueAtTime(0,t0);
        g.gain.linearRampToValueAtTime(vol,t0+Math.min(opts.attack,dur*.8));
      } else g.gain.setValueAtTime(vol,t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(filt); filt.connect(g);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch (e) { /* ignore */ }
  }

  /* ── Engine drone ─────────────────────────────────────────────────────── */

  function startEngine(profile) {
    if (!enabled || engineRunning) return;
    const c = ensure();
    if (!c) return;
    try {
      engineGain = c.createGain();
      engineGain.gain.value = 0.0001;
      engineGain.connect(master);

      engineFilter = c.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 620;
      engineFilter.Q.value = 4;
      engineFilter.connect(engineGain);

      engineOsc = c.createOscillator();
      engineOsc.type = (profile === 'spaceship') ? 'sine' : 'sawtooth';
      engineOsc.frequency.value = 70;
      engineOsc.connect(engineFilter);

      // A detuned sub an octave down gives the drone some weight.
      engineSub = c.createOscillator();
      engineSub.type = 'triangle';
      engineSub.frequency.value = 35;
      engineSub.connect(engineFilter);

      engineOsc.start();
      engineSub.start();
      engineGain.gain.exponentialRampToValueAtTime(0.09, now() + 0.6);
      engineRunning = true;
    } catch (e) { /* ignore */ }
  }

  /** @param {number} speedNorm 0..1 — how fast we are going relative to top speed. */
  function updateEngine(speedNorm, boosting) {
    if (!engineRunning || !ctx) return;
    try {
      const t = now();
      const base = 62 + speedNorm * 118 + (boosting ? 40 : 0);
      engineOsc.frequency.setTargetAtTime(base, t, 0.08);
      engineSub.frequency.setTargetAtTime(base * 0.5, t, 0.08);
      engineFilter.frequency.setTargetAtTime(480 + speedNorm * 1500, t, 0.12);
      engineGain.gain.setTargetAtTime(enabled ? (0.055 + speedNorm * 0.075) : 0.0001, t, 0.15);
    } catch (e) { /* ignore */ }
  }

  function stopEngine() {
    if (!engineRunning) return;
    try {
      engineGain.gain.setTargetAtTime(0.0001, now(), 0.12);
      const o = engineOsc, s = engineSub;
      setTimeout(() => {
        try { o.stop(); s.stop(); } catch (e) {}
      }, 400);
    } catch (e) { /* ignore */ }
    engineOsc = engineSub = engineFilter = engineGain = null;
    engineRunning = false;
  }

  /* ── Game sounds ──────────────────────────────────────────────────────── */

  /**
   * The directional guidance cue. Pitch AND stereo position both encode the
   * direction so it reads whether or not the player is wearing headphones.
   */
  function cue(dir) {
    if (dir < 0) {
      tone(392, 0.16, { pan: -0.85, type: 'triangle', vol: 0.22 });
      tone(523, 0.18, { pan: -0.85, type: 'triangle', vol: 0.20, delay: 0.13 });
    } else if (dir > 0) {
      tone(659, 0.16, { pan: 0.85, type: 'triangle', vol: 0.22 });
      tone(880, 0.18, { pan: 0.85, type: 'triangle', vol: 0.20, delay: 0.13 });
    } else {
      tone(523, 0.20, { type: 'sine', vol: 0.18 });
    }
  }

  function cleared() {
    tone(784, 0.10, { type: 'sine', vol: 0.14 });
    tone(1047, 0.14, { type: 'sine', vol: 0.12, delay: 0.08 });
  }

  function crash() {
    noise(0.42, { freq: 1600, freqTo: 90, vol: 0.34 });
    tone(90, 0.34, { type: 'square', vol: 0.20, slideTo: 42 });
  }

  function bump() {
    noise(0.16, { freq: 700, freqTo: 160, vol: 0.18 });
  }

  function pickup(index) {
    const scale = [523, 587, 659, 784, 880, 988, 1175];
    const f = scale[Math.min(index || 0, scale.length - 1)];
    tone(f, 0.16, { type: 'triangle', vol: 0.20 });
    tone(f * 1.5, 0.22, { type: 'sine', vol: 0.15, delay: 0.09 });
  }

  function boost() {
    noise(0.55, { freq: 300, freqTo: 4200, vol: 0.22, filterType: 'bandpass', q: 2 });
    tone(220, 0.5, { type: 'sawtooth', vol: 0.14, slideTo: 1200 });
  }

  function stunt() {
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      tone(f, 0.22, { type: 'triangle', vol: 0.17, delay: i * 0.07 }));
    noise(0.7, { freq: 500, freqTo: 3000, vol: 0.14, filterType: 'bandpass', q: 1.5 });
  }

  function shield() {
    tone(659, 0.3, { type: 'sine', vol: 0.16, slideTo: 1319 });
  }

  function countdown(n) {
    if (n > 0) tone(440, 0.22, { type: 'square', vol: 0.20 });
    else       tone(880, 0.5,  { type: 'square', vol: 0.24 });
  }

  function fanfare() {
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.42, { type: 'triangle', vol: 0.20, delay: i * 0.13 }));
    tone(1568, 0.7, { type: 'sine', vol: 0.16, delay: 0.55 });
  }

  /**
   * That fish was one of the ones the job wanted.
   *
   * A rising three-note figure, and the whole figure rises as the job fills
   * up: the third of three sounds higher than the first of three, so the ear
   * is told both THAT it counted and roughly how far along it is. Warm
   * triangles, clearly not the bite alarm and clearly not a menu blip.
   *
   * `have` and `need` are the counts after the catch; call it with neither
   * and it plays the middle of the range.
   */
  function missionTick(have, need) {
    const k = (need > 0) ? Math.max(0, Math.min(1, (have || 0) / need)) : 0.5;
    const base = 392 + 130 * k;                    // G4 up toward C5
    [0, 4, 7].forEach((semi, i) => {
      tone(base * Math.pow(2, semi / 12), 0.26, {
        type: 'triangle', vol: 0.16, delay: i * 0.085
      });
    });
  }

  /**
   * One going back in the water.
   *
   * Soft, low, and over quickly - two falling notes and a small plop. It must
   * not sound like a mistake, because it is not one: the fish was under the
   * limit and the limit is a rule, not a penalty.
   */
  function release() {
    tone(392, 0.14, { type: 'sine', vol: 0.09 });
    tone(294, 0.20, { type: 'sine', vol: 0.08, delay: 0.11 });
    tone(160, 0.09, { type: 'sine', vol: 0.07, delay: 0.24 });
  }

  function fail() {
    [440, 392, 330, 262].forEach((f, i) =>
      tone(f, 0.3, { type: 'triangle', vol: 0.18, delay: i * 0.14 }));
  }

  /* ── Obstacle warning ─────────────────────────────────────────────────────
   * A repeating pulse for as long as the vehicle is lined up with something
   * solid. Deliberately low and dry so it doesn't blur into the bright
   * direction cues, and it simply stops the moment the path is clear.
   */
  let warnTimer = null;

  function startWarning() {
    if (warnTimer || !enabled) return;
    const pulse = () => {
      tone(196, 0.11, { type: 'square', vol: 0.13 });
      tone(147, 0.13, { type: 'square', vol: 0.10, delay: 0.11 });
    };
    pulse();
    warnTimer = setInterval(pulse, 460);
  }

  function stopWarning() {
    if (warnTimer) { clearInterval(warnTimer); warnTimer = null; }
  }

  function menuMove() { tone(660, 0.07, { type: 'square', vol: 0.09 }); }

  /* ── Pulling over ────────────────────────────────────────────────────────
     This used to borrow menuMove - a 660Hz SQUARE blip - and fire it every
     quarter second for as long as the boat was coming round. Fifteen of those
     in a row is an alarm, not an invitation. These are soft sines on a warm
     rising third: an open, a couple of quiet pips while the offer stands, and
     a resolve when the boat commits. */

  /** The offer opens: two warm notes, going up. */
  function pullOpen() {
    tone(392.0, 0.16, { type: 'sine', vol: 0.10 });                 // G4
    tone(523.3, 0.26, { type: 'sine', vol: 0.09, delay: 0.11 });    // C5
  }

  /** A soft pip while the offer stands. `k` is 0..1 through the window. */
  function pullTick(k) {
    const f = 466 + 180 * Math.max(0, Math.min(1, k || 0));
    tone(f, 0.09, { type: 'sine', vol: 0.055 });
  }

  /** Committed: a settled, friendly resolve. */
  function pullGo() {
    tone(523.3, 0.14, { type: 'sine', vol: 0.10 });                 // C5
    tone(659.3, 0.30, { type: 'sine', vol: 0.09, delay: 0.10 });    // E5
  }
  function menuSelect() {
    tone(523, 0.09, { type: 'square', vol: 0.12 });
    tone(784, 0.13, { type: 'square', vol: 0.10, delay: 0.07 });
  }
  function menuBlocked() { tone(150, 0.16, { type: 'square', vol: 0.10 }); }

  /* ── Settings ─────────────────────────────────────────────────────────── */
  function setEnabled(on) {
    enabled = !!on;
    U.save('sound', enabled);
    poll=0;
    if (!enabled) { stopBoat(); stopEngine(); stopWarning(); stopReelLoop(); }
    if (window.SafeAudio && window.SafeAudio.setEnabled) {
      try { window.SafeAudio.setEnabled(enabled); } catch (e) {}
    }
  }
  function isEnabled() { return enabled; }


  /* ══════════════════════════════════════════════════════════════════════
     FISHMASTER — water, motor, reel, bite
     Every cue with a left/right meaning is stereo-panned; everything without
     one is centred. "Fish on!" has no direction, so it sits dead centre. (§7.2)
     ══════════════════════════════════════════════════════════════════════ */

  /**
   * The zone direction cue. Reuses the racer's two-note guidance tone, which
   * already encodes direction as pitch AND stereo position — low in the left
   * ear, high in the right — so it reads with or without headphones.
   * 'both' plays each side in turn, left first.
   */
  function panTone(side) {
    if (side === 'left')  { cue(-1); return; }
    if (side === 'right') { cue(1); return; }
    if (side === 'both')  { cue(-1); setTimeout(() => cue(1), 300); return; }
    cue(0);
  }

  /** Holding toward a side with no zone on it. A shrug, not a buzzer. */
  function nothingThere() {
    tone(180, 0.14, { type: 'sine', vol: 0.10, slideTo: 130 });
    noise(0.12, { freq: 420, freqTo: 160, vol: 0.07 });
  }

  /* ── Water at the hull and paddle ────────────────────────────────────────
   * Short, independent splashes leave space between strokes. Each is built
   * once in memory. A sheet of filtered spray surrounds many tiny, rising
   * bubble resonances. The slower, larger bubbles sit closest to the blade.
   */
  const wetClips=new Map();
  const wetKinds={
    // seconds, spray brightness, bubbles, lowest resonance (Hz)
    dip:   [.39,1120,116,172],
    lift:  [.57,1750, 59,330],
    wash:  [.73,1310,126,296],
    lap:   [.92, 990, 98,235]
  };
  function waterClip(kind,variant){
    const key=kind+variant;
    if(wetClips.has(key))return wetClips.get(key);
    const [length,cut,density,low]=wetKinds[kind];
    const rate=24000, clip=ctx.createBuffer(1,Math.round(length*rate),rate);
    const a=clip.getChannelData(0),n=a.length;
    const dip=kind==='dip',lift=kind==='lift',lap=kind==='lap';
    // Independent random state keeps all the audio grain out of the game RNG.
    let seed=(variant+37)*cut+density;
    function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    function swell(start,dur,vol,bright,peak){
      let mid=0,bass=0,ripple=0,foam=0;
      const z=Math.floor(start*rate),frames=Math.ceil(dur*rate);
      const hi=1-Math.exp(-6.283*bright/rate);
      for(let i=0;i<frames && i+z<n;i++){
        const u=i/frames;
        const shape=u<peak?u/peak:(1-u)/(1-peak);
        mid+=hi*(rand()*2-1-mid);
        foam+=Math.min(1,1.8*hi)*(mid-foam);
        bass+=.043*(foam-bass);
        ripple+=.012*(rand()-.5-ripple);
        a[z+i]+=vol*shape*(foam-bass)*(1+6*ripple);
      }
    }
    function bubble(start,hz,vol){
      const z=Math.round(start*rate),life=(.013+12/hz)*(.67+.7*rand());
      const frames=Math.round(rate*life),pitch=6.283*hz/rate;
      const rise=.04+rand()*.19;
      for(let i=0;i<frames&&z+i<n;i++){
        const u=i/frames;
        a[z+i]+=vol*Math.min(1,i/9)*(1-u)**3*Math.sin(i*pitch*(1+u*rise));
      }
    }
    if(dip){
      swell(0,.139,.48,cut*1.63,.26);
      swell(.008,.27,1.05,490,.4);
      swell(.075,.31,.66,cut,.53);
      for(let j=0;j<7;j++)bubble(.025+j*.034+rand()*.018,245+rand()*280,.14);
    }else if(lift){
      swell(0,.18,.62,cut,.26);
      swell(.025,.235,.55,1100,.34);
    }else{
      swell(.005,length*.97,.56,cut*.74,.42);
      for(let j=0;j<7;j++)swell(rand()*length*.61,length*(.12+.26*rand()),
        .15+.38*rand(),cut*(.4+1.3*rand()),.24+.48*rand());
    }
    for(let j=0;j<density;j++){
      const u=rand(),h=rand();
      const t=lift?.21*u:dip?.353*u:length*(.035+.88*u);
      const strength=(dip||lift)?(1-u**2)*Math.min(1,u*7):4*u*(1-u);
      // As the blade goes deeper the splash darkens to a closer gurgle.
      const depth=dip?1.39-.70*u:1;
      bubble(t,low*(1+11*h*h)*depth,strength*(.036+.227*rand())*(1-.55*h));
    }
    // Separate droplets after the blade has cleared the surface.
    if(lift||lap)for(let j=0;j<5;j++){
      const at=(lift?.13:.34)+j*.071+rand()*.055;
      const hz=530+rand()*1470;
      bubble(at,hz,.213-j*.024);
      bubble(at+.004,hz*.67,.105-j*.012);
      swell(at,.037,.095,3210,.09);
    }
    let peak=.001;
    for(const v of a)peak=Math.max(peak,Math.abs(v));
    for(let i=0;i<n;i++)a[i]*=Math.min(1,i/65,(n-i-1)/330)/peak;
    wetClips.set(key,clip);
    return clip;
  }

  let craft='',speed=0,washAt=0,rail=1,outboard=null;
  const movingSounds=new Set(),lastTake={};
  function waterSound(kind,pan,volume,rate=1){
    const ambient=kind==='wash'||kind==='lap';
    if(!enabled||!ctx||!(ambient?RT.v2.settings.ambience:RT.v2.settings.effects))return;
    try{
      const src=ctx.createBufferSource();
      const take=lastTake[kind]=((lastTake[kind]||0)+1+Math.floor(Math.random()*3))%4;
      src.buffer=waterClip(kind,take);
      src.playbackRate.value=rate*(.91+.18*Math.random());
      const g=chain(pan,ambient);
      g.gain.value=volume*(.92+.16*Math.random());
      src.connect(g);
      if(kind!=='lap'){
        movingSounds.add(g);
        src.onended=()=>movingSounds.delete(g);
      }
      src.start();
    }catch(e){ /* A missing effect must never interrupt steering. */ }
  }

  // Only a moving motorboat has an outboard. A pair of uneven firing
  // pulses with a short exhaust tail replaces the continuous sawtooth.
  function motorSound(power){
    const t=now();
    if(!outboard){
      const src=ctx.createBufferSource(),g=chain();
      const rate=24000;
      if(!wetClips.has('motor')){
        const clip=ctx.createBuffer(1,rate*2,rate),a=clip.getChannelData(0);
        let low=0;
        for(let i=0;i<a.length;i++){
          const s=i/rate,phase=s*64+.075*Math.sin(3*Math.PI*s)+.034*Math.sin(13*Math.PI*s);
          const r=phase%1;
          low+=.11*(Math.random()*2-1-low);
          a[i]=Math.sin(phase*6.2831853)*.27+
            (.39*Math.sin(phase*12.56637)+.23*Math.sin(phase*18.84956)+low*1.4)*
            (1-r)**2*(Math.floor(phase)%2?.84:1);
        }
        wetClips.set('motor',clip);
      }
      src.buffer=wetClips.get('motor');src.loop=true;
      g.gain.value=0;
      src.connect(g);src.start();
      outboard={src,g,last:-1};
    }
    if(Math.abs(power-outboard.last)<.012)return;
    outboard.last=power;
    outboard.src.playbackRate.setTargetAtTime(.71+.67*power,t,.14);
    outboard.g.gain.setTargetAtTime(.014+.049*power,t,.11);
  }
  function stopBoat(){
    if(!craft&&!outboard&&!movingSounds.size)return;
    craft='';speed=washAt=0;
    const t=now();
    if(outboard){
      outboard.g.gain.setTargetAtTime(0,t,.034);
      outboard.src.stop(t+.18);
      outboard=null;
    }
    // Silence the current stroke without cutting off a voice or UI cue.
    for(const g of movingSounds)g.gain.setTargetAtTime(0,t,.018);
    movingSounds.clear();
  }
  function boatMotion(id,power,yaw){
    if(!enabled||document.hidden||!ctx||ctx.state!=='running'||power<.06||
        (id!=='canoe'&&id!=='kayak'&&id!=='motorboat')){
      stopBoat();return;
    }
    if(craft!==id){stopBoat();craft=id}
    speed=unit(power);
    const motor=craft==='motorboat';
    try{
      if(motor)motorSound(speed);
      const t=now();
      if(t<washAt)return;
      rail=-rail;
      washAt=t+(.31+.22*Math.random())/(.55+.55*speed+(motor?.36:0));
      const turning=U.clamp(rail*yaw,-1,1);
      waterSound('wash',rail*.48,(motor?.144:.106)*speed*(1+.25*turning),.81+.24*speed);
    }catch(e){stopBoat()}
  }
  function paddle(side,entering){
    if(craft!=='canoe'&&craft!=='kayak')return;
    // Keep the blade inside the wider stereo field of navigation cues.
    const kayak=craft==='kayak';
    const strength=(.31+.69*speed)*(ducked?.43:1);
    waterSound(entering?'dip':'lift',side*(entering?.34:.42),
      (entering?.171:.108)*strength,(kayak?1.04:.86)*(.91+.09*speed));
  }

  /* ── Casting and the bite ────────────────────────────────────────────── */

  const unit = n => Number.isFinite(n) ? U.clamp(n,0,1) : 0;
  const hiss = (dur,from,to,vol,delay=0,q=1,attack=.002) =>
    noise(dur,{freq:from,freqTo:to,vol,delay,q,attack,filterType:'bandpass'});

  // The cast and the point of entry are separate events. A pause in midair
  // delays the plop too. The bail opens, the blank straightens, line slips
  // through the guides and the last few coils whistle past the tip.
  function cast(power=.65,airTime=.82) {
    const p=unit(power);
    reelClick(.35);
    hiss(.16,410,1090,.09+.1*p,.012,.8,.047);
    hiss(.20,2150,620,.11+.10*p,.056,.84,.03);
    // The swish peaks on the forward stroke, the finer sound follows
    // the payout. A short drop should be quiet again before it splashes.
    hiss(Math.min(airTime*.86,1.2),5300,1220,.051+.06*p,.121,3.1,.082);
    tone(238+46*p,.18,{slideTo:125,vol:.027,delay:.069});
  }

  // Entrained bubbles rise in pitch. A heavy magnet gives a deeper hollow
  // tap and pushes more water aside than a bobber does.
  function castLand(power=.65,magnet=false) {
    const k=(.75+.25*unit(power))*(magnet?1.3:1), f=magnet?141:236;
    tone(f,.126,{slideTo:f*1.68,vol:.086*k});
    hiss(.11,2950,760,.14*k);
    hiss(.26,810,240,.105*k,.018,.72,.017);
    tone(f*2.13,.08,{slideTo:f*3.2,vol:.037*k,delay:.062});
    tone(f*3.5,.072,{slideTo:f*4.7,vol:.021*k,delay:.121});
  }

  // A small knock on the float. Keep the two rising alert notes distinct
  // and centered so they still tell a player exactly when to set the hook.
  function nibble() {
    tone(191,.095,{slideTo:154,vol:.056});
    hiss(.046,970,470,.072,.007);
    tone(304,.064,{slideTo:326,vol:.021,delay:.074});
  }
  function biteAlert() {
    hiss(.17,1800,470,.125);
    tone(165,.128,{slideTo:315,vol:.081});
    tone(587,.16,{type:'triangle',vol:.24});
    tone(880,.26,{type:'triangle',vol:.24,delay:.15});
  }
  function hookSet(size=.4) {
    const k=unit(size);
    hiss(.115,540,3800,.176,0,1.05,.026);
    hiss(.15,4750,1420,.091,.03,2.6);
    tone(325-78*k,.14,{slideTo:136-31*k,vol:.083,delay:.043});
    reelClick(k);
  }

  // A winding pawl makes a pair of short impacts per tooth. Under drag
  // the smaller clutch teeth chatter much faster. Render two revolutions
  // of each to mono buffers once. Browser audio time keeps even spacing
  // even on slow frames. Separate randomness never alters the next bite.
  const reelBuffers = new Map();
  let reel=null, creakAt=-1;
  function wheel(drag) {
    if (reelBuffers.has(drag)) return reelBuffers.get(drag);
    const rate=ctx.sampleRate, length=Math.round(1.32*rate);
    const b=ctx.createBuffer(1,length,rate), samples=b.getChannelData(0);
    const teeth=drag?56:16, tau=Math.PI*2;
    const random=U.rng(drag?3751:7321).next;
    const body=drag?1230:731;
    let grain=0, slow=0;
    for(let i=0;i<length;i++) {
      const angle=tau*i/length*2;
      grain+=.35*(random()*2-1-grain);
      slow+=.075*(grain-slow);
      const weight=.77+.23*Math.cos(angle);
      const mesh=tau*i/length*(drag?808:428)+.9*Math.sin(angle);
      samples[i]=weight*((grain-slow)*(drag?.34:.20)+slow*.35+
        Math.sin(mesh)*(drag?.036:.018)+Math.sin(mesh*.5)*.012);
    }
    function impact(at,force,pitch) {
      let grit=0;
      for(let i=0; i<.028*rate; i++) {
        const t=i/rate, phase=tau*t*pitch;
        grit+=.59*(random()*2-1-grit);
        const sound=.43*Math.sin(phase)*Math.exp(-201*t)+
          .33*Math.sin(phase*2.67)*Math.exp(-421*t)+
          .19*Math.sin(phase*.51)*Math.exp(-273*t)+grit*Math.exp(-441*t);
        samples[(at+i)%length]+=force*sound*Math.min(1,t*4600);
      }
    }
    for(let j=0;j<teeth;j++) {
      const a=tau*j/teeth;
      const at=Math.round((j+.079*Math.sin(2*a)+random()*.029)*length/teeth);
      const force=(.61+.19*Math.cos(2*a)+random()*.18)*(j%2?.86:1);
      impact(at,force,body*(.97+.06*random()));
      impact(at+Math.round(rate*(drag?.0036:.0097)),force*.45,body*1.56);
    }
    reelBuffers.set(drag,b);
    return b;
  }
  function stopReelLoop() {
    if (!reel) return;
    const {source,level}=reel;
    reel=null;
    try {
      const t=now();
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(0,t,.01);
      source.stop(t+.065);
    } catch (e) { /* a closed context is already silent */ }
  }
  // +1 winds in, -1 gives line, 0 rests. One source per continuous
  // direction. Speed controls cadence while load brightens the clutch.
  function reelMotion(direction,speed,tension) {
    const v=unit(speed), k=unit(tension), drag=direction<0;
    if(!enabled || !direction || v<.015) return stopReelLoop();
    const c=ensure();
    if(!c)return;
    try {
      const rate=(.39+v*.88)*(drag?1+k*.22:1-k*.12);
      if(reel && reel.drag!==drag)stopReelLoop();
      if(!reel) {
        const buffer=wheel(drag);
        const source=c.createBufferSource(), filter=c.createBiquadFilter(), level=c.createGain();
        source.buffer=buffer;source.loop=true;
        source.playbackRate.value=rate;
        filter.type='lowpass';filter.Q.value=.48;
        level.gain.value=0;
        source.connect(filter);filter.connect(level);level.connect(master);
        source.onended=()=>{source.disconnect();filter.disconnect();level.disconnect()};
        source.start();
        reel={drag,source,filter,level};
      }
      const {source,filter,level}=reel, t=now();
      const gain=(drag?.155:.145)*(.44+.56*Math.sqrt(v))*(.79+.31*k);
      source.playbackRate.setTargetAtTime(rate,t,.044);
      filter.frequency.setTargetAtTime((drag?3250:2100)+k*2800+v*800,t,.056);
      level.gain.setTargetAtTime(gain,t,.024);
    } catch (e) { stopReelLoop(); }
  }
  function reelStart(size) {
    const k=unit(size);
    reelMotion(1,.89-.27*k,k);
  }
  function reelClick(size) {
    const f=1230-410*unit(size);
    hiss(.022,f*2.6,f*.86,.13);
    tone(f,.028,{slideTo:f*.78,vol:.062});
    hiss(.026,3170,1120,.094,.015);
    tone(f*.48,.043,{vol:.037,delay:.016});
  }
  function reelStop() {
    stopReelLoop();
    reelClick(.77);
    tone(178,.091,{slideTo:102,vol:.046,delay:.014});
  }
  function lineCreak() {
    const t=now();
    if(t-creakAt<.4)return;
    creakAt=t;
    hiss(.27,630,1550,.1,0,2.2,.022);
    tone(228,.29,{type:'triangle',vol:.083,slideTo:316});
    tone(351,.21,{vol:.025,slideTo:417,delay:.067});
  }
  function freeSpool() {
    hiss(.28,3750,1130,.098);
    reelClick(.13);
  }
  function splash() {
    noise(.47,{freq:1580,freqTo:325,vol:.255,attack:.009});
    tone(177,.15,{slideTo:122,vol:.069,delay:.039});
    hiss(.26,3450,910,.122,.043,.87,.017);
    hiss(.26,1740,625,.078,.158,.92,.021);
    for (const [at,f] of [[.095,343],[.146,524],[.235,398],[.315,782]])
      tone(f,.088,{slideTo:f*1.58,vol:.035,delay:at});
  }
  function chargeTick(frac) {
    const k=unit(frac);
    // Preserve rising power cues over soft line-guide friction.
    tone(420+520*k,.066,{type:'triangle',vol:.099});
    hiss(.079,650+1190*k,400,.069,.006);
  }

  /** The aimer sweeping round. Soft, and panned to where it is pointing. */
  function aimTick(pan) {
    tone(700, 0.03, { type: 'sine', vol: 0.05, pan: U.clamp(pan, -1, 1) });
  }


  /** The take is missed and the fish spits the hook. A shrug, not a buzzer. */
  function spitHook() {
    noise(0.20, { freq: 900, freqTo: 260, vol: 0.12 });
    tone(300, 0.16, { type: 'sine', vol: 0.10, slideTo: 190 });
  }

  /** A beat before the fish runs — the cue to let go. Rising, centred. */
  function runWarn() {
    tone(330, 0.14, { type: 'triangle', vol: 0.22 });
    tone(494, 0.20, { type: 'triangle', vol: 0.22, delay: 0.12 });
    tone(659, 0.26, { type: 'triangle', vol: 0.20, delay: 0.26 });
  }

  /** The line parts. The one genuinely bad sound in the game. */
  function lineSnap() {
    noise(0.10, { freq: 5200, freqTo: 1800, vol: 0.30 });
    tone(880, 0.16, { type: 'sawtooth', vol: 0.18, slideTo: 120 });
    noise(0.40, { freq: 700, freqTo: 120, vol: 0.16, delay: 0.06 });
  }

  // A moving pressure wave, then a short churn just before the line parts.
  function rigRush(side,surface) {
    noise(.79,{freq:165,freqTo:510,attack:.53,vol:.34,q:.82,pan:-.52*side});
    noise(.55,{delay:.39,freq:338,freqTo:490+990*surface,attack:.35,vol:.21,q:.74,pan:-.18*side});
    tone(97,.26,{delay:.62,slideTo:49,vol:.095});
  }

  // A pair of tail beats moving off the other side of the line. The
  // higher frequencies of the wash fall away with depth.
  function rigKick(side,surface) {
    noise(.26,{freq:710+620*surface,freqTo:118,attack:.026,vol:.32,q:.86,pan:.09*side});
    tone(122,.21,{slideTo:47,vol:.115,pan:.12*side});
    noise(.63,{delay:.12,freq:510+850*surface,freqTo:92,attack:.06,vol:.3,q:.84,pan:.45*side});
    tone(87,.21,{delay:.15,slideTo:41,vol:.078,pan:.41*side});
  }

  /** Scenery brushed in passing — a wake, and nothing else. (§6.6) */
  function wake() {
    noise(0.30, { freq: 1200, freqTo: 320, vol: 0.10 });
  }

  /* ── THE WARDEN'S ACOUSTIC SONAR ──────────────────────────────────────
     Not a submarine's blip: a music box on a brass frame, with a tuned comb
     in it, played down into a hundred and twenty feet of water. Walt calls
     them chimes, low and warm, and that is what these are - two notes a fifth
     apart with a long tail on them, and the lake breathing underneath.

     `sonarPing` is one call of it. `sonarEcho` is what comes back once
     something down there starts to rise: the same shape, an octave and a half
     below, half a second late and slower to fade. */
  // under the TTS voice (2026-12-08): sonar, echo and bell scale, was 1
  const SCENE_GAIN = 0.7;
  function sonarPing() {
    if (!enabled || !ensure()) return;
    const k = SCENE_GAIN;
    tone(587.33, 2.6, { type: 'triangle', vol: 0.13 * k });                // D5
    tone(880.00, 2.2, { type: 'triangle', vol: 0.09 * k, delay: 0.16 });   // A5
    /* The water it goes into. Barely there, and it stops the two notes
       sounding like a doorbell in a hallway. */
    noise(1.8, { freq: 420, freqTo: 120, vol: 0.035 * k, filterType: 'lowpass' });
  }

  function sonarEcho() {
    if (!enabled || !ensure()) return;
    const k = SCENE_GAIN;
    tone(146.83, 3.4, { type: 'sine', vol: 0.16 * k, delay: 0.5 });        // D3
    tone(220.00, 3.0, { type: 'sine', vol: 0.11 * k, delay: 0.72 });       // A3
    /* Something displacing a great deal of water, a long way down. */
    noise(2.6, { freq: 180, freqTo: 55, vol: 0.10 * k, filterType: 'lowpass' });
  }

  /* A ping every couple of seconds for as long as the dish is in the water.
     Returns nothing: the interface stops it, and stopping it twice is safe. */
  let sonarTimer = null;
  function startSonar() {
    if (sonarTimer) return;
    sonarPing();
    sonarTimer = setInterval(sonarPing, 2400);
  }
  function stopSonar() {
    if (sonarTimer) { clearInterval(sonarTimer); sonarTimer = null; }
  }

  /* ── THE WARDEN'S BELL ────────────────────────────────────────────────
     Struck brass, which is not a sine wave and not a chord either: a
     fundamental with inharmonic partners over it - the fifth, the octave, and
     a minor tenth that gives a bell its ache - all decaying at different
     rates, the high ones first. Rung out over open water, so it is allowed to
     ring for a long time. */
  function bellRing(delay) {
    if (!enabled || !ensure()) return;
    const d = delay || 0;
    const PARTIALS = [[293.66, 4.2, 0.15], [440.00, 3.4, 0.085],
                      [587.33, 2.6, 0.065], [698.46, 1.9, 0.045],
                      [1174.66, 1.1, 0.028]];
    PARTIALS.forEach(function (p) {
      tone(p[0], p[1], { type: 'sine', vol: p[2] * SCENE_GAIN, delay: d });
    });
    /* The clapper hitting it, which is the half of a bell that is not tone. */
    noise(0.10, { freq: 2600, freqTo: 900, vol: 0.07 * SCENE_GAIN, delay: d });
  }

  // The sonar's open fifth becomes a three-note response and then a
  // resolved chord. The short bed shares the lake level and its speech duck.
  let music=null;
  function hushScene(){
    if(!ctx)return;
    const fade=node=>{
      if(!node)return;
      node.gain.cancelScheduledValues(now());
      node.gain.setTargetAtTime(0,now(),.025);
      setTimeout(()=>node.disconnect(),180);
    };
    fade(music);fade(sceneMix);
    music=null;sceneMix=null;
  }
  function sceneChord(scene,index){
    if(!enabled || !ensure())return;
    if(!sceneMix){sceneMix=ctx.createGain();sceneMix.connect(master)}
    if(!music){music=ctx.createGain();music.connect(lakeBus)}
    writingScene=true;
    try{
      if(index===scene.sfxAt)bellToll();
      if(scene.bell&&index===0)sonarPing();
      if(scene.sonar&&index===2)sonarEcho();
      if(scene.spring&&index===0)for(let i=0;i<5;i++)
        noise(.045,{freq:i%2?2600:2000,vol:.06,delay:i*.49,filterType:'bandpass'});
    }finally{writingScene=false}
    const d=scene.spring?[2,7,12,11,14]:scene.sonar?[0,-5,0,7,12,9,7]:[0,7,9,12,5,0];
    const root=146.83*Math.pow(2,(d[index]||0)/12);
    const high=scene.sonar&&index<5?1.5:1.25;
    for(const [ratio,volume] of [[.5,.12],[1,.108],[1.004,.057],[high,.052],[2,.035]]){
      const osc=ctx.createOscillator(),gain=ctx.createGain(),t=now();
      osc.frequency.setValueAtTime(root*ratio,t);
      gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(volume,t+1.05);
      gain.gain.exponentialRampToValueAtTime(.0001,t+6.4);
      osc.connect(gain);gain.connect(music);osc.start(t);osc.stop(t+6.45);
    }
  }

  /** Twice, out over the water, the way a warden would. */
  function bellToll() { bellRing(0); bellRing(1.5); }

  return {
    resume, setEnabled, isEnabled, measure, soundscape, netSound,
    /* The end of the story: the sonar played down into the trench, what
       answers it, and the bell rung on the water. */
    sonarPing, sonarEcho, startSonar, stopSonar, bellRing, bellToll, sceneChord, hushScene,
    // fishmaster
    panTone, nothingThere, boatMotion, paddle, stopBoat,
    cast, chargeTick, aimTick, biteAlert, nibble, missionTick, release, spitHook, runWarn, lineSnap, reelStart, reelClick, reelStop, stopReelLoop, lineCreak, freeSpool,
    splash, wake, castLand, hookSet, reelMotion, rigRush, rigKick,
    startEngine, updateEngine, stopEngine,
    cue, cleared, crash, bump, pickup, boost, stunt, shield,
    startWarning, stopWarning,
    countdown, fanfare, fail,
    menuMove, pullOpen, pullTick, pullGo, menuSelect, menuBlocked,
    tone, noise
  };
})();
