/* Dated scientific layers for the interactive site and TV rehearsal only.
   One active scene, no polling job, no synthetic radar or interpolated tracks. */
(()=>{
 const H=3600000,DAY=24*H;
 const products={
   Clouds:{layer:"MODIS_Aqua_Cloud_Fraction_Day",step:DAY,lag:DAY,source:"Aqua MODIS",legend:"Day cloud cover · brighter = more cloud"},
   Precipitation:{layer:"IMERG_Precipitation_Rate_30min",step:H/2,lag:8*H,source:"GPM IMERG",legend:"30 min · rain green → red / snow blue → purple"}
 };
 const buckets=new Map();
 const bins=[[102,0,119],[183,15,141],[0,0,100],[0,0,170],[0,0,255],[0,136,238],[0,80,0],[0,136,0],[0,220,0],[255,255,0],[240,190,64],[187,136,0],[122,90,3],[110,0,0],[170,0,0],[255,0,0]];
 function cloudBin(r,g,b){
   let best=Infinity,bin=0;
   bins.forEach(([x,y,z],i)=>{
     const dist=(r-x)**2+(g-y)**2+(b-z)**2;
     if(dist<best){bin=i;best=dist;}
   });
   return best<1900?bin+1:0;
 }
 function times(p,now){
   const last=Math.floor((now-p.lag)/p.step)*p.step;
   return [last-p.step*2,last-p.step,last];
 }
 async function image(kind,at){
   const p=products[kind],stamp=new Date(at).toISOString();
   const time=p.step===DAY?stamp.slice(0,10):stamp.slice(0,19)+"Z";
   const img=new Image();
   img.crossOrigin="anonymous";img.referrerPolicy="no-referrer";
   img.src="https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&FORMAT=image/png&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=1024&HEIGHT=512&TRANSPARENT=TRUE&LAYERS="+p.layer+"&TIME="+time;
   await img.decode();
   if(img.naturalWidth!==1024||img.naturalHeight!==512)throw Error("Invalid map");
   const canvas=document.createElement("canvas");
   canvas.width=1024;canvas.height=512;
   const ctx=canvas.getContext("2d"),cloud=kind==="Clouds";
   ctx.drawImage(img,0,0);
   const pixels=ctx.getImageData(0,0,1024,512),d=pixels.data;
   let valid=0;
   // Decode the official GIBS MODIS legend into 16 opacity bands. Skip
   // fill and unrecognised colours. IMERG keeps its two native scales.
   for(let i=0;i<d.length;i+=4){
     if(!d[i+3])continue;
     if(cloud){
       const bin=cloudBin(d[i],d[i+1],d[i+2]);
       d[i]=224;d[i+1]=241;d[i+2]=255;d[i+3]=bin*12;
       if(!bin)continue;
     }
     valid++;
   }
   if(valid<(cloud?40000:128))throw Error("Empty map");
   if(cloud)ctx.putImageData(pixels,0,0);
   return {canvas,at,time:time.replace("T"," ").replace(":00Z"," UTC")};
 }
 function get(kind,now){
   const dates=times(products[kind],now),old=buckets.get(kind);
   if(old?.end===dates[2]&&(old.frames.length||old.pending||now-old.start<300000))return old;
   const batch={end:dates[2],start:now,pending:true,frames:[]};
   buckets.set(kind,batch);
   Promise.allSettled(dates.map(at=>image(kind,at))).then(results=>{
     batch.frames=results.filter(r=>r.status==="fulfilled").map(r=>r.value);
     batch.pending=false;
   });
   return batch;
 }
 function paths(ctx,tracks,frame,close){
   ctx.lineWidth=close?1.35:3;ctx.strokeStyle="#ffe19d";ctx.fillStyle="#ff8060";
   for(const r of tracks){
     ctx.beginPath();
     let prev;
     const end=Math.ceil(r.path.length*(frame+1)/6);
     for(const p of r.path.slice(0,end)){
       const x=(p.lon+180)*1024/360,y=(90-p.lat)*512/180;
       if(!prev||Math.abs(x-prev.x)>512)ctx.moveTo(x,y);else ctx.lineTo(x,y);
       prev={x,y};
     }
     ctx.stroke();
     if(close){
       ctx.fillStyle="#a9eaff";
       for(const p of r.path.slice(0,end-1)){
         ctx.beginPath();ctx.arc((p.lon+180)*1024/360,(90-p.lat)*512/180,1.25,0,Math.PI*2);ctx.fill();
       }
       ctx.fillStyle="#ff8060";
     }
     ctx.beginPath();ctx.arc(prev.x,prev.y,close?3:6,0,Math.PI*2);ctx.fill();ctx.stroke();
   }
 }
 function regionalView(track){
   const xs=track.path.map(p=>(p.lon+180)/360),ys=track.path.map(p=>(90-p.lat)/180);
   const fit=a=>[Math.min(...a),Math.max(...a)];
   const [l,r]=fit(xs),[top,bottom]=fit(ys);
   // Do not pan across the globe when the observed route spans the date line.
   const scale=Math.min(3.8,.74/Math.max(.01,r-l,bottom-top));
   if(scale<1.4)return {scale:1,x:0,y:0};
   const shift=centre=>100*Math.max(1-scale,Math.min(0,.5-centre*scale));
   return {scale,x:shift((l+r)/2),y:shift((top+bottom)/2)};
 }
 function stormStory(){
   if(state?.kind!=="Storms"||!state.map.isConnected)return;
   const t=window.NordlWorld?.tracks()?.[0];
   if(!t||t.old||Date.now()-Date.parse(t.time)>24*H)return;
   const start=t.path[0],end=t.path.at(-1);
   if(Date.parse(start.time)>=Date.parse(end.time))return;
   const degrees=end.lat-start.lat;
   const direction=Math.abs(degrees)>.5?(degrees>0?"north":"south"):null;
   const line=t.title+" · Track through "+end.time.slice(11,16)+" UTC";
   const why=direction?"The last observation was farther "+direction+" than the first.":"The map follows the recorded positions.";
   return {line,why,key:"storm|"+t.key+"|"+t.time,voice:"Here’s the recorded path of "+t.title+". "+why+" This line ends at the last observation. It doesn’t predict where the storm will go."};
 }
 let state,rotation=0;
 function attach(map){
   const layer=document.createElement("canvas"),box=document.createElement("div");
   layer.width=1024;layer.height=512;layer.setAttribute("aria-hidden","true");map.prepend(layer);
   const nav=document.createElement("nav"),caption=document.createElement("div");
   nav.setAttribute("aria-label","Weather layers");box.className="weatherLayers";
   const s=state={map,layer,caption,nav,kind:"Cities",start:0,last:0,manual:false};
   for(const kind of ["Cities",...Object.keys(products),"Storms"]){
     const b=document.createElement("button");b.type="button";b.textContent=kind;
     b.onclick=()=>{s.manual=true;s.kind=kind;s.freeze=false;s.play.textContent="Pause map";s.start=Date.now();s.last=0;tick(false,false,false);};
     nav.append(b);
   }
   const play=document.createElement("button");
   play.type="button";play.textContent="Pause map";
   play.onclick=()=>{s.manual=true;s.freeze=!s.freeze;play.textContent=s.freeze?"Play map":"Pause map";};
   play.hidden=matchMedia("(prefers-reduced-motion: reduce)").matches;
   nav.append(play);s.play=play;
   const viewport=document.createElement("div");viewport.className="weatherViewport";
   map.replaceWith(box);viewport.append(map);box.append(nav,viewport,caption);
 }
 function tick(tv,paused,still){
   const s=state;
   if(!s?.map.isConnected||document.hidden)return;
   const now=Date.now();
   const entering=!s.start||now-s.last>5000;
   if(entering)s.start=now;
   s.last=now;
   const frozen=still||matchMedia("(prefers-reduced-motion: reduce)").matches;
   if(!s.freeze)s.step=frozen?5:Math.floor((now-s.start)/1200);
   const step=s.step||0;
   const tracks=window.NordlWorld?.tracks()||[];
   if(tv&&!paused&&!s.manual&&!frozen&&entering){
     // Hold one coherent time series for each visit, including long cues.
     const sequence=["Precipitation","Clouds",...(tracks.length?["Storms"]:[]),"Cities"];
     s.kind=sequence[rotation++%sequence.length];
   }
   s.play.hidden=frozen||s.kind==="Cities";
   if(s.freeze&&s.drawn===s.kind)return;
   s.drawn=s.kind;
   const kind=s.kind,ctx=s.layer.getContext("2d");
   const density=kind==="Storms"?3:1;
   if(s.layer.width!==1024*density){s.layer.width=1024*density;s.layer.height=512*density;}
   ctx.setTransform(density,0,0,density,0,0);
   ctx.clearRect(0,0,1024,512);
   let label="City numbers match the forecast list.",drawn=false;
   let transform="none";
   s.map.style.transition=frozen?"none":"transform 1.4s cubic-bezier(.22,.7,.25,1)";
   if(kind==="Storms"){
     label="No recent NASA EONET storm tracks available.";
     if(tracks.length){
       const focus=tracks[0],zoom=regionalView(focus);
       const close=zoom.scale>1&&(frozen||step>=2);
       if(close)transform="translate("+zoom.x+"%,"+zoom.y+"%) scale("+zoom.scale+")";
       const frame=frozen?5:close?Math.min(5,(step-2)%9):5;
       if(close){
         ctx.globalAlpha=.35;paths(ctx,[focus],5,true);ctx.globalAlpha=1;
       }
       paths(ctx,close?[focus]:tracks,frame,close);drawn=true;
       const sample=focus.path[Math.ceil(focus.path.length*(frame+1)/6)-1];
       label="NASA EONET · "+(focus.old?"Retained · ":"")+focus.title+" · Observed "+sample.time.slice(0,16).replace("T"," ")+" UTC · Historical track";
     }
   }else if(kind!=="Cities"){
     const p=products[kind],batch=get(kind,now),frames=batch.frames;
     const f=frames[frozen?frames.length-1:step%frames.length];
     label=batch.pending?"Loading NASA observations…":"NASA layer unavailable · city forecast shown";
     if(f){
       ctx.drawImage(f.canvas,0,0);drawn=true;
       label="NASA GIBS · "+p.source+" · "+f.time+" · "+p.legend+" · Gaps possible";
     }
   }
   s.map.style.transform=transform;
   s.map.classList.toggle("observations",drawn);
   for(const b of s.nav.children)if(b!==s.play)b.setAttribute("aria-pressed",String(b.textContent===kind));
   s.caption.textContent=label;
 }
 window.NordlSky={attach,tick,times,products,cloudBin,regionalView,stormStory};
})();
