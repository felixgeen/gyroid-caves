// Gyroid Caves sound effects — every sound is synthesised with WebAudio, no audio files.
// Recipes were matched to reference sounds by their measured length, pitch sweep and noisiness.
// Usage: SFX.ensure(audioContext); SFX.play('rail'); SFX.play('gib',[x,y,z]); SFX.tick(camPos,fwd,up);
const SFX=(()=>{
  let ac=null, out=null, rev=null, white=null, brown=null, wpn=null;
  let jet=null, jetOn=false, amb=null, dripT=2, lis=[0,0,0], DRIVE=null;

  function ensure(ctx){
    if(ac || !ctx) return ac;
    ac=ctx; out=ac.createGain(); out.gain.value=1.1;
    // master bus compressor/limiter: stops stacked hits clipping and glues the punch
    const comp=ac.createDynamicsCompressor(); comp.threshold.value=-12; comp.knee.value=6; comp.ratio.value=10; comp.attack.value=.002; comp.release.value=.18;
    out.connect(comp); comp.connect(ac.destination);
    wpn=ac.createGain(); wpn.connect(out);   // your own weapon sounds: ducked for a moment when you score a kill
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
  // struck metal: inharmonic partials (plate-like ratios) that each ring and die at their own rate
  function metal(o,t,f,dur,peak){
    [[1,1],[1.47,.7],[2.09,.55],[2.56,.45],[3.39,.35],[4.17,.25],[5.43,.18]].forEach(([r,a],i)=>{
      const fr=f*r*(1+(Math.random()-.5)*.01); osc(o,t,'sine',fr,fr,dur/(1+i*.35),peak*a,.001); });
  }
  // a run of tiny sharp clicks with random spacing (cracks, rattles)
  function clicks(o,t,n,span,peak,f0,f1,q=4){
    for(let i=0;i<n;i++){ const tt=t+span*Math.pow(i/n,1.3)+Math.random()*span/n*.6, fr=f0+(f1-f0)*Math.random();
      noise(o,tt,.012+Math.random()*.02,peak*(1-.6*i/n)*(.6+.4*Math.random()),'bandpass',fr,fr,q,.0005); }
  }
  function filt(o,type,freq,q=.7){ const f=ac.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=q; f.connect(o); return f; }
  // where a sound goes: your own sounds play flat, world sounds are placed in 3D. Both get a little cave reverb.
  function dest(pos,vol,bus=out){
    const g=ac.createGain(); g.gain.value=vol; const send=ac.createGain(); send.connect(rev);
    if(pos){
      const p=ac.createPanner(); p.panningModel='HRTF'; p.distanceModel='inverse'; p.refDistance=8; p.rolloffFactor=1.1; p.maxDistance=300;
      if(p.positionX){ p.positionX.value=pos[0]; p.positionY.value=pos[1]; p.positionZ.value=pos[2]; } else p.setPosition(...pos);
      g.connect(p); p.connect(out); p.connect(send); send.gain.value=.45;
    } else { g.connect(bus); g.connect(send); send.gain.value=.15; }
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
    // gatling: tonal energy zap — pitched layers only, no noise bursts (a noise crack + thump fired 10x a
    // second turns into a snare roll). Slight random pitch per shot so a burst doesn't sound machine-identical.
    gat(o,t){
      const v=1+(Math.random()-.5)*.08;
      osc(filt(o,'lowpass',5500),t,'sawtooth',2600*v,280*v,.11,.18,.001,.08);   // zap sweep
      osc(filt(o,'bandpass',1800,3),t,'square',1300*v,520*v,.07,.07,.001);       // buzz
      osc(drive(o),t,'sine',170*v,75*v,.09,.46,.001,.06);                         // short tonal body
      osc(o,t,'triangle',3400*v,3200*v,.05,.04,.001);                             // ping on top
    },
    // jump: clean tone rising 170->370 Hz
    jump(o,t){ noise(o,t,.18,.3,'bandpass',420,1100,1.1,.012,white,.3); osc(o,t,'sine',105,62,.13,.45,.002); noise(o,t,.07,.25,'lowpass',320,180,.7,.002,brown); },
    // double jump: higher and airier
    djump(o,t){ noise(o,t,.22,.32,'bandpass',700,2300,1.2,.015,white,.35); osc(o,t,'sine',130,80,.12,.3,.002); },
    // shield breaks: slightly buzzy tone falling 520->280 Hz
    // shield breaks: sharp crack, splintering crackle, a struck-metal ring falling away
    shield(o,t){
      noise(o,t,.03,.7,'highpass',2500,2500,.7,.0005);                 // the crack
      osc(drive(o),t,'sine',160,60,.12,.35,.001);                       // impact
      clicks(o,t+.01,22,.35,.35,2500,7000,5);                           // splintering
      metal(filt(o,'highpass',500),t,620,.7,.07);                       // metallic ring
      metal(filt(o,'highpass',900),t+.04,1340,.45,.035);
      noise(o,t,.4,.1,'bandpass',4500,2500,1.5,.002,white,.2);          // glassy shimmer of the pieces
    },
    // gib death: a big wet splat — meaty thump, resonant squelches sweeping down, a gurgle, then droplets pattering
    gib(o,t){
      osc(drive(o),t,'sine',115,34,.45,.85,.001,.28,.1);                      // the body hit
      noise(o,t,.03,.5,'bandpass',2200,1400,.9,.0005);                         // burst
      const sq=(dt,f0,f1,dur,pk,q,wob)=>{                                      // squelch: resonant noise band diving down, wobbling
        const s=ac.createBufferSource(); s.buffer=white; s.loop=true; const f=ac.createBiquadFilter(); f.type='bandpass'; f.Q.value=q;
        f.frequency.setValueAtTime(f0,t+dt); f.frequency.exponentialRampToValueAtTime(f1,t+dt+dur);
        const l=ac.createOscillator(); l.frequency.value=wob; const lg=ac.createGain(); lg.gain.value=f1*.6; l.connect(lg); lg.connect(f.frequency);
        s.connect(f); f.connect(amp(t+dt,pk,.004,dur,o,.25)); s.start(t+dt,Math.random()); s.stop(t+dt+dur+.05); l.start(t+dt); l.stop(t+dt+dur+.05);
      };
      sq(0,1500,240,.38,.75,5,19); sq(.02,900,170,.55,.6,4,13); sq(.09,2400,600,.25,.3,6,27);
      // gurgle: low wet noise chopped by an irregular gate
      const gs=ac.createBufferSource(); gs.buffer=brown; gs.loop=true; const gf=ac.createBiquadFilter(); gf.type='lowpass'; gf.frequency.value=700; gf.Q.value=3;
      const gate=ac.createGain(); gate.gain.value=.5; const gl=ac.createOscillator(); gl.type='square'; gl.frequency.setValueAtTime(14,t); gl.frequency.linearRampToValueAtTime(7,t+.8);
      const glg=ac.createGain(); glg.gain.value=.5; gl.connect(glg); glg.connect(gate.gain);
      gs.connect(gf); gf.connect(gate); gate.connect(amp(t+.05,.5,.03,.8,o,.3)); gs.start(t,Math.random()); gs.stop(t+.9); gl.start(t); gl.stop(t+.9);
      // droplets: little wet plips, thick at first then thinning out
      for(let i=0;i<26;i++){ const dt=.06+Math.pow(i/26,1.6)*1.05+Math.random()*.03, f=500+Math.random()*1300, pk=.22*(1-.7*i/26)*(.5+.5*Math.random());
        osc(o,t+dt,'sine',f,f*.45,.035+Math.random()*.03,pk,.001); noise(o,t+dt,.02,pk*.7,'bandpass',f*1.3,f*.6,9,.0005); }
    },
    die(o,t){ R.gib(o,t); },
    // shield pickup: armour plates — two bright metal "CHING"s with a scrape of plate on plate between/after
    shieldPick(o,t){
      for(const [dt,f,pk] of [[0,1850,.13],[.2,2350,.15]]){
        noise(o,t+dt,.012,.6,'highpass',4000,4000,.7,.0005);           // strike
        metal(filt(o,'highpass',1200),t+dt,f,.9,pk);                    // ring
        metal(filt(o,'highpass',600),t+dt,f*.52,.5,pk*.5);
        osc(drive(o),t+dt,'sine',150,70,.07,.2,.001);                   // weight of the plate
      }
      // scrape: band-passed noise whose centre judders quickly (metal dragging over metal)
      for(const [dt,dur] of [[.07,.12],[.27,.32]]){
        const s=ac.createBufferSource(); s.buffer=white; s.loop=true;
        const f=ac.createBiquadFilter(); f.type='bandpass'; f.Q.value=6; f.frequency.value=3200;
        const j=ac.createOscillator(); j.type='sawtooth'; j.frequency.setValueAtTime(55,t+dt); j.frequency.linearRampToValueAtTime(30,t+dt+dur);
        const jg=ac.createGain(); jg.gain.value=1400; j.connect(jg); jg.connect(f.frequency);
        s.connect(f); f.connect(amp(t+dt,.22,.02,dur,o,.6)); s.start(t+dt,Math.random()); s.stop(t+dt+dur+.05); j.start(t+dt); j.stop(t+dt+dur+.05);
      }
    },
    // a pickup gets shot: boom, blast, crackle and a clang of the casing
    pkBoom(o,t){
      osc(drive(o),t,'sine',120,32,.45,.8,.001,.3,.1);
      noise(o,t,.03,.7,'highpass',2000,2000,.7,.0005);
      noise(o,t,.5,.45,'lowpass',4000,500,.7,.002,brown,.15);
      clicks(o,t+.03,18,.45,.25,2000,6000,4);
      metal(filt(o,'highpass',400),t+.01,520,.6,.06);
    },
    // aim assist pickup: targeting computer powering up — rising sweep and three lock-on beeps
    aimPick(o,t){
      osc(filt(o,'lowpass',4000),t,'sawtooth',300,1800,.3,.06,.01,.25);
      [0,.1,.2].forEach((dt,i)=>osc(o,t+.18+dt,'square',1500+i*400,1500+i*400,.07,.07,.002));
      osc(o,t+.5,'sine',2400,2400,.25,.1,.002,.25,.5);
    },
    // invisibility pickup: a breathy shimmer that fades away downward, like you're dissolving
    invisPick(o,t){
      noise(o,t,.7,.25,'bandpass',6000,900,2,.05,white,.3);
      [0,7,-7].forEach((c,i)=>osc(o,t+i*.015,'sine',1400*(1+c/1200),380*(1+c/1200),.7,.07,.04,.65));   // detuned chorus glide
      osc(o,t,'triangle',2800,1200,.35,.04,.01);
    },
    // ESP pickup: a sonar ping with an eerie rising shimmer
    espPick(o,t){
      osc(o,t,'sine',1250,1250,.9,.18,.002,.9,.05); osc(o,t+.18,'sine',1250,1250,.6,.07,.002);
      osc(filt(o,'bandpass',2000,4),t,'sawtooth',500,1600,.45,.05,.05,.4);
      noise(o,t,.5,.06,'bandpass',3000,7000,3,.05);
    },
    // aim assist grabbed a new target: tiny double tick
    lock(o,t){ osc(o,t,'square',2200,2200,.03,.05,.001); osc(o,t+.045,'square',2900,2900,.04,.05,.001); },
    // jetpack pickup: short blip, 1440 then 690 Hz, with a puff of noise (~0.15 s)
    jetPick(o,t){
      const lp=filt(o,'lowpass',3000);
      osc(lp,t,'square',1443,1443,.05,.12,.002); osc(lp,t+.04,'square',690,690,.13,.16,.003,.13,.7);
      noise(o,t+.03,.13,.14,'bandpass',700,700,2,.003,white,.6);
    },
    // gatling pickup: double mechanical "chk-chk" (~0.5 s)
    // gatling pickup: two heavy metal cocking clanks that ring, with an ammo belt rattling between them
    gatPick(o,t){
      for(const [dt,f] of [[.06,410],[.33,530]]){
        noise(o,t+dt,.04,.55,'bandpass',2200,2200,1.2,.0005); noise(o,t+dt,.015,.3,'highpass',6000);
        osc(drive(o),t+dt,'sine',120,55,.09,.35,.001);
        metal(filt(o,'highpass',300),t+dt,f,.35,.06);
      }
      clicks(o,t+.09,16,.24,.22,3000,6500,6);                           // belt links rattling
      clicks(o,t+.36,8,.16,.14,3500,7000,6);
    },
    // chat message received: tiny high tick
    chat(o,t){ osc(o,t,'sine',6300,6000,.12,.12,.002,.12,.6); osc(o,t,'triangle',6000,4500,.12,.05,.002); },
    // you fragged someone: a hard metallic "TSSK-CLANK" hit marker. It sits above the railgun's range and lands
    // 60 ms after the shot so your own rail doesn't mask it.
    frag(o,t){
      t+=.06;
      noise(o,t,.018,.45,'highpass',6000,6000,.7,.0005);                         // tick
      metal(filt(o,'highpass',1500),t,2300,.4,.34);                               // clank ring
      osc(filt(o,'bandpass',3600,6),t,'square',3600,3500,.09,.2,.001);           // bite
      osc(o,t,'sine',420,300,.1,.25,.001);                                        // little weight under it
    },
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
    const t=ac.currentTime+.005;
    if(kind==='frag'){   // your kill: pull your own shot down for a moment so the hit + splat cut through
      wpn.gain.cancelScheduledValues(t); wpn.gain.setValueAtTime(wpn.gain.value,t);
      wpn.gain.linearRampToValueAtTime(.15,t+.03); wpn.gain.setValueAtTime(.15,t+.35); wpn.gain.linearRampToValueAtTime(1,t+.7);
    }
    const own=!pos && (kind==='rail'||kind==='gat');
    R[kind](dest(pos,vol,own?wpn:out),t);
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
