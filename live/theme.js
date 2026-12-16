/* Nordl / Polar Light. Original 16-bar bed at 80 bpm. No samples or network audio.
   Fold the final eight seconds of decays back over the opening notes. */
(() => {
  "use strict";
  const button = document.getElementById("theme");
  if (!window.AudioContext || !window.OfflineAudioContext) { button.hidden = true; return; }
  async function render() {
    const rate = 32000, frames = rate * 48;
    const ctx = new OfflineAudioContext(2, frames + 8 * rate, rate);
    function tone(t, note, amp, attack, life, pan, type = "sine", cents = 0) {
      const osc = ctx.createOscillator(), env = ctx.createGain(), stereo = ctx.createStereoPanner();
      osc.type = type;
      osc.frequency.value = 440 * 2 ** ((note - 69 + cents/100)/12);
      stereo.pan.value = pan;
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(amp,t+attack);
      env.gain.exponentialRampToValueAtTime(.00001,t+life-.01);
      env.gain.linearRampToValueAtTime(0,t+life);
      osc.connect(env).connect(stereo).connect(ctx.destination);
      osc.start(t); osc.stop(t+life);
    }
    const chords = [
      [38,57,60,65,76],[34,53,60,62,69],[41,57,60,67,72],[36,55,59,64,74],
      [38,53,60,69,76],[43,58,62,65,69],[34,57,62,65,72],[36,55,62,64,67]
    ];
    const figures = [[0,3,4,2],[3,2,1,3],[1,4,3,0],[0,2,4,3]];
    for (let bar=0; bar<16; bar++) {
      const t = bar*3, c = chords[bar%8];
      tone(t,c[0],.105,.13,5.2,0);
      tone(t+1.5,c[0]+12,.04,.09,2.6,0);
      c.slice(1).forEach((n,i)=>{
        const pan = [-.6,.35,-.25,.58][i];
        tone(t+i*.055,n,.045,.72,7.8,pan);
        tone(t+i*.055,n,.014,.92,7.5,-pan,"triangle",-5);
      });
      [0,.5625,1.875,2.625].forEach((offset,j)=>{
        const i = figures[(bar+(bar%16>=8?1:0))%4][j];
        if (i===0 || (bar%16===15 && j>0)) return;
        const n = c[i] + (i<3 ? 12 : 0);
        tone(t+offset,n,.048,.018,2.8,.24,"triangle");
        tone(t+offset+.5625,n,.021,.025,3.2,-.52);
        tone(t+offset+1.125,n,.009,.04,3.6,.62);
      });
      for (let beat=0; beat<4; beat++) {
        tone(t+beat*.75,34,.063,.008,.43,0);
        tone(t+beat*.75+.375,88,.009,.012,.29,-.3);
      }
    }
    const mix = await ctx.startRendering(), loop = ctx.createBuffer(2,frames,rate);
    for (let i=0; i<2; i++) {
      const channel = mix.getChannelData(i), out = loop.getChannelData(i);
      out.set(channel.subarray(0,frames));
      for (let j=frames; j<channel.length; j++) out[j-frames] += channel[j];
    }
    return loop;
  }
  let context, gain, buffer, level=.55;
  window.addEventListener("nordl-duck",e=>{
    level=e.detail?.speaking ? .12 : .55;
    if(context&&gain&&!button.disabled)gain.gain.setTargetAtTime(level,context.currentTime,level<.55 ? .06 : .38);
  });
  button.onclick = async () => {
    button.disabled = true;
    button.setAttribute("aria-busy","true");
    button.textContent = "…";
    try {
      if (context) {
        gain.gain.setTargetAtTime(0,context.currentTime,.055);
        await new Promise(done => setTimeout(done,320));
        await context.close(); context = null;
      } else {
        context = new AudioContext();
        await context.resume();
        if (!buffer) buffer = await render();
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        gain = context.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(context.destination);
        source.start();
        gain.gain.setTargetAtTime(level,context.currentTime,.35);
      }
    } catch {
      if (context) await context.close().catch(()=>{});
      context = null;
      button.title = "Audio unavailable in this browser";
      button.setAttribute("aria-label", button.title);
      return;
    } finally {
      button.textContent = "♫";
      button.removeAttribute("aria-busy");
      button.setAttribute("aria-pressed",String(!!context));
      button.disabled = button.title === "Audio unavailable in this browser";
    }
  };
})();

// Rehearsal only. No fallback to a network speech service.
(() => {
  const b=document.getElementById("narrate"),s=window.speechSynthesis;
  let enabled=false,utterance,last="",requestedAt=0;
  const voice=()=>s?.getVoices().find(v=>v.localService===true&&/^en(-|_|$)/i.test(v.lang));
  const duck=speaking=>window.dispatchEvent(new CustomEvent("nordl-duck",{detail:{speaking}}));
  function stop(){
    if(!utterance)return;
    utterance=null;s.cancel();duck(false);
  }
  function update(){
    b.disabled=!voice()||!window.SpeechSynthesisUtterance;
    if(b.disabled){enabled=false;stop();}
    b.textContent=b.disabled?"No local voice":enabled?"AI voice on":"AI voice";
    b.title=b.disabled?"Install a local English voice to rehearse narration":"AI-generated English narration on this device";
    b.setAttribute("aria-pressed",String(enabled));
  }
  function cue(line,paused){
    if(b.hidden){
      b.hidden=false;update();
      s?.addEventListener("voiceschanged",update);
      document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
      window.addEventListener("pagehide",stop);
      b.onclick=()=>{
        enabled=!enabled;last="";update();stop();
        if(enabled)cue(document.getElementById("tvBand").dataset.script,false);
      };
    }
    if(!enabled||paused||document.hidden||!line){stop();last="";return;}
    if(line===last)return;
    stop();last=line;
    const v=voice();
    if(!v){update();return;}
    const words=line.replace(/\s+\/\s+/g,". ").replace(/\bISS\b/g,"International Space Station")
      .replace(/\bAP reports/g,"Associated Press reports").replace(/\bUS\b/g,"U.S.").replace(/\bkm\b/g,"kilometres")
      .replace(/\bMW\b/g,"megawatts").replace(/\bTWh\b/g,"terawatt hours");
    const u=new SpeechSynthesisUtterance(words);
    u.voice=v;u.lang=v.lang;u.rate=words.length>104?1.12:1;utterance=u;
    u.onstart=()=>{if(utterance===u)duck(true);};
    u.onend=()=>{if(utterance===u){utterance=null;duck(false);}};
    u.onerror=()=>{
      if(utterance!==u)return;
      utterance=null;duck(false);
      enabled=false;update();
      b.textContent="Retry voice";
      b.title="Local narration stopped. Select to retry.";
    };
    requestedAt=performance.now();s.speak(u);
  }
  window.NordlVoice={cue,stop,get active(){
    return !!utterance&&performance.now()-requestedAt<12500;
  }};
})();
