/* Layer selector for NordlNetworks. All positions use the existing Earth camera. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const modes={
    grid:{main:"Flows",mix:"Generation",gas:"Gas storage",hydro:"Reservoirs",usa:"US peaks",plants:"Power plants"},
    sea:{main:"Positions",lanes:"Shipping lanes",hour:"Global reports",ocean:"Ship weather",ports:"Ports"},
    air:{main:"Traffic",airports:"Airports"}
  };
  const centres={NO:[62,8],SE:[60,16],FI:[63,26],DK:[56,10],EE:[59,25],LT:[55,24],LV:[57,25],
    NO1:[60.4,10.7],NO2:[58.8,7.2],NO3:[63.2,10.4],NO4:[68.2,17.1],NO5:[60.7,5.8],
    DE:[51,10],NL:[52,5],FR:[46.5,2],AT:[47,14],IT:[43,12],PL:[52,19],ES:[40,-4],BE:[50.8,4.4],
    CZ:[49.8,15],HU:[47,19],SK:[48.5,19.5],PT:[39,-8],RO:[46,25],BG:[43,25],HR:[45,16],GB:[54,-2],UK:[54,-2],UA:[49,32],
    CISO:[36,-120],ERCO:[31,-99],NYIS:[43,-75],PJM:[39,-79],ISNE:[43,-71],MISO:[43,-91],SWPP:[37,-98]};
  const names={NO:"Norway",SE:"Sweden",FI:"Finland",DK:"Denmark",EE:"Estonia",LT:"Lithuania",LV:"Latvia",
    CISO:"California ISO",ERCO:"ERCOT",NYIS:"New York ISO",PJM:"PJM",ISNE:"New England",MISO:"MISO",SWPP:"Southwest Pool"};
  const regions=[["Atlantic",25,-36],["Pacific",12,175],["Indian Ocean",-10,75],["Europe",52,10],
    ["East Asia",29,123],["North America",40,-96],["South America",-15,-60],["Oceania",-28,148],["Africa",2,22]];
  const fmt=n=>n.toLocaleString("en-GB",{maximumFractionDigits:1});
  const time=t=>new Date(t).toISOString().slice(0,16).replace("T"," ")+" UTC";
  const cc="https://creativecommons.org/licenses/by/4.0/";
  const ne=["Natural Earth","https://www.naturalearthdata.com/"];
  const finite=Number.isFinite;
  const ref=window.NordlReference||{};
  // Rectangles are camera windows. Counts refer to these bounds only.
  const windows=[["North Atlantic",39,-39,28,40],["South Atlantic",-24,-15,29,30],
    ["North Pacific",30,173,29,52],["South Pacific",-29,-150,28,54],
    ["Indian Ocean",-13,74,34,32],["East Asia",29,122,17,14],["Northern Europe",56,5,11,17],
    ["Mediterranean",36,18,6,20],["Caribbean",20,-75,10,19],["Oceania",-28,148,19,23]];
  // Schematic commercial corridors, not navigation lines or vessel tracks.
  const corridors=[
    ["Suez","Europe to Asia",[23,39],.86,[[36,-6],[36,1],[37,10],[35,14],[34,21],[31,32],[30,32],[28,34],[26,35],[20,39],[14,42],[12,44],[13,50],[15,60],[8,75],[5,81],[6,95]]],
    ["Malacca","Indian to Pacific Ocean",[5,103],1.3,[[6,95],[6,98],[3,101],[1,104],[3,105],[10,110],[15,115],[21,117],[25,120]]],
    ["Cape of Good Hope","Atlantic to Indian Ocean",[-31,18],.72,[[33,-12],[21,-20],[10,-20],[-5,-10],[-18,4],[-28,11],[-36,17],[-37,22],[-34,33],[-29,45],[-20,60],[8,75]]],
    ["Panama","Pacific to Atlantic Ocean",[10,-80],1.16,[[30,-119],[20,-110],[11,-96],[7,-86],[7,-80],[9,-79.6],[11,-80],[17,-78],[20,-75],[28,-70]]],
    ["North Atlantic","North America to Europe",[47,-34],.81,[[40,-73],[41,-65],[44,-56],[48,-44],[50,-32],[50,-18],[49,-8],[50,-1],[51,2],[52,4]]],
    ["North Pacific","East Asia to North America",[42,177],.66,[[34,141],[40,153],[44,165],[46,179],[46,-170],[44,-156],[40,-140],[35,-126],[33,-119]]]
  ];
  function drawLanes(ctx,project,dot,label,w,h,active){
    const labels=[];
    ctx.save();ctx.lineJoin="round";ctx.lineCap="round";
    for(const [i,[name,,at,,path]] of corridors.entries()){
      const focus=i===active;
      ctx.beginPath();
      let last;
      for(let j=1;j<path.length;j++){
        const [y,x]=path[j-1],[y2,x2]=path[j],dx=((x2-x+540)%360)-180;
        for(let t=0;t<=12;t++){
          const p=project([y+(y2-y)*t/12,x+dx*t/12]);
          if(p){
            if(last&&Math.hypot(last[0]-p[0],last[1]-p[1])<w*.2)ctx.lineTo(...p);
            else ctx.moveTo(...p);
          }
          last=p;
        }
      }
      ctx.strokeStyle=focus?"#ffd68245":"#5ce8ff27";ctx.lineWidth=focus?12:7;ctx.stroke();
      ctx.strokeStyle=focus?"#ffdb85":"#64daf6";ctx.lineWidth=focus?3.5:2;ctx.stroke();
      const p=project(at);if(!p||p[0]<0||p[1]<0||p[0]>w||p[1]>h)continue;
      dot(...p,focus?6:4,focus?"#ffdb85":"#9de9ff");labels.push([name,p[0],p[1]-17,focus]);
    }
    ctx.restore();
    for(const entry of labels.sort((a,b)=>Number(b[3])-Number(a[3])))label(...entry);
  }
  function maritime(){
    return NordlWorld.newsroom().filter(x=>x.topic==="Maritime"&&x.postedAt&&x.at);
  }
  function describe(layer){
    const live=NordlLive,e=live.data.energy,g=e?.grid,us=live.data.usgrid;
    const rows=[],links=[ne];
    let camera=[20,0,.47],title,when,note,hero,kind="metric",points=[];
    const add=(code,value,show,detail)=>{if(centres[code]&&finite(value))rows.push({at:centres[code],code,name:names[code]||code,value,show,detail});};
    if(layer==="lanes"){
      kind="lanes";title="Commercial shipping lanes";camera=[12,39,.475];
      when="Schematic routes · Regional reporting";hero="Six ocean corridors";
      note="Select a route to explore. Lines illustrate trade connections, not current ship movements or navigation guidance.";
      for(const [name,show,at,scale] of corridors)rows.push({name,show,at,scale,value:0});
      for(const r of maritime().slice(0,3).reverse()){
        rows.unshift({at:r.at,scale:.82,name:r.place,show:r.status,detail:r.title,value:0,report:r});
        links.push([r.citations[0].publisher+" · "+time(r.postedAt),r.url]);
      }
      if(rows[0]?.report){hero=rows[0].report.title;camera=[...rows[0].at,.72];}
      links.push(["US EIA · Trade routes","https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints"],
        ["MARAD advisories","https://www.maritime.dot.gov/msci-advisories"],["IMO reports","https://www.imo.org/en/ourwork/security/pages/piracy-reports-default.aspx"]);
    }else if(layer==="usa"){
      camera=[39,-98,1.58];title="US regional demand peaks";
      when=us?(live.meta.usgrid?.ok?"":"Last valid · ")+us.date+" · UTC day · Preliminary":"";
      for(const a of us?.authorities||[])if(a.coreMarket)add(a.code,a.peakDemandMW,fmt(a.peakDemandMW)+" MW","Hour ending "+time(a.peakHourEndingUtc));
      note="Each region’s highest hourly demand. Peaks occur at different times. Locations are approximate.";
      links.push(["US EIA-930","https://www.eia.gov/electricity/gridmonitor/"]);
    }else if(layer==="mix"){
      camera=[60.5,16,3.35];title="Nordic & Baltic generation";
      when=g?(live.meta.energy?.ok&&Date.now()-Date.parse(g.checkedAt)<5400000?"":"Last valid · ")+time(g.checkedAt):"";
      for(const [code,m] of Object.entries(g?.byCountry||{})){
        const fuels=["hydro","wind","thermal","nuclear","other"].filter(f=>finite(m?.[f])).sort((a,b)=>m[b]-m[a]);
        const total=fuels.reduce((s,f)=>s+m[f],0);
        if(fuels.length)add(code,total,fmt(total)+" MW","Largest source · "+fuels[0]+" "+fmt(m[fuels[0]])+" MW");
      }
      note="Power generated by country. The largest source for each country appears below.";
      links.push(["Statnett","https://www.statnett.no/en/for-stakeholders-in-the-power-industry/data-from-the-power-system/"]);
      if(g?.denmark&&g.byCountry?.DK)links.push(["Energinet · Denmark","https://www.energidataservice.dk/tso-electricity/PowerSystemRightNow"]);
    }else if(layer==="gas"){
      camera=[50,12,2.1];title="European gas storage";
      const all=(e?.gasStorage?.countries||[]).filter(x=>finite(x.fullPct)&&x.fullPct>=0&&x.fullPct<=100&&/^\d{4}-\d\d-\d\d$/.test(x.date));
      const eu=all.find(x=>x.code==="EU"),day=eu?.date||all[0]?.date;
      when=day;if(eu)hero="Europe · "+fmt(eu.fullPct)+"% full";
      for(const r of all)if(r.date===day)add(r.code,r.fullPct,fmt(r.fullPct)+"%",r.name+(finite(r.twh)?" · "+fmt(r.twh)+" TWh":""));
      note="Share of storage capacity filled. Selected countries reporting on the same gas day.";
      links.push(["GIE AGSI","https://agsi.gie.eu/"]);
    }else if(layer==="hydro"){
      camera=[63.5,12,3.9];title="Norway’s reservoirs";
      const r=e?.reservoirs;
      if(r){
        when=r.year+" · Week "+r.week;
        if(finite(r.national?.fill))hero="National · "+fmt(100*r.national.fill)+"% full";
        for(const [code,z] of Object.entries(r.zones||{}))if(finite(z.fill)&&z.fill>=0&&z.fill<=1)add(code,z.fill,fmt(100*z.fill)+"%",finite(z.normal)?"Normal for this week · "+fmt(100*z.normal)+"%":"");
      }
      note="Water stored as a share of capacity by electricity price zone.";
      links.push(["NVE","https://www.nve.no/"],["NLOD 2.0","https://data.norge.no/nlod/en/2.0"]);
    }else if(layer==="plants"){
      camera=[49,14,1.75];title="Large European power plants";when="2021 inventory · Historical capacity";
      for(const [y,x,name,fuel,mw] of ref.stations||[])rows.push({at:[y,x],name,code:name,value:mw,show:fmt(mw)+" MW",detail:fuel});
      note="Plants rated at least 1 GW. Capacity does not indicate current output or operating status.";
      links.push(["Global Energy Observatory, Google, KTH, Enipedia & WRI · Global Power Plant Database v1.3.0","https://datasets.wri.org/datasets/global-power-plant-database"],["Nordl subset · CC BY 4.0",cc]);
    }else{
      kind=layer;
      if(layer==="hour"){
        const s=NordlBrief.shipHour();
        title="Global ship reports";
        points=s?.points||[];
        when=s?"Observation hour · "+time(s.start):"";
        hero=fmt(points.length)+" reporting locations";
        note="One dot per reported location, rounded to 0.1°. These are hourly ship weather observations. Regions can overlap. Use Positions for recent vessel traffic.";
        links.push(["NOAA NDBC · Ship observations","https://www.ndbc.noaa.gov/ship_obs.php?time=3"]);
        if(s)for(const [name,y,x,dy,dx] of windows){
          const matches=points.filter(([lat,lon])=>Math.abs(lat-y)<=dy&&Math.abs((lon-x+540)%360-180)<=dx);
          rows.push({at:[y,x],name,show:fmt(matches.length),value:matches.length,matches,
            scale:Math.min(2.2,24/Math.max(dx,dy))});
        }
        rows.sort((a,b)=>b.value-a.value);
      }else if(layer==="ocean"){
        const s=NordlBrief.shipWeather();
        title="Ship weather reports";points=s?.cells||[];
        when=s?(Date.now()-s.through>2700000?"Last valid · ":"")+time(s.from).slice(0,-4)+" – "+time(s.through):"";
        hero=fmt(points.reduce((sum,p)=>sum+p[2],0))+" reports · "+fmt(points.length)+" cells";
        note="Each circle covers 2° × 2°. Ships may report repeatedly. Counts show weather observations, not live positions or unique vessels.";
        links.push(["Nordl analysis of NOAA NDBC","https://www.ndbc.noaa.gov/ship_obs.php?time=3"]);
      }else{
        const air=layer==="airports";
        title=air?"Major airports":"World ports";points=(air?ref.air:ref.ports)||[];
        when="Reference map · December 2026";hero=fmt(points.length)+(air?" airports":" ports");
        note=air?"Large airports with scheduled service. Labels show IATA codes.":"Selected port locations. Use Positions for current vessel reports.";
        if(air)links.push(["OurAirports","https://ourairports.com/data/"]);
      }
      if(layer!=="hour"&&points.length)for(const [name,y,x] of regions)rows.push({at:[y,x],name,show:"Explore",value:0});
    }
    if(kind==="metric")rows.sort((a,b)=>b.value-a.value);
    return {layer,camera,title,when,note,hero,kind,points,links,rows};
  }
  let scene,layer,view,signature,chosen=-1,pause,cycle=0,seaCycle=0,turned=false;
  const tv=()=>document.body.classList.contains("studio");
  function node(tag,parent,text){
    const el=document.createElement(tag);parent.append(el);if(text!=null)el.textContent=text;return el;
  }
  function select(id){
    layer=id;chosen=-1;signature=null;view=null;
    for(const b of $("mapModes").children)b.setAttribute("aria-pressed",String(b.dataset.mode===id));
    $("atlasPanel").hidden=id==="main";
    $("mapModes").parentNode.classList.toggle("alternate",id!=="main");
    if(id==="main"&&scene==="grid")$("sceneTitle").textContent="Electricity flows";
  }
  function enter(id,hold){
    scene=id;pause=hold;turned=false;
    const nav=$("mapModes");nav.replaceChildren();
    for(const [key,name] of Object.entries(modes[id])){
      const b=node("button",nav,name);b.type="button";b.dataset.mode=key;
      b.onclick=()=>{pause();select(key);NordlNetworks.refresh(true);};
    }
    const requested=new URLSearchParams(location.search).get("layer");
    select(!tv()&&Object.hasOwn(modes[id],requested)?requested:"main");
  }
  function refresh(){
    if(layer==="main")return false;
    const a=describe(layer),hash=JSON.stringify([layer,a.when,a.rows,a.hero,a.points[0],layer==="lanes"&&NordlBrief.investigations()?.checked]);
    if(hash===signature)return true;
    if(signature)chosen=-1;
    signature=hash;view=a;
    const item=a.rows[chosen];a.focused=!!item;a.selected=item;
    if(item){
      a.camera=[...item.at,item.scale||(a.kind==="metric"?Math.max(4,a.camera[2]):.99)];
      if(item.matches)a.points=item.matches;
    }
    const host=$("atlasPanel"),scroll=host.querySelector(".atlasRows")?.scrollTop||0;
    host.replaceChildren();
    $("sceneTitle").textContent=a.title;
    node("small",host,a.when||"Waiting for data");
    a.caption=!a.rows.length?"No current sample":item?item.name+" · "+item.show+(item.matches?" locations":""):a.hero||a.rows[0].name+" · "+a.rows[0].show;
    node("h2",host,a.caption);node("p",host,a.note);
    $("netLegend").textContent=a.title+(item?" · "+item.name:"")+(item?.matches?" · Gold marks ports":"");
    if(layer==="lanes"){
      const routes={
        Suez:"The canal connects the Mediterranean and Red Sea. Sailing around southern Africa adds distance on Europe–Asia journeys.",
        Malacca:"This strait links the Indian Ocean to the South China Sea via Singapore. It carries fuel and cargo to East Asian ports.",
        Panama:"Ships crossing the canal between the Atlantic and Pacific avoid sailing around South America.",
        "Cape of Good Hope":"The route around southern Africa links the Atlantic and Indian oceans. It is an alternative to the Suez Canal.",
        "North Atlantic":"This crossing connects eastern North America with northern Europe. Ships follow different paths depending on weather and destination.",
        "North Pacific":"This connection links East Asia with western North America. The curve follows the shape of the globe."
      };
      if(item&&Object.hasOwn(routes,item.name)){
        item.detail=routes[item.name];
        host.querySelector("p").textContent=item.detail;
      }
      const story=item?.report||(!item&&a.rows[0]?.report);
      if(story){
        host.querySelector("p").textContent=story.meaning+" Regional view only.";
        if(item)host.querySelector("h2").textContent=story.title;
      }else if(!item&&!a.rows.some(r=>r.report)&&!tv()){
        node("p",host,"No recent incident matched our news feeds. Coverage is incomplete.");
      }
    }
    const list=node("div",host);list.className="atlasRows";
    a.rows.slice(0,tv()?5:undefined).forEach((r,i)=>{
      const b=node("button",list);b.type="button";b.disabled=tv();
      b.setAttribute("aria-pressed",String(i===chosen));node("span",b,r.name);node("strong",b,r.show);
      if(r.detail&&(layer!=="lanes"||r.report))node("small",b,r.detail);
      b.style.setProperty("--amount",(a.rows[0].value?100*r.value/a.rows[0].value:0)+"%");
      b.onclick=()=>{pause();chosen=chosen===i?-1:i;signature=null;refresh();$("atlasPanel").querySelectorAll("button")[i].focus({preventScroll:true});};
    });
    list.scrollTop=scroll;
    const notices=layer==="lanes"&&!tv()&&NordlBrief.investigations();
    if(notices){
      const box=node("details",host);box.id="safetyNotes";
      node("summary",box,"UK accident investigations · "+notices.items.length+(notices.items.length===1?" update":" updates"));
      node("small",box,"Dates refer to publications, not incident times. UK MAIB · Open Government Licence v3.0");
      for(const row of notices.items){
        const a=node("a",box,new Date(row.t).toISOString().slice(0,10)+"   /   "+(row.type==="report"?"Investigation report":"Preliminary assessment")+" ↗");
        a.href=row.url;a.target="_blank";a.rel="noopener noreferrer";
      }
      const licence=node("a",box,"UK Open Government Licence ↗");
      licence.href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";
      licence.target="_blank";licence.rel="noopener noreferrer";
    }
    const sources=node("small",host);
    for(const [name,url] of a.links){
      if(sources.childNodes.length)sources.append(" · ");
      const link=node("a",sources,name);link.href=url;link.target="_blank";link.rel="noopener noreferrer";
    }
    return true;
  }
  function tour(ms){
    if(!tv()||scene==="air"||ms<10400||window.NordlVoice?.active)return;
    if(turned){
      if(!document.body.classList.contains("still")&&scene==="sea"&&layer==="hour"&&ms>=15200&&chosen<0&&view?.rows[0]?.value){
        chosen=0;signature=null;refresh();
      }
      return;
    }
    turned=true;
    const layers=["mix","usa","hydro","gas","plants"];
    const next=scene==="sea"?(maritime().length||seaCycle++%2?"lanes":NordlBrief.shipHour()?"hour":NordlBrief.shipWeather()?"ocean":"ports"):layers[cycle++%layers.length];
    if(describe(next).rows.length){select(next);refresh();}
  }
  const map=document.createElement("canvas");
  let cache;
  function paint(ctx,earth,w,h,k,project,dot,label,harbour){
    const port=harbour==="Bordeaux"?window.NordlTBM:window.NordlHarbours?.[harbour],alt=!!view;
    if(!alt&&!port)return false;
    const token=[alt?"world":harbour,earth.lat.toFixed(5),earth.lon.toFixed(5),earth.radius.toFixed(2),w,h,k].join("/");
    if(cache!==token){
      cache=token;map.width=ctx.canvas.width;map.height=ctx.canvas.height;
      const pen=map.getContext("2d");pen.scale(k,k);
      function lines(paths,color,width){
        pen.beginPath();pen.lineJoin="round";
        for(const path of paths){
          let last;
          for(const pt of path){
            const q=project(pt);
            if(q){
              if(last)pen.lineTo(...q);else pen.moveTo(...q);
            }
            last=q;
          }
        }
        pen.strokeStyle=color;pen.lineWidth=width;pen.stroke();
      }
      if(alt)lines(ref.coast||[],"#9fddff8c",.8);
      else{
        const wash=pen.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.68);
        wash.addColorStop(0,"#0e3952");wash.addColorStop(1,"#06182c");
        pen.fillStyle=wash;pen.fillRect(0,0,w,h);
        const mesh=[];
        const [y,x]=harbour==="Bordeaux"?[44.85,-.55]:harbour==="Boston"?[42.35,-70.97]:harbour==="Brisbane"?[-27.47,153.04]:[43.1,5.92];
        for(let i=-20;i<=20;i++){
          mesh.push([[y-.2,x+i/100],[y+.2,x+i/100]],[[y+i/100,x-.2],[y+i/100,x+.2]]);
        }
        lines(mesh,"#85c4ea24",.75);
        if(harbour==="Bordeaux")lines(port.river,"#65c6ea",2);
        else lines(port.river,"#146988",7);
        lines(port.shore,"#70d6e3",1.4);lines(port.pier,"#ffca75",1.15);
      }
    }
    ctx.drawImage(map,0,0,w,h);
    const inside=p=>p&&p[0]>=0&&p[0]<=w&&p[1]>=0&&p[1]<=h;
    if(!alt){
      for(const row of port.stops){
        const p=project(row);
        if(inside(p)){
          dot(...p,3.8,"#ffe5a7");label(row[2].replace(/ ferry (terminal|wharf)$/i,""),p[0],p[1]-16);
        }
      }
      return false;
    }
    const a=view;
    if(a.kind==="lanes"){
      const selected=a.rows[chosen];
      drawLanes(ctx,project,dot,label,w,h,corridors.findIndex(r=>r[0]===selected?.name));
      for(const r of a.rows.filter(x=>x.report)){
        const p=project(r.at);if(!inside(p))continue;
        dot(...p,19,"#ffab5545");dot(...p,6,"#ffad61");label("Report · "+r.name,p[0],p[1]+24,true);
      }
    }else if(a.kind==="metric"){
      const top=a.rows[0]?.value||1;
      const visible=[];
      for(const [i,r] of a.rows.entries()){
        const p=project(r.at);if(!inside(p))continue;
        const rad=4+9*Math.sqrt(Math.max(0,r.value/top));
        dot(...p,rad,i===chosen?"#ffd37e":"#4eeabc96");dot(...p,2,"#fff");
        if(i===chosen||i<12)visible.push([i,r,p,rad]);
      }
      visible.sort(([i],[j])=>Number(j===chosen)-Number(i===chosen));
      for(const [i,r,p,rad] of visible)label(r.code.slice(0,22)+" · "+r.show,p[0],p[1]-rad-10,i===chosen);
    }else{
      let names=0;const captions=[];
      for(const r of a.points){
        const p=project(r);if(!inside(p))continue;
        if(a.kind==="hour"){
          dot(...p,5,"#41e9ef33");dot(...p,2.1,"#69fff3");
        }else if(a.kind==="ocean"){
          const size=2+Math.min(14,Math.sqrt(r[2])*2);
          dot(...p,size,"#2ce4deb0");dot(...p,1.8,"#fff");
          if(names++<6)captions.push([r[2]+" · "+time(r[3]).slice(11),p[0],p[1]-size-10]);
        }else{
          dot(...p,2.4,a.kind==="airports"?"#87e2ff":"#ffce87");
          if(names++<(w<500?15:45))captions.push([r[2],p[0],p[1]-14]);
        }
      }
      if(a.kind==="hour"&&chosen>=0){
        for(const [lat,lon,name,rank] of ref.ports||[]){
          if(rank>2)break;
          const p=project([lat,lon]);if(!inside(p))continue;
          dot(...p,3.8,"#ffca73");label(name,p[0],p[1]-14);
        }
      }
      for(const caption of captions)label(...caption);
    }
    return true;
  }
  window.NordlAtlas={enter,refresh,paint,tour,get view(){return view;},leave(){view=null;}};
})();
