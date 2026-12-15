(()=>{"use strict";
 const el=id=>document.getElementById(id);
 const plan=window.SilkAssetPlan, start=el("start"), retry=el("retry");
 const phase=el("phase"), detail=el("detail"), bar=el("progress"), canvas=el("canvas");
 const nativeFetch=window.fetch.bind(window);
 let busy=false, running=false, relative="";
 const scripts=new Map();
 let size=0, total=0;
 const totalMiB=n=>(n/(1024*1024)).toFixed(1);
 function show(label, note="", percent=null) {
  relative=label; phase.textContent=label; detail.textContent=note;
  if(percent!==null){bar.hidden=false;bar.value=percent;}
 }
 function script(src){
  if(scripts.has(src))return scripts.get(src);
  const pending=new Promise((resolve,reject)=>{
   const tag=document.createElement("script");
   const id=setTimeout(()=>{tag.remove();reject(Error("脚本加载超时："+src));},24000);
   tag.src=new URL(src,location.href);
   tag.onload=()=>{clearTimeout(id);resolve();};
   tag.onerror=()=>{clearTimeout(id);tag.remove();reject(Error("脚本没有加载："+src));};
   document.head.appendChild(tag);
  }).catch(e=>{scripts.delete(src);throw e;});
  scripts.set(src,pending);
  return pending;
 }
 async function readPiece(p, target, i, number){
  for(let attempt=0;attempt<3;attempt++){
   const controller=new AbortController();
   let timeout, read=0;
   const watchdog=()=>{clearTimeout(timeout);timeout=setTimeout(()=>controller.abort(),26000);};
   const update=()=>{
    const percent=Math.min(94,Math.round(94*size/total));
    show("正在下载游戏 "+percent+"%",totalMiB(size)+" / "+totalMiB(total)+" MB",percent);
   };
   try{
    watchdog();
    const r=await nativeFetch(new URL(p.name,location.href),{signal:controller.signal,credentials:"same-origin",cache:attempt?"reload":"default"});
    if(r.status===401||r.status===403) throw Error("没有访问权限，请在同一账号登录后打开。");
    if(!r.ok)throw Error("资源分段 "+i+"/"+number+" 加载失败（"+r.status+"）");
    if(r.body&&r.body.getReader){
     const reader=r.body.getReader();
     while(true){
      const result=await reader.read();
      if(result.done)break;
      watchdog();
      if(read+result.value.byteLength>p.size)throw Error("资源内容长度不正确。");
      target.set(result.value,p.offset+read);read+=result.value.byteLength;size+=result.value.byteLength;update();
     }
    }else{
     const bytes=new Uint8Array(await r.arrayBuffer());
     if(bytes.byteLength!==p.size)throw Error("资源长度不正确。");
     target.set(bytes,p.offset);read=bytes.byteLength;size+=bytes.byteLength;update();
    }
    if(read!==p.size)throw Error("资源下载不完整。");
    clearTimeout(timeout);return;
   }catch(e){
    clearTimeout(timeout);controller.abort();size-=read;
    if(e.message?.includes("权限"))throw e;
    if(attempt===2)throw Error(e.name==="AbortError"?"连接中断在第 "+i+"/"+number+" 段。可点重试。":e.message);
    show("连接慢，正在重试第 "+i+" 段",totalMiB(size)+" / "+totalMiB(total)+" MB",Math.max(0,Math.round(94*size/total)));
    await new Promise(r=>setTimeout(r,500*(attempt+1)));
   }
  }
 }
 async function files(){
  const m=plan.engine,p=plan.pack;
  size=0;total=m.total+p.total;
  let engineData=new Uint8Array(m.total);
  const packData=new Uint8Array(p.total);
  const tasks=[...m.parts.map(x=>[x,engineData]),...p.parts.map(x=>[x,packData])];
  let next=0;
  const worker=async()=>{while(next<tasks.length){const i=next++;await readPiece(tasks[i][0],tasks[i][1],i+1,tasks.length);}};
  // Keep traffic moving on phone networks without starting a huge request.
  await Promise.all([worker(),worker(),worker()]);
  if(new TextDecoder().decode(packData.subarray(0,4))!=="GDPC")throw Error("游戏包没有完整下载。");
  show("正在解包引擎…","资源已下载，正在准备画面。",96);
  let wasm;
  if(typeof DecompressionStream==="function"){
   try{wasm=await new Response(new Blob([engineData]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();}catch(e){}
  }
  if(!wasm){
   if(!window.fflate)await script("fflate-0.8.2.js");
   wasm=window.fflate.gunzipSync(engineData);
  }
  engineData=null;
  if(new DataView(wasm.buffer||wasm,wasm.byteOffset||0).getUint32(0)!==0x0061736d)throw Error("引擎解包失败。");
  return {wasm,packData};
 }
 function hold(p,ms,reason){
  let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(reason)),ms);})]).finally(()=>clearTimeout(t));
 }
 async function game(){
  const {wasm,packData}=await files();
  show("正在启动游戏…","这一步会编译游戏引擎，不再下载大文件。",98);
  const get=window.fetch;
  window.fetch=(request,init)=>{
   const u=new URL(typeof request==="string"||request instanceof URL?request:request.url,location.href);
   if(u.origin===location.origin){
    if(u.pathname.endsWith("/SilkPlay.wasm"))return Promise.resolve(new Response(wasm,{headers:{"Content-Type":"application/wasm"}}));
    if(u.pathname.endsWith("/SilkSpatialM3Mobile.pck"))return Promise.resolve(new Response(packData,{headers:{"Content-Type":"application/octet-stream"}}));
   }
   return get(request,init);
  };
  try{
   // Fixed 720p drawing surface prevents a 3× phone DPR from allocating a 3× framebuffer.
   const engine=new Engine({executable:"SilkPlay",mainPack:"SilkSpatialM3Mobile.pck",canvas,canvasResizePolicy:0,focusCanvas:true,args:["--audio-driver","Dummy"],ensureCrossOriginIsolationHeaders:false,serviceWorker:""});
   await hold(engine.startGame(),85000,"下载已完成，但引擎未能在本浏览器启动。可在 Safari 重试。");
  }finally{window.fetch=get;}
  document.documentElement.dataset.game="running";running=true;el("loading").remove();
 }
 async function launch(){
  if(busy||running)return;
  busy=true;start.hidden=true;retry.hidden=true;show("正在检查浏览器…","",0);
  try{
   if(typeof WebAssembly==="undefined")throw Error("当前网页预览不支持游戏引擎，请使用 Safari。");
   const env=Promise.all([typeof Engine==="undefined"?script("SilkPlay-r2.js"):null,window.SilkLoomRoom?null:script("sound-m3.js?rev=s17-studio-quiet1")]);
   await env;
   await game();
  }catch(e){
   console.error(relative,e);
   document.documentElement.dataset.game="error";phase.textContent="这次没有启动";
   detail.textContent=(e?.message||String(e))+"  若你在聊天预览里，可用右上角菜单在 Safari 打开。";
   retry.hidden=false;
  }finally{busy=false;}
 }
 start.addEventListener("click",launch);
 retry.addEventListener("click",()=>location.reload());
 // Load the tiny engine JS and audio bridge while the start card is visible. The user controls the large download.
 Promise.all([script("SilkPlay-r2.js"),script("sound-m3.js?rev=s17-studio-quiet1")]).catch(()=>{});
})();
