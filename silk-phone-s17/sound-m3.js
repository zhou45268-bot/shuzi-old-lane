// Start audio from a real user gesture.
(()=>{
 let ctx, master, enabled=true;
 function unlock(){
   if(!ctx){
     const Audio=window.AudioContext||window.webkitAudioContext;
     if(!Audio) return;
     ctx=new Audio();
     master=ctx.createGain(); master.gain.value=enabled?0.24:0; master.connect(ctx.destination);
   }
   if(ctx.state!=="running"&&ctx.state!=="closed") ctx.resume().catch(()=>{});
 }
 addEventListener("pointerdown",unlock,{passive:true,capture:true}); addEventListener("touchend",unlock,{passive:true,capture:true}); addEventListener("keydown",unlock,true); window.SilkAudioContext=()=>ctx;
 window.SilkSetSound=(value)=>{enabled=!!value;window.SilkSceneAudioMute?.(enabled);if(master)master.gain.setTargetAtTime(enabled?0.24:0,ctx.currentTime,0.03);};
 const defs={soft:[490,.18,.21,"sine",1.4],leaf:[865,.15,.26,"triangle",1.26],silk:[340,.13,.24,"triangle",.72],wood:[160,.11,.36,"triangle",.53],water:[380,.19,.22,"sine",.56],wind:[185,.43,.10,"sine",.59],bird:[1100,.19,.1,"sine",1.48]};
 function note(f,d,a,type,end,delay=0){
   const t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain();
   o.type=type; o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f*end,t+d*.80);
   g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(a,t+Math.min(.024,d*.2));g.gain.exponentialRampToValueAtTime(.0001,t+d);
   o.connect(g);g.connect(master);o.start(t);o.stop(t+d+.025);
 }
 window.SilkSound=(id)=>{
   if(!ctx || ctx.state!=="running" || !enabled) return;
   if(id==="finish"){[523.25,659.25,783.99].forEach((f,i)=>note(f,.38,.29,"sine",.995,i*.105));return;}
   const spec=defs[id]||defs.soft; note(...spec);
   if(id==="bird")note(1280,.13,.072,"sine",1.12,.20);
   if(id==="water")note(659,.11,.13,"sine",1.36,.10);
   if(id==="wind" || id==="leaf"){
      const d=id==="wind"?.45:.15,b=ctx.createBuffer(1,Math.floor(ctx.sampleRate*d),ctx.sampleRate),samples=b.getChannelData(0);
      let n=0;for(let i=0;i<samples.length;i++){n=(n+Math.random()*.16-.08)*.92;samples[i]=n*Math.sin(Math.PI*i/samples.length)*.68;}
      const s=ctx.createBufferSource(),filter=ctx.createBiquadFilter();filter.type="bandpass";filter.frequency.value=id==="wind"?420:1650;filter.Q.value=.7;s.buffer=b;s.connect(filter);filter.connect(master);s.start();
   }
 };
})();


(()=>{
 const encoded=new Map(), decoded=new Map(), active={};
 function preload(id){
  if(!encoded.has(id))encoded.set(id,fetch('audio/'+id+'.mp3?rev=garden-b2').then(r=>{if(!r.ok)throw Error('audio');return r.arrayBuffer()}).catch(()=>null));
  return encoded.get(id);
 }
 let dialoguePlaying=false;
 function lowerMusic(on){
   dialoguePlaying=on;
   window.SilkSceneAudioDuck?.(on);
   const token=active.score, ctx=window.SilkAudioContext?.();
   if(token?.gain&&ctx){
     const g=token.gain.gain,t=ctx.currentTime;
     g.cancelScheduledValues(t);
     g.setTargetAtTime(token.base*(on ? .42 : 1),t,on ? .047 : .22);
   }
 }
 function play(slot,id,volume,loop=false,phone=false){
  const old=active[slot];if(old?.source){try{old.source.stop()}catch{}}
  const token={id};active[slot]=token;
  if(slot==="voice")lowerMusic(false);
  if(id===null)return;
  const ctx=window.SilkAudioContext();
  if(!ctx)return;
  if(!decoded.has(id))decoded.set(id,preload(id).then(data=>data?ctx.decodeAudioData(data.slice(0)):null).catch(()=>null));
  decoded.get(id).then(buffer=>{
   if(!buffer||active[slot]!==token)return;
   const source=ctx.createBufferSource(), gain=ctx.createGain();
   token.source=source;source.silkCue=id;source.buffer=buffer;source.loop=loop;gain.gain.value=volume;
   token.gain=gain;token.base=volume;token.began=ctx.currentTime;token.d=buffer.duration;
   if(slot==="score"&&dialoguePlaying)gain.gain.value=volume*.42;
   if(slot==="voice"){
     lowerMusic(true);
     source.onended=()=>{if(active[slot]===token){token.began=null;lowerMusic(false);}};
   }
   if(phone&&slot==="voice"){
     const filter=ctx.createBiquadFilter();
     filter.type="highpass";filter.frequency.value=105;filter.Q.value=.55;
     const top=ctx.createBiquadFilter();
     top.type="lowpass";top.frequency.value=6800;top.Q.value=.55;
     source.connect(filter).connect(top).connect(gain).connect(ctx.destination);
   }else source.connect(gain).connect(ctx.destination);
   source.start();
  });
 }
 window.SilkVoice=(i,phone=false)=>play("voice",i<0?null:i<9?"voice_"+i:"studio_voice_"+(i-9),.84,false,phone);
 window.SilkVoiceHead=i=>{
   const token=active.voice,c=window.SilkAudioContext?.();
   return c&&token?.id==="studio_voice_"+(i-9)&&token.began!=null&&c.currentTime-token.began<token.d ? c.currentTime-token.began : -1;
 };
 window.SilkFoley=id=>{const control=id==="compass_detent"||id==="bookmark_turn";return play(control?"object-foley":"foley",id,control ? .74 : .59);};
 window.SilkScore=on=>play("score",on?"score":null,.225);
 window.SilkLoomSfx=id=>play("loom:"+id,id,.82);
 window.SilkLoomRoom=on=>play("loom-room",on?"loom_room":null,.55*0.316227766,true);
 window.SilkWarmVoice=ids=>{for(const n of ids)preload("studio_voice_"+n);};
 window.SilkLoadSceneCue=id=>preload(id);
 window.SilkPreloadSound=()=>{for(const name of ["studio_call_ring","studio_keyboard","compass_detent","bookmark_turn","amb_studio","amb_garden","amb_room","act_leaf","act_hinge","act_knot","act_observe","act_basket","act_splash","act_brush","act_wheel","act_wind_silk","act_tassel","act_pattern","loom_reed","loom_heddle","loom_shuttle","loom_spool","loom_cloth","loom_room",...Array.from({length:29},(_,i)=>"studio_voice_"+i)])preload(name)};
})();

/* The platform adapter supplies bytes. Keep the same mix for the hosted and offline game. */
(()=>{
 const cache=new Map(), scenes={}, pending={};
 let enabled=true, duck=false, revision=0;
 let requested=["",0,"",0];
 function decode(id,ctx) {
   if(!cache.has(id)){
     const ready=Promise.resolve(window.SilkLoadSceneCue(id)).then(bytes=>bytes?ctx.decodeAudioData(bytes.slice(0)):null).catch(()=>null);
     cache.set(id,ready);
     ready.then(b=>{if(!b)cache.delete(id);});
   }
   return cache.get(id);
 }
 function stop(old,ctx){
   if(!old?.source)return;
   const now=ctx.currentTime;
   const g=old.gain.gain;
   g.cancelScheduledValues(now);g.setTargetAtTime(0,now,.061);
   try{old.source.stop(now+.30);}catch{}
 }
 function volume(token,ctx,fade=.15){
   if(!token?.gain)return;
   const t=ctx.currentTime,g=token.gain.gain;
   g.cancelScheduledValues(t);
   // Keep continuous ambience underneath voices and tactile effects in every scene.
   const trim=token.id.startsWith("amb_") ? 0.316227766 : 1;
   g.setTargetAtTime(enabled?token.level*trim*(duck ? .48 : 1):0,t,fade);
 }
 function bed(slot,id,level,ctx){
   const old=scenes[slot];
   if(old?.id===id && (old.source||old.loading)){
     old.level=level;volume(old,ctx);return;
   }
   if(old)stop(old,ctx);
   delete scenes[slot];
   if(!id||!enabled)return;
   const token={id,level,loading:true};scenes[slot]=token;
   decode(id,ctx).then(b=>{
     token.loading=false;
     if(!b||scenes[slot]!==token||!enabled)return;
     const s=ctx.createBufferSource(),g=ctx.createGain();
     s.silkCue=id;s.buffer=b;s.loop=true;
     g.gain.value=0;s.connect(g).connect(ctx.destination);
     token.source=s;token.gain=g;
     s.onended=()=>{s.disconnect();g.disconnect();};
     s.start();volume(token,ctx,.19);
   });
 }
 const gardenClips=["act_garden_steps","act_leaf_carry","act_leaf_snap","act_leaf_basket","act_worm_chew","act_term_unlock"];
 let gardenWarm=false;
 window.SilkWarmGarden=()=>{
   const ctx=window.SilkAudioContext?.();
   if(!ctx||gardenWarm)return;
   gardenWarm=true;
   for(const id of gardenClips)decode(id,ctx);
 };
 function refresh(){
   const ctx=window.SilkAudioContext?.(); if(!ctx || ctx.state!=="running")return;
   bed("base",enabled?requested[0]:"",requested[1],ctx);
   bed("detail",enabled?requested[2]:"",requested[3],ctx);
 }
 window.SilkSceneAudio=(id,level,layer,detail)=>{requested=[id,level,layer,detail];if(id.startsWith("amb_garden"))window.SilkWarmGarden();refresh();};
 window.SilkSceneAudioMute=on=>{enabled=!!on;revision++;refresh();};
 window.SilkSceneAudioDuck=on=>{
   duck=!!on;
   const c=window.SilkAudioContext?.();if(c)for(const tok of Object.values(scenes))volume(tok,c);
 };
 window.SilkAction=(id,weight=1)=>{
   const ctx=window.SilkAudioContext?.();if(!ctx||!enabled||ctx.state!=="running")return;
   const stamp=revision, now=ctx.currentTime;
   if(id in pending && now-pending[id]<.085)return;
   pending[id]=now;
   decode(id,ctx).then(b=>{
     if(!b||!enabled||stamp!==revision||ctx.currentTime-now>1.15)return;
     const s=ctx.createBufferSource(),g=ctx.createGain();
     s.silkCue=id;s.buffer=b;g.gain.value=(duck?.68:.84)*weight;
     s.connect(g).connect(ctx.destination);
     s.onended=()=>{s.disconnect();g.disconnect();};s.start();
   });
 };
 function requestOnGesture(){
   const ctx=window.SilkAudioContext?.();
   if(ctx){
     if(ctx.state!=="running"&&ctx.state!=="closed")ctx.resume().then(refresh).catch(()=>{});
     else refresh();
   }
 }
 addEventListener("pointerdown",requestOnGesture,{passive:true,capture:true});
 addEventListener("touchend",requestOnGesture,{passive:true,capture:true});
 addEventListener("keydown",requestOnGesture,true);
})();
