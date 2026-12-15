/**
 * Benny's Race Tracks — shared helpers.
 *
 * Everything the game exposes hangs off a single window.RT namespace so the
 * plain <script> tags in index.html stay order-independent apart from this
 * file, which must load first.
 */
window.RT = window.RT || {};

RT.util = (function () {
  'use strict';

  /* ── Deterministic randomness ────────────────────────────────────────────
   * Competitive levels have to be byte-for-byte identical every time they are
   * played, so every layout decision runs through a seeded generator rather
   * than Math.random().
   */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), 1 | t);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rng(seed) {
    const next = mulberry32(seed);
    return {
      next: next,
      range: (a, b) => a + next() * (b - a),
      int: (a, b) => Math.floor(a + next() * (b - a + 1)),
      pick: (arr) => arr[Math.floor(next() * arr.length) % arr.length],
      chance: (p) => next() < p,
      sign: () => (next() < 0.5 ? -1 : 1)
    };
  }

  /** Stable 32-bit hash so a level seed can be derived from readable strings. */
  function hash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  /* ── Maths ───────────────────────────────────────────────────────────── */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => t * t * (3 - 2 * t);

  /** Frame-rate independent approach of `a` toward `b`. */
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

  /* ── Persistence ─────────────────────────────────────────────────────── */
  const PREFIX = 'rt-fishmystery-v2-';

  // Seed the graphics manager before it first opens this edition's settings.
  // The old game and any newer choice both keep their own stored records.
  try {
    const oldKey = 'narbe-graphics-game-fishmystery';
    const newKey = oldKey + '-v2';
    if (localStorage.getItem(newKey) === null) {
      const old = JSON.parse(localStorage.getItem(oldKey) || 'null');
      if (old?.migrated === true && ['hub', 'low', 'standard', 'high'].includes(old.choice)) {
        localStorage.setItem(newKey, JSON.stringify({
          version: 1, migrated: true, choice: old.choice, legacy: null
        }));
      }
    }
  } catch (_) { /* With storage disabled, inherit the Hub setting. */ }

  function load(key, fallback) {
    try {
      // Existing saves use the same 40 missions and versioned schema.
      // Imported progress is written only to this edition's own slot.
      let raw = localStorage.getItem(PREFIX + key);
      if (raw === null && key === 'fishmaster') raw = localStorage.getItem('rt-fishmaster');
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {
      /* storage disabled — progress just won't persist */
    }
  }

  /* ── DOM ─────────────────────────────────────────────────────────────── */
  const $ = (id) => document.getElementById(id);

  /**
   * Pointer activation that survives the touch → synthetic-click double fire.
   * Mirrors the helper used by the other hub games.
   */
  /* THE CLICK THAT ARRIVES AFTER THE TAP HAS BEEN DEALT WITH.
     A browser follows a touch with mouse events it makes up from it, and the
     last of them is a click - as much as a third of a second later.
     preventDefault() on touchend is meant to stop them, and does, as long as
     the element that was touched is still there for it to apply to.

     Choosing a row of a menu DESTROYS that element: the card re-renders and
     every row is built again. The delayed click then lands on whatever now
     sits under the finger - a row of the menu that just opened - and that
     row is a different element with its own, untouched, guard. So it fired,
     and the choice made a second choice by itself. Reported exactly: "when I
     click on one of the menus in Walt's shop it will also click on the menu
     right after that menu."

     The guard therefore cannot live on the element, because the element does
     not survive long enough to hold it. It is a moment in TIME instead: a
     click arriving within GHOST_MS of a finger touching anything at all came
     from that finger, not from somebody choosing again.

     Longer than the 300ms a browser waits, comfortably short of the gap
     between two things a person meant to press. */
  const GHOST_MS = 900;
  let lastTouchAt = 0;
  function noteTouch() { lastTouchAt = Date.now(); }
  try {
    document.addEventListener('touchstart', noteTouch, true);
    document.addEventListener('touchend', noteTouch, true);
  } catch (e) { /* no DOM to watch: a check running under node */ }

  function addTap(el, fn) {
    if (!el) return;
    el.addEventListener('touchend', (e) => {
      e.preventDefault();
      noteTouch();
      fn(e);
    }, { passive: false });
    el.addEventListener('click', (e) => {
      /* A mouse, or the ghost of a tap already answered? Only the first of
         those is somebody making a choice. */
      if (Date.now() - lastTouchAt < GHOST_MS) return;
      fn(e);
    });
  }

  /* ── Shared managers (may be absent if a shared script failed to load) ── */
  const vm = () => window.NarbeVoiceManager || null;
  const sm = () => window.NarbeScanManager || null;

  /** Speak through the hub's voice manager, honouring its TTS toggle. */
  /* ── The voice ──────────────────────────────────────────────────────────
     Every line the game says has a CUE ID, and if somebody has recorded that
     cue the recording is what plays. Anything not recorded is spoken by the
     system voice, so the game is always fully voiced from the first day and
     gets better as the recordings come in. tools/record.html is where they
     are made; it writes the clips into audio/vo/ and lists them in
     audio/vo/index.json, which is the manifest loaded here. */
  let voIndex = null, voAudio = null, player = null;
  // Start while the game loads. A quick first visit to the shop should get
  // the same recording as subsequent visits. Menus never wait for this.
  const voReady = new Promise(resolve => {
    function complete(lines) { voIndex = lines || {}; resolve(); }
    try {
      const req = new XMLHttpRequest();
      req.open('GET', 'audio/vo/index.json', true);
      req.timeout = 3000;
      req.onloadend = () => {
        try {
          if (req.status >= 200 && req.status < 300) {
            const doc = JSON.parse(req.responseText);
            return complete(doc.lines || doc);
          }
        } catch { /* Use the system voice for an unreadable index. */ }
        complete();
      };
      req.send();
    } catch { complete(); }
  });

  function voHas(cue) {
    return !!(cue && voIndex && Object.hasOwn(voIndex,cue) && voIndex[cue]);
  }

  /**
   * Several recorded lines, one after another, then the words nobody read.
   *
   * A hand-in reaction can be three lines - Walt turning the propeller over,
   * reading the journal out - and every utterance cancels the one before it,
   * so they have to WAIT rather than fire together. Any cue with no recording
   * is spoken by the system voice in its turn, so a half-recorded scene still
   * plays in the right order.
   */
  // A sequence has exactly one owner. Obsolete callbacks cannot play another
  // line or commit a story transition after a skip, replay or focus change.
  let serial=0, active=null, meter=null;
  function stopVoice(){
    if(RT.v2) Object.assign(RT.v2.voice,{speaking:false,level:0,cue:null,progress:null});
  }
  function silence(){
    serial++;
    const old=active;active=null;
    old?.cancel?.();
    if(voAudio){voAudio.pause();voAudio=null;}
    meter?.disconnect();meter=null;
    stopVoice();
  }
  function voiceFrame(){
    const v=RT.v2.voice;
    if(!v.speaking)return;
    const clip=voAudio;
    if(!clip || clip.paused || clip.ended || clip.seeking || clip.readyState<2){
      stopVoice();return;
    }
    v.progress=clip.duration?clip.currentTime/clip.duration:null;
    // Only sound measured on the dialogue bus can move Walt's face.
    if(!meter || clip.muted || !clip.volume || meter.analyser.context.state!=='running'){
      v.level=0;return;
    }
    meter.analyser.getByteTimeDomainData(meter.samples);
    let energy=0;
    for(const n of meter.samples)energy+=((n-128)/128)**2;
    const target=Math.min(1,Math.sqrt(energy/meter.samples.length)*5.8);
    if(target<.025)v.level=0;
    else v.level+=(target-v.level)*(target>v.level?.72:.38);
  }
  function lineTicket(it,choice){
    const v=vm();
    if(!v)return null;
    if(!it.cue && !it.narrator)return v.speak(sayable(it.text||''),{longForm:!choice});
    const settings=v.getSettings();
    const dialog=!!it.cue || it.narrator;
    const volume=settings.volume * (dialog ? RT.v2.settings.dialogue : 1);
    if(volume===0)return choice?v.speak(sayable(it.text||'')):null;
    const tts=()=>v.speak(sayable(it.text||''),{volume,longForm:!choice});
    if(!it.cue || !voHas(it.cue) || (!settings.ttsEnabled && choice))return tts();
    v.cancel();
    // One playback element per game and one Web Audio source across all lines.
    const clip=voAudio=(player ||= new Audio());
    clip.src='audio/vo/'+voIndex[it.cue];
    clip.volume=volume;
    const hooks=new AbortController(),opts={signal:hooks.signal};
    function unload(){
      if(hooks.signal.aborted)return;
      hooks.abort();
      if(voAudio===clip){
        stopVoice();
        voAudio=null;
        meter?.disconnect();meter=null;
      }
      clip.pause();
      clip.removeAttribute('src');
      clip.load();
    }
    let start,end,done=false,playing=false,fallback=null;
    const started=new Promise(resolve=>start=resolve),finished=new Promise(resolve=>end=resolve);
    function finish(reason){
      if(done)return;
      done=true;
      clearTimeout(timer);
      start(playing);
      unload();
      end({reason,started:playing});
    }
    const fail=()=>{
      if(done||fallback)return;
      clearTimeout(timer);
      unload();
      fallback=tts();
      fallback.started.then(ok=>{playing=ok;start(ok)});
      fallback.finished.then(result=>finish(result.reason));
    };
    const timer=setTimeout(fail,8000);
    clip.addEventListener('playing',()=>{
      if(done||fallback){clip.pause();return;}
      clearTimeout(timer);playing=true;start(true);
      // A ticket can also start via TTS. Only an actual playing event
      // from this line's recording owns the character animation.
      if(!choice && !it.narrator && voAudio===clip){
        Object.assign(RT.v2.voice,{speaking:true,cue:it.cue,level:0,progress:null});
      }
    },opts);
    for(const event of ['waiting','pause','seeking']){
      clip.addEventListener(event,()=>{if(voAudio===clip)stopVoice()},opts);
    }
    clip.addEventListener('ended',()=>finish('end'),opts);
    clip.addEventListener('error',fail,opts);
    clip.addEventListener('stalled',()=>{if(!playing)fail()},opts);
    try{
      meter=RT.audio?.measure?.(clip)||null;
      clip.play().catch(()=>{if(!hooks.signal.aborted)fail()});
    }catch{fail()}
    return {started,finished,timeoutMs:Math.max(15000,(it.text||"").length*180),cancel(){if(done)return;finish('cancelled');fallback?.cancel();clip.pause()}};
  }
  async function speakSeq(items,tail,then,onLine,ifSilent){
    dropEvents();silence();
    const owner=serial;
    const list=(items||[]).filter(it=>it&&(it.cue||it.text));
    if(tail)list.push({text:tail});
    for(let i=0;i<list.length;i++){
      if(owner!==serial)return;
      const it=list[i];
      if(it.cue && voIndex===null){
        await voReady;
        if(owner!==serial)return;
      }
      onLine?.(i,it);
      active=lineTicket(it,false);
      if(!active)continue;
      const ticket=active;
      // Defer automatic labels until this line ends. A deliberate scan still interrupts.
      window.NarbeChoiceScanAdapter?.holdForSpeech?.(ticket,it.text);
      const result=await ticket.finished;
      if(owner!==serial)return;
      active=null;
      stopVoice();
      if(ifSilent && !result.started){ifSilent();return;}
      if(result.reason==='cancelled'){ifSilent?.();return;}
    }
    if(owner===serial)then?.();
  }
  function speak(text,cue,tail){
    return speakSeq([{text,cue}],tail);
  }
  /* WORDS THE SYSTEM VOICE GETS WRONG, respelled for it alone.
     "Bass" the fish and "bass" the instrument are spelled the same and a
     speech engine has no way to tell which it is looking at - it picks the
     instrument, so the game announces a fish called "base". Respelled here,
     at the door to the voice, so the name stays spelled properly everywhere
     it is READ: cards, the log, the map, the tackle box.
     Sound-alikes only. If one still comes out wrong, change the spelling on
     the right and nothing else moves. */
  const SAY_AS = [
    /* Third spelling, and this one is right. "bahss" came out as "boss" - a
       broad A is not the vowel wanted - and "basss" was not much better. A z
       on the end is what makes the engine say the fish: bass as in vase.
       Settled by the person listening to it, which is the only test that
       counts for a pronunciation. */
    [/\bbass(es)?\b/gi, 'basz$1'],
  ];
  function sayable(text) {
    let s = String(text);
    for (let i = 0; i < SAY_AS.length; i++) s = s.replace(SAY_AS[i][0], SAY_AS[i][1]);
    return s;
  }
  /* ── A BEAT BETWEEN ONE LINE AND THE NEXT ────────────────────────────
     The interface interrupts; the world waits. See speakEvent().
     GAP is the silence left between two world lines; HOLD is how long one
     may wait for the voice to go quiet before it stops being polite. */
  const SAY_GAP = 260, SAY_HOLD = 6000, SAY_DEPTH = 2;
  let sayQ = [], sayTimer = null, sayFrom = 0;

  /** Is anything being said right now - a clip, or the system voice? */
  function speaking() {
    if (active || (voAudio && !voAudio.paused && !voAudio.ended)) return true;
    try {
      const ss = window.speechSynthesis;
      return !!(ss && (ss.speaking || ss.pending));
    } catch (e) { return false; }
  }

  function sayPump() {
    sayTimer = null;
    if (!sayQ.length) return;
    /* Still talking, and not yet out of patience: come back in a moment. */
    if (speaking() && Date.now() - sayFrom < SAY_HOLD) {
      sayTimer = setTimeout(sayPump, 120);
      return;
    }
    const next = sayQ.shift();
    sysSpeak(next);
    sayFrom = Date.now();
    if (sayQ.length) sayTimer = setTimeout(sayPump, SAY_GAP + 400);
  }

  /**
   * Something the WORLD said - a shoal called, a cast landing, a fish on.
   *
   * Queued rather than barged in, so two events a second apart are two
   * sentences rather than half of one. Kept shallow on purpose: a third line
   * arriving pushes the oldest out, because a voice running ten seconds
   * behind the boat is worse than a line nobody hears.
   */
  function speakEvent(text) {
    if (!text) return;
    if (!speaking() && !sayQ.length) { sysSpeak(text); sayFrom = Date.now(); return; }
    sayQ.push(text);
    while (sayQ.length > SAY_DEPTH) sayQ.shift();
    if (!sayTimer) sayTimer = setTimeout(sayPump, SAY_GAP);
  }

  /**
   * Something that cannot wait: the fish is running, let go NOW.
   *
   * speakEvent() is politeness, and politeness has a price. It waits for
   * the voice to go quiet, and the line it is usually waiting behind -
   * "press and hold to reel it in" - takes two or three seconds to say,
   * with a beat after it. A run gives less than a second of warning. So a
   * player who is going on the words alone was told the fish was running
   * long after it had gone, which is no warning at all.
   *
   * This one barges in: the backlog is thrown away, a clip that is playing
   * is stopped, and the words go straight out. Use it only for the handful
   * of lines that are about something happening to you RIGHT NOW - being
   * a second late is the whole fault it exists to fix.
   */
  function speakUrgent(text) {
    if (!text) return;
    dropEvents();
    silence();
    sysSpeak(text);
    sayFrom = Date.now();
  }

  /** Pressing something means you have moved on: the world's queue is stale. */
  function dropEvents() {
    sayQ = [];
    if (sayTimer) { clearTimeout(sayTimer); sayTimer = null; }
  }


  // Only choice labels use this ticket; story sequences retain their native timing.
  function speakChoice(text,cue){
    dropEvents();silence();
    const ticket=active=lineTicket({text,cue},true);
    ticket?.finished.then(()=>{if(active===ticket)active=null});
    return ticket;
  }

  function sysSpeak(text) {
    const v = vm();
    if (v && text) v.speak(sayable(text));
  }

  return {
    rng, hash, mulberry32, sayable,
    clamp, lerp, damp, smoothstep,
    load, save,
    $, addTap,
    vm, sm, silence, voiceFrame, speaking, speak, speakChoice, speakSeq, speakEvent, speakUrgent, dropEvents, voHas
  };
})();
