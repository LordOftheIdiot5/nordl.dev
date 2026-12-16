/* One camera with two sources. Web reporting stays outside fixed video output. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id), web=document.body.dataset.layout==="fluid";
  const regions={
    "Belarus":[53,28],"Ukraine":[49,32],"Russia":[56,54],"Sudan":[15,30],"South Sudan":[7,30],
    "Bangladesh":[24,90],"China":[35,104],"Zambia":[-14,28],"Botswana":[-22,24],"Israel":[31,35],
    "Philippines":[12,122],"India":[22,79],"Malawi":[-13,34],"Peru":[-10,-76],"United States":[39,-98],
    "Canada":[55,-103],"Japan":[37,139],"Taiwan":[24,121],"South Korea":[36,128],"North Korea":[40,127],
    "United Kingdom":[54,-2],"England":[52,-1],"Scotland":[56,-4],"France":[47,2],"Germany":[51,10],
    "Iran":[32,54],"Iraq":[33,44],"Egypt":[27,30],"Syria":[35,38],"Lebanon":[34,36],"Gaza":[31.5,34.5],
    "Norway":[62,9],"Sweden":[60,15],"Finland":[64,26],"Denmark":[56,10],"Poland":[52,19],
    "Australia":[-25,134],"New Zealand":[-41,174],"Thailand":[15,101],"Indonesia":[-3,118],
    "Vietnam":[16,107],"Malaysia":[4,102],"Pakistan":[30,70],"Afghanistan":[34,66],"Myanmar":[21,96],
    "Argentina":[-35,-64],"Brazil":[-12,-51],"Colombia":[4,-73],"Mexico":[23,-102],"Chile":[-32,-71],
    "Venezuela":[8,-66],"Cuba":[22,-79],"Spain":[40,-4],"Italy":[42,12],"Greece":[39,22],"Turkey":[39,35],
    "Saudi Arabia":[24,45],"Kenya":[0,38],"Somalia":[5,46],"Nigeria":[9,8],"Ethiopia":[9,39],
    "South Africa":[-30,25],"Netherlands":[52,5],"Belgium":[51,4],"Ireland":[53,-8],"Portugal":[39,-8],
    "Romania":[46,25],"Hungary":[47,19],"Switzerland":[47,8],"Armenia":[40,45],
    "Democratic Republic of the Congo":[-3,23],"Libya":[27,17],"Morocco":[32,-6],"Tunisia":[34,9]
  };
  const places=new RegExp("\\b("+Object.keys(regions).sort((a,b)=>b.length-a.length).join("|")+")\\b","g");
  const age=t=>(Date.now()-Date.parse(t))/3600000;
  const utc=t=>t.slice(0,16).replace("T"," ")+" UTC";
  function reports(){
    const s=web && window.NordlBrief?.feeds["world-reports"];
    if(!s || age(s.retrievedAt)>48) return [];
    const old=s.status!=="ok" || !NordlBrief.meta["world-reports"]?.ok || age(s.retrievedAt)>2;
    return s.data.items.filter(r=>age(r.day)<72).map(r=>{
      const names=[...new Set(r.title.match(places)||[])];
      // A country mentioned in a story isn't necessarily where it happened.
      // Prefer an explicit geographic phrase and keep ambiguous stories global.
      const named=names.find(n=>new RegExp("\\b(?:in|near|across|outside) (?:the )?(?:[^,.;]{1,32}, )?"+n+"\\b","i").test(r.title));
      const place=named || (names.length===1 ? names[0] : null);
      return {...r,old,key:r.citations[0].url,checked:s.retrievedAt,place,at:regions[place],
        recent:!old && r.addedAt && age(r.addedAt)>=0 && age(r.addedAt)<1};
    });
  }
  function tracks(){
    const n="natural-events", s=window.NordlLayers?.feeds[n]?.sections?.events;
    if(!s) return [];
    return s.data.items.filter(r=>r.category==="severeStorms" && age(r.time)>=0 && age(r.time)<120 &&
      typeof r.title==="string" && Number.isFinite(r.lat) && Number.isFinite(r.lon) &&
      Math.abs(r.lat)<=90 && Math.abs(r.lon)<=180 && Array.isArray(r.track) && r.track.length>1)
      .sort((a,b)=>b.time.localeCompare(a.time)).slice(0,8).map(r=>({
        ...r,key:r.id,at:[r.lat,r.lon],old:!NordlLayers.meta[n]?.ok || s.status!=="ok" || age(s.retrievedAt)>4,
        path:r.track.filter(p=>Number.isFinite(p.lat)&&Math.abs(p.lat)<=90 && Number.isFinite(p.lon)&&
          Math.abs(p.lon)<=180 && age(p.time)>=0 && p.time<=r.time).slice(-50)
      })).filter(r=>r.path.length>1);
  }
  function link(node,label,url){
    const a=document.createElement("a");
    a.href=url; a.target="_blank"; a.rel="noopener noreferrer"; a.textContent=label;
    node.append(a);
  }
  let selected, mode=false, cursor=0, saved, lastKey, start, pagePaused;
  function display(step=0,advance=false){
    const news=reports(), storms=tracks(), storm=!!storms.length&&(mode||!news.length);
    const list=storm?storms:news;
    const i=list.findIndex(r=>r.key===selected?.key);
    const index=((advance?cursor++:Math.max(0,i))+step+list.length)%(list.length||1);
    selected=list[index];
    const r=selected, links=$("focusLinks"), credit=$("focusCredit");
    $("weatherStory").hidden=!news.length||!storms.length;
    $("weatherStory").textContent=storm?"World reports":"Storm tracks";
    $("weatherStory").setAttribute("aria-pressed",String(storm));
    $("focusControls").hidden=!web || !r;
    $("previousStory").disabled=$("nextStory").disabled=list.length<2;
    const key=JSON.stringify([r,index,list.length]);
    if(key===lastKey) return;
    lastKey=key; start=performance.now();
    links.replaceChildren();credit.replaceChildren();
    $("focusCount").textContent=r?String(index+1).padStart(2,"0")+" / "+list.length:"";
    $("focusTopic").textContent=!r?"Earth":storm?"Storm track":(r.recent?"New report · ":"")+r.topic;
    $("focusRegion").textContent=!r?"Earth right now":storm?r.title:r.place||"World report";
    $("focusKey").textContent=!r?"Day and night · UTC":storm?"Observed path · NASA EONET":r.at?"Regional view · "+r.place:"Global view";
    if(!r){
      $("focusDate").textContent="Daylight and nightfall";
      $("focusCopy").textContent="The illuminated side of Earth faces the Sun. Reports are unavailable right now.";
      return;
    }
    if(storm){
      $("focusDate").textContent=(r.old?"Retained · ":"")+"Last position · "+utc(r.time);
      const strength=Number.isFinite(r.magnitude)&&r.magnitudeUnit==="kts"?"Reported wind "+r.magnitude+" knots. ":"";
      $("focusCopy").textContent=strength+"Follow "+r.path.length+" observations from "+utc(r.path[0].time)+" to the latest position in this track.";
      credit.textContent="NASA EONET · Observed positions only. No forecast.";
      if(web && /^EONET_\d+$/.test(r.id)) link(links,"NASA event ↗","https://eonet.gsfc.nasa.gov/api/v3/events/"+r.id);
      return;
    }
    $("focusDate").textContent=(r.old?"Retained · ":"")+"Reported "+r.day+" · Checked "+utc(r.checked);
    $("focusCopy").textContent=r.title;
    for(const c of r.citations) link(links,c.publisher+" ↗",c.url);
    credit.append("Reported · Adapted from ");
    link(credit,"Wikipedia contributors",r.url);
    credit.append(" · ");
    link(credit,"CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/");
  }
  function enter(earth,rotating,hold){
    pagePaused=hold;
    if(earth&&!saved) saved=[earth.lat,earth.lon,earth.opts.scale];
    mode=false; selected=null; lastKey=null;
    display(0,rotating);
  }
  function leave(earth){
    if(saved&&earth) [earth.lat,earth.lon,earth.opts.scale]=saved;
    saved=null;
    trail.remove();
  }
  const trail=document.createElement("canvas");
  trail.id="worldTrail";trail.setAttribute("aria-hidden","true");
  function draw(earth,now,dt,still){
    if(!earth || earth.kind==="none")return;
    const f=still?1:1-Math.exp(-dt/440);
    const pos=selected?.at, [lat,lon]=pos||[18,earth.lon+(still?0:dt*.002)];
    earth.lon+=(((lon-earth.lon)%360+540)%360-180)*(pos?f:1);
    earth.lat+=(lat-earth.lat)*f;
    earth.opts.scale+=((selected?.path ? .85 : pos ? .50 : .43)-earth.opts.scale)*f;
    earth.draw(now);
    if(trail.parentElement!==$("globeBox")) $("globeBox").append(trail);
    if(trail.width!==earth.canvas.width||trail.height!==earth.canvas.height) {
      trail.width=earth.canvas.width;trail.height=earth.canvas.height;
    }
    const ctx=trail.getContext("2d");
    ctx.clearRect(0,0,trail.width,trail.height);
    const path=selected?.path;
    if(!path){
      if(!selected?.at) return;
      const p=earth.project(lat,lon);
      if (!p || p.z<.92) return;
      const k=earth.pxScale||1;
      // A broad region, never a precise event marker.
      const radius=earth.radius*(.135+(still?0:.014*Math.sin(performance.now()/820)));
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);
      ctx.fillStyle="#3ee4d825";ctx.fill();ctx.strokeStyle="#70f2e3be";ctx.lineWidth=k*1.5;ctx.stroke();
      return;
    }
    const k=earth.pxScale||1;
    const length=still?path.length:Math.min(path.length,1+Math.floor((performance.now()-start)*path.length/9500));
    let prev;
    for(let i=0;i<length;i++){
      const p=earth.project(path[i].lat,path[i].lon);
      if(!p){prev=null;continue;}
      if(prev){
        ctx.beginPath();ctx.moveTo(prev.x,prev.y);ctx.lineTo(p.x,p.y);
        ctx.lineWidth=3*k;ctx.strokeStyle="#ffbd62";ctx.stroke();
      }
      ctx.beginPath();ctx.arc(p.x,p.y,(i===length-1?7:2)*k,0,Math.PI*2);
      ctx.fillStyle=i===length-1?"#ff9c43":"#fff";ctx.fill();prev=p;
    }
  }
  $("previousStory").onclick=()=>{pagePaused();display(-1);};
  $("nextStory").onclick=()=>{pagePaused();display(1);};
  $("weatherStory").onclick=()=>{pagePaused();mode=!mode;display();};
  window.NordlWorld={enter,leave,draw,display,reports};
})();

/* Nothing connects to YouTube until the viewer chooses a player. */
(() => {
  if(document.body.dataset.layout!=="fluid") return;
  const $=id=>document.getElementById(id), panel=$("channels");
  const channels=[
    ["France 24 English","HvZt-nh9sGg"],["Sky News","53SxFKpbKDE"],
    ["NASA · Earth views","1NnJYU17ulc"],["NASA · Space station","zY-ep8L9KGQ"]
  ];
  let resume=false;
  function open(){
    resume=$("pause").getAttribute("aria-label")==="Pause rotation";
    if(resume) $("pause").click();
    panel.showModal();
  }
  $("watchVideo").onclick=open; $("spaceVideo").onclick=open;
  $("closeVideo").onclick=()=>panel.close();
  panel.addEventListener("close",()=>{
    $("videoWindow").replaceChildren();
    $("videoOriginal").hidden=true;
    for(const b of $("channelChoice").children)b.setAttribute("aria-pressed","false");
    if(resume&&$("pause").getAttribute("aria-label")==="Resume rotation") $("pause").click();
  });
  for(const [name,id] of channels){
    const b=document.createElement("button");
    b.type="button";b.textContent=name;b.setAttribute("aria-pressed","false");
    b.onclick=()=>{
      for(const x of $("channelChoice").children)x.setAttribute("aria-pressed",String(x===b));
      const player=document.createElement("iframe");
      player.src="https://www.youtube-nocookie.com/embed/"+id;
      player.title=name; player.referrerPolicy="strict-origin-when-cross-origin";
      player.allow="encrypted-media; picture-in-picture; fullscreen"; player.allowFullscreen=true;
      $("videoWindow").replaceChildren(player);
      const link=$("videoOriginal");
      link.href="https://www.youtube.com/watch?v="+id;
      link.textContent="Open "+name+" on YouTube ↗";link.hidden=false;
      if($("theme").getAttribute("aria-pressed")==="true") $("theme").click();
    };
    $("channelChoice").append(b);
  }
})();
