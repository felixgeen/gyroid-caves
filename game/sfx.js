// Gyroid Caves sound effects — every sound is synthesised with WebAudio, no audio files.
// Recipes were matched to reference sounds by their measured length, pitch sweep and noisiness.
// Usage: SFX.ensure(audioContext); SFX.play('rail'); SFX.play('gib',[x,y,z]); SFX.tick(camPos,fwd,up);
const SFX=(()=>{
  let ac=null, out=null, rev=null, white=null, brown=null;
  let jet=null, jetOn=false, amb=null, dripT=2, lis=[0,0,0], DRIVE=null;

  function ensure(ctx){
    if(ac || !ctx) return ac;
    ac=ctx; out=ac.createGain(); out.gain.value=1.1;
    // master bus compressor/limiter: stops stacked hits clipping and glues the punch
    const comp=ac.createDynamicsCompressor(); comp.threshold.value=-12; comp.knee.value=6; comp.ratio.value=10; comp.attack.value=.002; comp.release.value=.18;
    out.connect(comp); comp.connect(ac.destination);
    const sr=ac.sampleRate, n=sr*2;
    white=ac.createBuffer(1,n,sr); brown=ac.createBuffer(1,n,sr);
    const w=white.getChannelData(0), b=brown.getChannelData(0); let last=0;
    for(let i=0;i<n;i++){ w[i]=Math.random()*2-1; last=(last+.02*w[i])/1.02; b[i]=last*3.5; }
    // short dark cave reverb shared by all sounds
    const len=(sr*2.2)|0, ir=ac.createBuffer(2,len,sr);
    for(let c=0;c<2;c++){ const d=ir.getChannelData(c); for(let i=0;i<len;i++){ const t=i/sr; d[i]=(Math.random()*2-1)*Math.exp(-t*2.6)*(t<.01?t/.01:1); } }
    const conv=ac.createConvolver(); conv.buffer=ir; const lp=ac.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=3000;
    rev=ac.createGain(); rev.connect(conv); conv.connect(lp); lp.connect(out);
    DRIVE=new Float32Array(1024); for(let i=0;i<1024;i++){ const x=i/511.5-1; DRIVE[i]=Math.tanh(x*3.5)/Math.tanh(3.5); }
    return ac;
  }

  // ---------- building blocks ----------
  // envelope: attack to peak, hold (fraction of dur at ~full level), then exponential fade to silence at t+dur
  function amp(t,peak,atk,dur,o,hold=0){ const g=ac.createGain(); g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(peak,t+atk);
    const h=Math.max(t+atk,t+dur*hold); if(hold>0) g.gain.linearRampToValueAtTime(peak*.8,h);
    g.gain.exponentialRampToValueAtTime(.0008,t+dur); g.connect(o); return g; }
  function osc(o,t,type,f0,f1,dur,peak,atk=.003,sweep=dur,hold=0){
    const s=ac.createOscillator(); s.type=type; s.frequency.setValueAtTime(f0,t);
    if(f1!==f0) s.frequency.exponentialRampToValueAtTime(f1,t+sweep);
    s.connect(amp(t,peak,atk,dur,o,hold)); s.start(t); s.stop(t+dur+.05); return s;
  }
  function noise(o,t,dur,peak,ftype,f0,f1=f0,q=1,atk=.002,buf=white,hold=0){
    const s=ac.createBufferSource(); s.buffer=buf; s.loop=true;
    const f=ac.createBiquadFilter(); f.type=ftype; f.Q.value=q; f.frequency.setValueAtTime(f0,t);
    if(f1!==f0) f.frequency.exponentialRampToValueAtTime(f1,t+dur);
    s.connect(f); f.connect(amp(t,peak,atk,dur,o,hold)); s.start(t,Math.random()*1.5); s.stop(t+dur+.05); return s;
  }
  function drive(o){ const w=ac.createWaveShaper(); w.curve=DRIVE; w.oversample='2x'; w.connect(o); return w; }   // saturation for punch
  function filt(o,type,freq,q=.7){ const f=ac.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=q; f.connect(o); return f; }
  // where a sound goes: your own sounds play flat, world sounds are placed in 3D. Both get a little cave reverb.
  function dest(pos,vol){
    const g=ac.createGain(); g.gain.value=vol; const send=ac.createGain(); send.connect(rev);
    if(pos){
      const p=ac.createPanner(); p.panningModel='HRTF'; p.distanceModel='inverse'; p.refDistance=8; p.rolloffFactor=1.1; p.maxDistance=300;
      if(p.positionX){ p.positionX.value=pos[0]; p.positionY.value=pos[1]; p.positionZ.value=pos[2]; } else p.setPosition(...pos);
      g.connect(p); p.connect(out); p.connect(send); send.gain.value=.45;
    } else { g.connect(out); g.connect(send); send.gain.value=.15; }
    return g;
  }

  // ---------- recipes ----------
  const R={
    // railgun: bright noisy zap that darkens as it fades (~0.85 s) + thin descending zap + low punch
    rail(o,t){
      noise(o,t,.035,.7,'highpass',1600,1600,.7,.001);                 // crack
      const d=drive(o);
      osc(d,t,'sine',190,36,.34,.62,.001,.2,.12);                        // heavy body thump (saturated)
      osc(d,t,'square',110,40,.14,.22,.001);                             // grit
      noise(o,t,.12,.3,'lowpass',2500,600,.7,.001,brown);                // blast
      const g=ac.createGain(); g.gain.setValueAtTime(.6,t); g.gain.linearRampToValueAtTime(.5,t+.4); g.gain.linearRampToValueAtTime(.22,t+.6); g.gain.exponentialRampToValueAtTime(.001,t+.95); g.connect(o);
      const s=ac.createBufferSource(); s.buffer=white; s.loop=true; const f=ac.createBiquadFilter(); f.type='bandpass'; f.Q.value=.7;
      f.frequency.setValueAtTime(3600,t); f.frequency.exponentialRampToValueAtTime(950,t+.8); s.connect(f); f.connect(g); s.start(t,Math.random()); s.stop(t+.95);
      osc(filt(o,'lowpass',4500),t,'sawtooth',1900,90,.5,.1);
    },
    brail(o,t){ R.rail(o,t); },
    // gatling: sharp click into a low 150->65 Hz thump (~0.2 s)
    gat(o,t){
      noise(o,t,.025,.55,'highpass',2500);
      osc(o,t,'sine',155,62,.3,.75,.002,.2,.35);
      osc(filt(o,'lowpass',1500),t,'sawtooth',320,110,.08,.08);
    },
    // jump: clean tone rising 170->370 Hz
    jump(o,t){ noise(o,t,.18,.3,'bandpass',420,1100,1.1,.012,white,.3); osc(o,t,'sine',105,62,.13,.45,.002); noise(o,t,.07,.25,'lowpass',320,180,.7,.002,brown); },
    // double jump: higher and airier
    djump(o,t){ noise(o,t,.22,.32,'bandpass',700,2300,1.2,.015,white,.35); osc(o,t,'sine',130,80,.12,.3,.002); },
    // shield breaks: slightly buzzy tone falling 520->280 Hz
    shield(o,t){
      const s=osc(filt(o,'lowpass',1800),t,'square',520,280,.32,.2,.005,.28,.7);
      const v=ac.createOscillator(), vg=ac.createGain(); v.frequency.value=28; vg.gain.value=18; v.connect(vg); vg.connect(s.frequency); v.start(t); v.stop(t+.35);
      noise(o,t,.3,.08,'bandpass',1100,700,1.5,.005,white,.6);
    },
    // gib death: long noisy splatter with crackle, then a ringing second hit at ~1.4 s
    gib(o,t){
      osc(o,t,'sine',95,38,.35,.6,.002);
      const g=ac.createGain(); g.gain.setValueAtTime(.7,t); g.gain.linearRampToValueAtTime(.62,t+.5); g.gain.linearRampToValueAtTime(.22,t+.8); g.gain.linearRampToValueAtTime(.12,t+1.2); g.gain.exponentialRampToValueAtTime(.001,t+1.5); g.connect(o);
      const crack=ac.createGain(); crack.gain.value=.6; const lfo=ac.createOscillator(); lfo.type='square'; lfo.frequency.value=23;
      const lg=ac.createGain(); lg.gain.value=.4; lfo.connect(lg); lg.connect(crack.gain); lfo.start(t); lfo.stop(t+1.55); crack.connect(g);
      const s=ac.createBufferSource(); s.buffer=white; s.loop=true; const f=ac.createBiquadFilter(); f.type='lowpass'; f.Q.value=.6;
      f.frequency.setValueAtTime(7000,t); f.frequency.exponentialRampToValueAtTime(2600,t+1.3); s.connect(f); f.connect(crack); s.start(t,Math.random()); s.stop(t+1.55);
      const t2=t+1.38;
      noise(o,t2,.08,.35,'bandpass',1800,1200,1,.002); noise(o,t2,.55,.12,'lowpass',3500,1500,.7,.01,white,.4); osc(o,t2,'sine',80,45,.15,.25,.002);
    },
    die(o,t){ R.gib(o,t); },
    // shield pickup: rising shimmer sweep with sparkly chirps (~0.75 s)
    shieldPick(o,t){
      osc(o,t,'sine',60,45,.12,.12,.003);
      noise(o,t,.32,.3,'bandpass',300,3500,1.2,.1,white,.7);
      noise(o,t+.25,.55,.3,'bandpass',2600,2400,2.5,.02,white,.6);
      for(let i=0;i<9;i++){ const f=1300+Math.random()*2100; osc(o,t+.12+i*.07,'sine',f,f*1.15,.1,.14,.005); }
    },
    // jetpack pickup: short blip, 1440 then 690 Hz, with a puff of noise (~0.15 s)
    jetPick(o,t){
      const lp=filt(o,'lowpass',3000);
      osc(lp,t,'square',1443,1443,.05,.12,.002); osc(lp,t+.04,'square',690,690,.13,.16,.003,.13,.7);
      noise(o,t+.03,.13,.14,'bandpass',700,700,2,.003,white,.6);
    },
    // gatling pickup: double mechanical "chk-chk" (~0.5 s)
    gatPick(o,t){
      for(const dt of [.08,.33]){
        noise(o,t+dt,.07,.5,'bandpass',2500,2500,1.4); noise(o,t+dt,.02,.25,'highpass',6000);
        osc(o,t+dt,'sine',110,50,.1,.45,.002);
      }
      osc(filt(o,'bandpass',1500,2),t,'sawtooth',840,2130,.12,.05,.01);
      noise(o,t,.5,.07,'bandpass',3800,3200,.8,.01,white,.8);   // mechanical rattle between the two clicks
    },
    // chat message received: tiny high tick
    chat(o,t){ osc(o,t,'sine',6300,6000,.12,.12,.002,.12,.6); osc(o,t,'triangle',6000,4500,.12,.05,.002); },
    // you fragged someone: bright two-tone confirm
    frag(o,t){ noise(o,t,.05,.55,'bandpass',2400,1800,2.5,.001); osc(filt(o,'bandpass',3100,8),t,'sawtooth',620,600,.14,.25,.001); osc(drive(o),t,'sine',95,42,.28,.8,.001,.2,.15); },
    // match won / lost
    win(o,t){ [523,659,784,1047,1319].forEach((f,i)=>osc(o,t+i*.09,'triangle',f,f,.5-i*.04,.18)); noise(o,t+.3,.6,.07,'bandpass',4000,6000,2,.1); },
    lose(o,t){ [392,311,262,196].forEach((f,i)=>osc(o,t+i*.16,'triangle',f,f*.99,.45,.18)); osc(o,t+.5,'sine',98,60,.8,.2,.02); },
    // next-cave countdown
    beep(o,t){ osc(o,t,'sine',880,880,.13,.22,.003); },
    go(o,t){ osc(o,t,'sine',1320,1320,.35,.25,.003); osc(o,t,'triangle',660,660,.35,.12,.003); },
    // landing thud (volume set by fall speed)
    land(o,t){ noise(o,t,.16,.5,'lowpass',420,180,.8,.002,brown); osc(o,t,'sine',90,40,.16,.4,.002); },
    // gatling ran dry: spin-down + clunk
    gatEmpty(o,t){ osc(filt(o,'lowpass',1200),t,'sawtooth',420,60,.5,.16,.005,.45); noise(o,t+.42,.05,.35,'bandpass',800,800,2); osc(o,t+.42,'sine',120,60,.08,.3); },
    // you respawn: rising shimmer
    respawn(o,t){ osc(o,t,'triangle',400,1600,.45,.12,.03,.4); osc(o,t+.05,'sine',800,3200,.4,.06,.03,.35); noise(o,t,.45,.08,'bandpass',800,5000,2,.15); },
    // a pickup reappears somewhere: soft bell
    pickSpawn(o,t){ osc(o,t,'sine',1046,1046,.7,.12,.003); osc(o,t,'sine',1568,1568,.5,.07,.003); osc(o,t+.08,'sine',2093,2093,.4,.04,.003); },
    // rail hits rock: crackle + hiss
    impact(o,t){ noise(o,t,.12,.45,'bandpass',3200,1800,1.2); noise(o,t+.02,.35,.12,'highpass',5000,5000,.7,.01); osc(o,t,'sine',200,80,.08,.2); },
    // lobby
    join(o,t){ osc(o,t,'sine',660,660,.1,.15); osc(o,t+.09,'sine',990,990,.16,.15); },
    leave(o,t){ osc(o,t,'sine',990,990,.1,.15); osc(o,t+.09,'sine',660,660,.16,.15); },
    // jetpack: ignition whoomp and the burn-out sputter
    jetIgnite(o,t){ noise(o,t,.35,.55,'lowpass',180,900,1.2,.03,brown); noise(o,t+.05,.3,.15,'bandpass',1200,500,1); },
    sputter(o,t){ for(let i=0;i<5;i++) noise(o,t+i*.09+Math.random()*.04,.06,.35-i*.05,'lowpass',700,300,1,.003,brown); },
    // ambience: water drip
    drip(o,t){ osc(o,t,'sine',1200+Math.random()*500,2600+Math.random()*600,.07,.06,.002,.05); },
  };

  function play(kind,pos,vol=1){
    if(!ac || !R[kind]) return;
    if(ac.state!=='running' && !(window.OfflineAudioContext && ac instanceof OfflineAudioContext)) return;   // don't pile up sounds while suspended
    R[kind](dest(pos,vol),ac.currentTime+.005);
  }

  // jetpack thrust loop: rocket rumble (filtered brown noise) with a flickering wobble and hiss on top
  function setJet(on){
    if(!ac) return;
    if(!jet){
      const g=ac.createGain(); g.gain.value=0; g.connect(out); const send=ac.createGain(); send.gain.value=.2; g.connect(send); send.connect(rev);
      const s=ac.createBufferSource(); s.buffer=brown; s.loop=true;
      const lp=ac.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=320; lp.Q.value=.9;
      const rum=ac.createGain(); rum.gain.value=1.1; s.connect(lp); lp.connect(rum); rum.connect(g);
      const h=ac.createBufferSource(); h.buffer=white; h.loop=true;
      const bp=ac.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=1800; bp.Q.value=.5;
      const hg=ac.createGain(); hg.gain.value=.08; h.connect(bp); bp.connect(hg); hg.connect(g);
      const lfo=ac.createOscillator(); lfo.frequency.value=13; const lg=ac.createGain(); lg.gain.value=.35; lfo.connect(lg); lg.connect(rum.gain);
      const lfo2=ac.createOscillator(); lfo2.frequency.value=.7; const lg2=ac.createGain(); lg2.gain.value=90; lfo2.connect(lg2); lg2.connect(lp.frequency);
      s.start(); h.start(); lfo.start(); lfo2.start();
      jet={g};
    }
    if(on===jetOn) return;
    jetOn=on; const t=ac.currentTime;
    jet.g.gain.cancelScheduledValues(t); jet.g.gain.setTargetAtTime(on?.55:0, t, on?.06:.12);
    if(on) play('jetIgnite');
  }

  // quiet cave bed: deep rumble + the odd water drip somewhere nearby
  function ambience(on){
    if(!ac) return;
    if(on && !amb){
      const s=ac.createBufferSource(); s.buffer=brown; s.loop=true; const lp=ac.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=90;
      const g=ac.createGain(); g.gain.value=.07; s.connect(lp); lp.connect(g); g.connect(out); s.start(); amb={s,g};
    } else if(!on && amb){ amb.s.stop(); amb=null; }
  }

  // every frame: move the listener with the camera and schedule drips
  function tick(pos,f,u,dt){
    if(!ac) return; lis=pos;
    const L=ac.listener, t=ac.currentTime;
    if(L.positionX){ L.positionX.setValueAtTime(pos[0],t); L.positionY.setValueAtTime(pos[1],t); L.positionZ.setValueAtTime(pos[2],t);
      L.forwardX.setValueAtTime(f[0],t); L.forwardY.setValueAtTime(f[1],t); L.forwardZ.setValueAtTime(f[2],t);
      L.upX.setValueAtTime(u[0],t); L.upY.setValueAtTime(u[1],t); L.upZ.setValueAtTime(u[2],t); }
    else { L.setPosition(...pos); L.setOrientation(...f,...u); }
    if(amb){ dripT-=dt; if(dripT<=0){ dripT=2+Math.random()*5; const a=Math.random()*6.28, r=6+Math.random()*25;
      play('drip',[pos[0]+Math.cos(a)*r, pos[1]+4+Math.random()*10, pos[2]+Math.sin(a)*r],.8); } }
  }

  return {ensure, play, setJet, ambience, tick, kinds:Object.keys(R)};
})();
