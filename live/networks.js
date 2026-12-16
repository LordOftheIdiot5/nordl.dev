/* Live network overlays use the same projection and clock as Earth.
   Routes and directional arrows are diagrams, never interpolated vehicle positions. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const airports={
    OSL:[60.2,11.1,"Oslo"],BGO:[60.29,5.22,"Bergen"],SVG:[58.88,5.64,"Stavanger"],TRD:[63.46,10.92,"Trondheim"],
    CPH:[55.62,12.65,"Copenhagen"],ARN:[59.65,17.92,"Stockholm"],HEL:[60.32,24.96,"Helsinki"],
    TOS:[69.68,18.92,"Tromsø"],EVE:[68.49,16.68,"Evenes"],BOO:[67.27,14.37,"Bodø"],ALF:[69.98,23.37,"Alta"],
    AES:[62.56,6.12,"Ålesund"],KRS:[58.2,8.09,"Kristiansand"],KSU:[63.11,7.83,"Kristiansund"],HAU:[59.35,5.21,"Haugesund"],
    MOL:[62.74,7.26,"Molde"],FDE:[61.39,5.76,"Førde"],HOV:[62.18,6.07,"Ørsta"],RRS:[62.58,11.34,"Røros"],
    SDN:[61.83,6.11,"Sandane"],SRP:[59.79,5.34,"Stord"],LYR:[78.24,15.47,"Longyearbyen"],KKN:[69.72,29.89,"Kirkenes"],
    AMS:[52.31,4.76,"Amsterdam"],FRA:[50.04,8.56,"Frankfurt"],MUC:[48.35,11.79,"Munich"],BER:[52.37,13.5,"Berlin"],
    GDN:[54.38,18.47,"Gdańsk"],WAW:[52.17,20.97,"Warsaw"],DUB:[53.42,-6.27,"Dublin"],KEF:[63.99,-22.61,"Keflavík"],
    LHR:[51.47,-.46,"London Heathrow"],LGW:[51.15,-.19,"London Gatwick"],MAN:[53.35,-2.27,"Manchester"],
    CDG:[49.01,2.55,"Paris"],AGP:[36.68,-4.5,"Málaga"],ALC:[38.28,-.56,"Alicante"],LPA:[27.93,-15.39,"Gran Canaria"],
    PRN:[42.57,21.03,"Pristina"],IST:[41.27,28.75,"Istanbul"],DOH:[25.27,51.61,"Doha"],BKK:[13.69,100.75,"Bangkok"],
    BRU:[50.9,4.48,"Brussels"],VIE:[48.11,16.57,"Vienna"],ZRH:[47.46,8.55,"Zurich"],LIS:[38.77,-9.13,"Lisbon"],
    BCN:[41.3,2.08,"Barcelona"],FCO:[41.8,12.25,"Rome"],MAD:[40.47,-3.56,"Madrid"],DXB:[25.25,55.36,"Dubai"],
    JFK:[40.64,-73.78,"New York"],EWR:[40.69,-74.17,"Newark"],RIX:[56.92,23.97,"Riga"],TLL:[59.41,24.83,"Tallinn"]
  };
  const zones={NO1:[60.4,10.7],NO2:[58.8,7.2],NO3:[63.2,10.4],NO4:[68.2,17.1],NO5:[60.7,5.8],
    SE1:[66.5,22],SE2:[63.2,16.6],SE3:[59.2,15.4],SE4:[56.45,14.3],FI:[62.3,25],DK1:[56.3,9.2],
    DK2:[55.5,12],EE:[58.7,25.5],LV:[56.9,24.4],LT:[55.4,23.9],DE:[53.5,10],PL:[53.5,18.5],NL:[52.5,5.4],GB:[55,-2],EN:[55,-2]};
  const countries={NO:"Norway",SE:"Sweden",DK:"Denmark",FI:"Finland",EE:"Estonia",LV:"Latvia",LT:"Lithuania"};
  const targets={grid:[60.8,14,2.95],air:[59,11,1.91],sea:[62.4,24.8,6.3]};
  const palette={grid:"#5df6c6",air:"#7dcfff",sea:"#ffbe64"};
  const fmt=n=>n.toLocaleString("en-GB"), stamp=t=>new Date(t).toISOString().slice(0,16).replace("T"," ")+" UTC";
  const elapsed=t=>(Date.now()-Date.parse(t))/60000;
  const canvas=document.createElement("canvas"),outline=document.createElement("canvas");
  let lastOutline;
  canvas.id="netOverlay";canvas.setAttribute("aria-hidden","true");
  let scene,saved,focus,hold,points=[],prev,expired=true;
  function source(label,url){
    const a=document.createElement("a");
    a.href=url; a.textContent=label; a.target="_blank";a.rel="noopener noreferrer";$("netSource").append(a);
  }
  function powerCard(gb){
    $("gbPower").hidden=!gb;
    if(!gb)return;
    const {mix,actual,forecast,from,to,retained}=gb;
    $("gbInterval").textContent=(retained?"Last valid · ":"")+from.slice(0,10)+" · "+from.slice(11,16)+"–"+to.slice(11,16)+" UTC";
    $("gbInterval").classList.toggle("warning",retained);
    const rows=[["Wind",mix.wind],["Gas",mix.gas],["Nuclear",mix.nuclear],["Solar",mix.solar],["Imports",mix.imports],
      ["Other fuels",mix.coal+mix.biomass+mix.hydro+mix.other]].sort((a,b)=>b[1]-a[1]);
    $("gbBars").replaceChildren();
    for(const [label,pct] of rows){
      const row=document.createElement("div"),value=document.createElement("strong");
      row.style.setProperty("--share",pct+"%");
      row.append(label);value.textContent=pct.toFixed(1)+"%";row.append(value);$("gbBars").append(row);
    }
    $("gbIntensity").textContent="Estimated "+actual+" gCO₂/kWh · Forecast "+forecast+" gCO₂/kWh";
  }
  function board(list,air){
    const host=$("areaBoard");
    host.hidden=!list.length;
    const groups=list.slice().sort((a,b)=>b[1]-a[1]).slice(0,air?4:list.length);
    const hash=JSON.stringify([scene,groups,filter]);
    if(host.dataset.hash===hash)return;
    host.dataset.hash=hash;host.replaceChildren();
    if(!groups.length)return;
    const h=document.createElement("small");
    h.textContent=air?"Regional samples · Up to 140 per area":"Ship reports by area";
    host.append(h);
    for(const [name,n] of groups){
      const row=document.createElement("button"),count=document.createElement("strong");
      row.type="button";row.dataset.region=name;
      if(document.body.classList.contains("studio")){row.disabled=true;row.classList.toggle("featured",name===spot);}
      row.setAttribute("aria-pressed",String(filter===name));
      row.style.setProperty("--share",100*n/groups[0][1]+"%");
      row.append(name);count.textContent=fmt(n);row.append(count);
      row.onclick=()=>{$("mapArea").value=filter===name?"":name;$("mapArea").onchange();};
      host.append(row);
    }
  }
  function change(i){
    hold();
    focus=focus===i?null:i;
    refresh(true);
  }
  function refresh(force=false){
    if(!scene)return;
    if(NordlAtlas.refresh()){prev=null;return;}
    const grid=scene==="grid", air=scene==="air",key=air?"oslo-flights":"baltic-ships";
    const brief=window.NordlBrief, live=window.NordlLive;
    const data=grid?live?.data.energy?.grid:brief?.feeds[key];
    const aircraft=air?brief?.liveAir():null;
    const all=scene==="sea"?brief?.liveShips()||[]:air?aircraft?.points||[]:[];
    const area=p=>air?p[4]:p[3]===13?"Bordeaux":p[3]===12?"Boston":p[3]===11?"Toulon":p[3]===10?"Brisbane":p[3]===9?"Norway":"Baltic";
    const areas=air?aircraft?.regions||[]:all.length?[...new Set(all.map(area))].map(a=>[a,all.filter(p=>area(p)===a).length]):[];
    if(!areas.some(a=>a[0]===filter))filter="";
    const reports=filter?all.filter(p=>area(p)===filter):all;
    const globalAir=air&&!!aircraft?.regions;
    const tbm=scene==="sea"&&reports.some(p=>p[3]===13);
    const mass=scene==="sea"&&reports.some(p=>p[3]===12);
    const france=scene==="sea"&&reports.some(p=>p[3]===11);
    const australia=scene==="sea"&&reports.some(p=>p[3]===10);
    const baltic=scene==="sea"&&reports.some(p=>p[3]>=6&&p[3]<=8);
    const norwegian=reports.some(p=>!air&&p[3]===9);
    const positionKey=reports.slice(0,2).map(p=>p.join(",")).join(";");
    const current=reports.length>0;
    const date=current?new Date(reports[0][2]).toISOString():grid?data?.checkedAt:data?.observedAt;
    expired=!(grid?live?.meta.energy?.ok:brief?.meta[key]?.ok && data?.status==="ok") ||
      !(elapsed(date)>=-1 && elapsed(date)<=(grid?90:45));
    if(current)expired=false;
    const gb=grid&&brief?.gbGrid?.();
    const signature=[scene,filter,JSON.stringify(gb),JSON.stringify(areas),positionKey,date,expired,data?.retrievedAt,reports.length,reports.at(-1)?.[2]].join("/");
    if(prev===signature&&!force)return;
    if(prev!==signature)focus=null;
    prev=signature;
    $("netRows").replaceChildren();$("netSource").replaceChildren();
    const picker=$("mapArea");
    picker.parentNode.hidden=!areas.length;
    const choices=JSON.stringify(areas);
    if(picker.dataset.list!==choices){
      picker.dataset.list=choices;
      picker.replaceChildren(new Option("All areas · "+fmt(all.length),""));
      for(const [name,n] of areas)picker.add(new Option(name+" · "+fmt(n),name));
    }
    picker.value=filter;
    board(areas,air);
    powerCard(gb);
    points=[];
    const rows=data?.data?.items||[];
    let total=0,stat="",detail="";
    if (grid) {
      for (const x of data?.flows||[]){
        if(!zones[x.from]||!zones[x.to]||!Number.isFinite(x.mw)||x.mw<=0)continue;
        points.push({a:zones[x.from],b:zones[x.to],name:x.from+" → "+x.to,from:x.from,to:x.to,value:x.mw});
      }
      points.sort((a,b)=>b.value-a.value);
      stat=points[0]?fmt(points[0].value)+" MW":"";
      detail=points[0]?"Largest mapped flow · "+points[0].name:"";
      source("Statnett · System overview ↗","https://www.statnett.no/en/for-stakeholders-in-the-power-industry/data-from-the-power-system");
    } else if(air&&current){
      for(const [lat,lon,time,heading,zone] of reports){
        points.push({a:[lat,lon],name:zone||aircraft.model,note:stamp(time)+" · "+lat+"°, "+lon+"°",value:1,heading,kind:1});
      }
      stat=fmt(points.length)+" flights";
      if(globalAir){
        detail=filter?filter+" · 500 km sample":areas.length+" regions reporting · Airline sample";
        source("Data: FlyItalyADSB","https://flyitalyadsb.com/");
        $("netSource").append(" · Filtered and rounded by Nordl · ");
        source("CC BY-SA 4.0","https://creativecommons.org/licenses/by-sa/4.0/");
      }else{
      detail=aircraft.model+" · Airline sample worldwide";
      source("Contains information from ADS-B.lol","https://www.adsb.lol/");
      $("netSource").append(" · Rounded positions · ");
      source("ODbL 1.0","https://opendatacommons.org/licenses/odbl/1-0/");
      $("netSource").append(" · ");
      source("Aircraft snapshot","https://nordl-live-desk.gauchovidar.workers.dev/v1/live");
      }
    } else if(air){
      for (const x of rows){
        const b=airports[x.airport];
        if(!b) continue;
        const value=x.arrivals+x.departures;total+=value;
        points.push({a:airports.OSL,b,name:b[2],from:"OSL",to:x.airport,value,
          note:x.arrivals+" to Oslo · "+x.departures+" from Oslo"});
      }
      stat=fmt(total)+" flights";
      detail=points.length+" mapped routes · Oslo Airport";
      source("Flight data from Avinor.","https://www.avinor.no/");
    } else {
      for(const [lat,lon,time,kind] of reports){
        const name={6:"Passenger",7:"Cargo",8:"Tanker",9:"Norway ferry",10:"Brisbane ferry",11:"Toulon ferry",12:"Boston ferry",13:"Bordeaux ferry"}[kind];
        points.push({a:[lat,lon],name,area:area([lat,lon,time,kind]),note:stamp(time)+" · "+Math.abs(lat)+"° "+(lat<0?"S":"N")+" · "+Math.abs(lon)+"° "+(lon<0?"W":"E"),value:1,kind});
      }
      for (const x of current?[]:rows){
        const area=x.lat>63.5?"Bothnian Bay":x.lat>=61?"Bothnian Sea":x.lon>=23?"Gulf of Finland":"Archipelago Sea";
        points.push({a:[x.lat,x.lon],name:area,note:x.lat+"° N · "+x.lon+"° E",value:x.count});
        total+=x.count;
      }
      stat=fmt(total)+" vessels"; detail=points.length+" groups · Finnish waters and nearby seas";
      if(current){
        stat=fmt(reports.length)+(reports.length===1?" ship":" ships");
        detail=[["Passenger",6],["Cargo",7],["Tanker",8],["Norway",9],["Brisbane",10],["Toulon",11],["Boston",12],["Bordeaux",13]].map(([name,id])=>[name,points.filter(p=>p.kind===id).length]).filter(([,n])=>n).map(([name,n])=>name+" "+n).join(" · ");
      }
      if(tbm){
        source("Bordeaux Métropole · TBM · Routes and stops 16 Dec 2026","https://transport.data.gouv.fr/datasets/offres-de-services-bus-tram-et-scolaire-au-format-gtfs-netex-gtfs-rt-siri-lite");
        $("netSource").append(" · Licence Ouverte · Rounded · "+stamp(reports.find(p=>p[3]===13)[2]));
        if(mass||france||australia)$("netSource").append(" · ");
      }
      if(mass)source("Boston · MassDOT · Rounded","https://www.mass.gov/doc/developers-license-agreement-11132009/download");
      if(france){
        if(mass)$("netSource").append(" · ");
        source("Toulon · Réseau Mistral / Métropole TPM","https://transport.data.gouv.fr/datasets/reseau-de-transport-urbain-de-la-metropole-toulon-provence-mediterranee");
        $("netSource").append(" · Licence Ouverte 2.0 · Rounded · "+stamp(reports.find(p=>p[3]===11)[2]));
      }
      if(australia){
        if(france||mass)$("netSource").append(" · ");
        source("Translink Queensland · Rounded positions","https://translink.com.au/about-translink/open-data");
        $("netSource").append(" · ");
        source("CC BY 4.0","https://creativecommons.org/licenses/by/4.0/");
      }
      if(baltic||!current){
        if(australia||france||mass||tbm)$("netSource").append(" · ");
        source("Fintraffic / digitraffic.fi","https://www.digitraffic.fi/en/marine-traffic/");
        $("netSource").append(current?" · Filtered AIS · ":" · Grouped AIS · ");
        source("CC BY 4.0","https://creativecommons.org/licenses/by/4.0/");
      }
      if(norwegian){
        if(australia||baltic||france||mass||tbm)$("netSource").append(" · ");
        $("netSource").append("Rounded ferry data from Entur AS under ");
        source("NLOD 2.0","https://data.norge.no/nlod/en/2.0");
      }
      if(australia||france||mass||tbm){
        $("netSource").append(" · ");
        source("© OpenStreetMap contributors","https://www.openstreetmap.org/copyright");
        $("netSource").append(" · ");
        source("Harbour extracts · ODbL 1.0","./harbours.js");
      }
      $("netSource").append(" · As provided. Not for navigation.");
    }
    centres=areas.flatMap(([name])=>{
      const group=points.filter(p=>air?p.kind===1&&p.name===name:p.area===name);
      if(!group.length)return [];
      const mean=i=>group.reduce((sum,p)=>sum+p.a[i],0)/group.length;
      return [{name,n:group.length,at:[mean(0),mean(1)],zoom:({Bordeaux:790,Boston:145,Brisbane:269,Toulon:520,Norway:2.9,Baltic:4.5})[name]||4.5}];
    }).sort((a,b)=>b.n-a.n);
    const picked=points[focus];
    $("netStat").textContent=points.length?(picked&&current?picked.name:picked?fmt(picked.value)+(grid?" MW":air?" flights":" vessels"):stat):"Unavailable";
    $("netDetail").textContent=picked&&current?picked.note:picked?picked.name+(picked.note?" · "+picked.note:""):detail;
    $("netDate").textContent=date?(current?"Latest position · ":expired?"Last snapshot · ":"Checked · ")+stamp(date):"Waiting for a valid observation";
    $("netDate").classList.toggle("warning",expired);
    $("netLegend").textContent=grid?"Direction and MW · Zone centres":air?"Timetable routes · No aircraft positions":"15 min sample · Groups of 3 or more";
    $("netExplain").textContent=grid?"Arrows show electricity moving between zones. Select a route to isolate it.":air?
      "Scheduled arrivals and departures from 3 hours before to 5 hours after the check. Cancelled flights excluded.":
      "Circle size shows the number of vessels reporting in each grid cell. Locations are approximate.";
    if(scene==="air")$("sceneTitle").textContent=current?"Aircraft positions":"Oslo flight routes";
    if(scene==="sea")$("sceneTitle").textContent=filter?filter+" shipping":australia||france||mass||tbm?"Ship positions":norwegian?"Nordic shipping":"Baltic shipping";
    if(current&&globalAir){
      $("netLegend").textContent="Airline positions · FlyItalyADSB · CC BY-SA 4.0";
      $("netExplain").textContent="Airborne reports under five minutes old. Each sample covers up to 500 km around a city. Select an area to zoom in.";
    }else if(australia||france||mass||tbm){
      $("netLegend").textContent=filter==="Bordeaux"?"TBM routes · Ferry positions":filter?filter+" ferries":areas.map(x=>x[0]).sort().join(" · ");
      $("netExplain").textContent="Positions under five minutes old. Select an area to zoom in. Routes outside these regions are not covered.";
    }else if(current&&air){
      $("netLegend").textContent="Aircraft · "+aircraft.model+" · ADS-B.lol · ODbL 1.0";
      $("netExplain").textContent="Reported within five minutes. Each sample covers one aircraft type. Select a flight to locate its last report.";
    }else if(current&&norwegian){
      $("netLegend").textContent=baltic?"Baltic AIS · Norwegian ferries":"Norwegian ferries";
      $("netExplain").textContent="Positions received within five minutes. Choose a vessel to zoom in. The selection clears when the sample changes.";
    }else if(current){
      $("netLegend").textContent="Passenger · Cargo · Tanker  /  Baltic AIS";
      $("netExplain").textContent="Positions reported within five minutes around Finland. Choose a ship to locate it.";
    }
    if(document.body.classList.contains("studio")){
      $("netExplain").textContent=grid?"Arrows indicate the direction of electricity flow. Locations represent bidding zones.":
        current?(air?"Airborne reports from the last five minutes. Dense areas are grouped.":"Selected civil traffic reported within five minutes. Coverage varies by region."):$("netExplain").textContent;
    }
    points.slice(0,600).forEach((p,i)=>{
      const b=document.createElement("button"),n=document.createElement("span"),v=document.createElement("strong");
      b.type="button";b.setAttribute("aria-pressed",String(focus===i));
      n.textContent=p.name;v.textContent=current?"Locate":fmt(p.value)+(grid?" MW":""); b.append(n,v);
      if(p.note){const note=document.createElement("small");note.textContent=p.note;b.append(note);}
      b.onclick=()=>{const top=$("netRows").scrollTop;change(i);$("netRows").scrollTop=top;$("netRows").children[i]?.focus({preventScroll:true});};
      $("netRows").append(b);
    });
    const mix=$("netMix");mix.replaceChildren();mix.hidden=!grid;
    if(grid && data?.byCountry){
      for(const [iso,name] of Object.entries(countries)){
        const c=data.byCountry[iso];
        if(!c || !Number.isFinite(c.consumption))continue;
        const gen=["wind","hydro","nuclear","thermal","other"].reduce((a,k)=>a+(Number.isFinite(c[k])?c[k]:0),0);
        const text=document.createElement("span"); text.textContent=name+" · "+fmt(gen)+" / "+fmt(c.consumption);mix.append(text);
      }
      if(mix.children.length)mix.prepend("Generation / demand · MW");
    }
  }
  function draw(earth,now,dt,still,elapsedMs=0){
    if(!earth||earth.kind==="none")return;
    const jets=scene==="air"&&points[0]?.kind===1;
    const west=scene==="sea"&&points.some(p=>p.kind===9);
    const studio=document.body.classList.contains("studio");
    const offshore=scene==="sea"&&points.some(p=>p.kind>=10);
    if(studio&&centres.length&&!still&&!window.NordlVoice?.active){
      const step=Math.floor((elapsedMs-2200)/8000);
      if(step!==tourStep){
        tourStep=step;
        const tour=scene==="sea"?[...centres].sort((a,b)=>a.name.localeCompare(b.name)):centres;
        spot=step<0?null:tour[(step+(scene==="sea"?seaVisit:0))%tour.length]?.name;
        for(const row of $("areaBoard").querySelectorAll("button"))row.classList.toggle("featured",row.dataset.region===spot);
      }
    }
    const here=centres.find(c=>c.name===(filter||spot))||(!jets&&centres.length===1?centres[0]:null);
    NordlAtlas.tour(elapsedMs);
    const alt=NordlAtlas.view;
    const selected=alt?.camera||(here?[...here.at,here.zoom]:null);
    const [lat,lon,zoom]=selected||(offshore?[28,68,.46]:jets?[28,still?10:(+now/360)%360-180,.46]:west?[63,16,3.6]:targets[scene]);
    const f=still?1:1-Math.exp(-dt/(studio?720:290));
    const picked=!alt&&points[focus],dist=picked&&picked.b?Math.hypot(picked.b[0]-lat,(picked.b[1]-lon)*.67):0;
    const centre=picked?.kind?picked.a:[lat,lon];
    const dy=centre[0]-earth.lat,dx=((centre[1]-earth.lon)%360+540)%360-180;
    const goal=picked?.kind?(jets?8:picked.kind===10?370:picked.kind===11?620:picked.kind===12?305:picked.kind===13?910:22):Math.min(zoom,dist?24/dist:zoom);
    const pan=goal>40||earth.opts.scale>40?1-(1-f)**3:f;
    earth.lat+=dy*pan;earth.lon+=dx*pan;
    const limit=still?goal:Math.min(goal,22/(Math.hypot(dy,dx)||.00001));
    earth.opts.scale+=(limit-earth.opts.scale)*(goal<40&&earth.opts.scale>40?pan:f);
    earth.draw(now);
    if(canvas.parentElement!==$("globeBox"))$("globeBox").append(canvas);
    const k=earth.pxScale||1,w=earth.canvas.width/k,h=earth.canvas.height/k;
    if(canvas.width!==earth.canvas.width||canvas.height!==earth.canvas.height){canvas.width=earth.canvas.width;canvas.height=earth.canvas.height;}
    const ctx=canvas.getContext("2d");ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,w,h);
    ctx.fillStyle="#04132452";ctx.fillRect(0,0,w,h);
    const project=a=>{const p=earth.project(...a.slice(0,2));return p&&[p.x/k,p.y/k];};
    // Re-project simplified regional outlines only while the camera moves.
    const view=[w,h,k,earth.lat.toFixed(2),earth.lon.toFixed(2),earth.radius.toFixed(1)].join("/");
    if(!alt&&!jets&&!offshore&&window.NordlNorth && view!==lastOutline){
      lastOutline=view;
      outline.width=canvas.width;outline.height=canvas.height;
      const brush=outline.getContext("2d");brush.scale(k,k);
      for(const [idx,lines] of NordlNorth.entries()){
        brush.strokeStyle=idx?"#99bad672":"#9ddaff9e";brush.lineWidth=idx ? .7 : 1;
        brush.setLineDash(idx?[3,4]:[]);brush.beginPath();
        for(const line of lines){
          let first=true;
          for(const xy of line){
            const p=project(xy);
            if(!p){first=true;continue;}
            if(first)brush.moveTo(...p);else brush.lineTo(...p);
            first=false;
          }
        }
        brush.stroke();
      }
    }
    if(!alt&&!jets&&!offshore&&outline.width)ctx.drawImage(outline,0,0,w,h);
    const color=palette[scene],labels=new Map(),boxes=[];
    const dot=(x,y,r,c)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();};
    const label=(t,x,y,always=false)=>{
      ctx.font="bold "+(w<480?11:14)+"px system-ui";
      const tw=ctx.measureText(t).width+12;
      if(x<0||x>w||y<0||y>h)return;
      x=Math.max(tw/2,Math.min(w-tw/2,x));y=Math.max(12,Math.min(h-12,y));
      if(!always&&boxes.some(b=>Math.abs(x-b[0])<(tw+b[2])/2+4 && Math.abs(y-b[1])<25))return;
      boxes.push([x,y,tw]);ctx.fillStyle="#041528ec";ctx.fillRect(x-tw/2,y-11,tw,22);
      ctx.fillStyle="white";ctx.textAlign="center";ctx.fillText(t,x,y+5);
    };
    const harbour=earth.opts.scale>65&&!alt?(picked?.area||here?.name):null;
    if(NordlAtlas.paint(ctx,earth,w,h,k,project,dot,label,harbour))return;
    const occupied=new Set();
    for(const p of [...points].reverse()){
      if(studio&&here&&(jets?p.name:p.area)!==here.name)continue;
      const a=project(p.a);
      if(!a)continue;
      ctx.globalAlpha=picked && p!==picked ? .22 : 1;
      if(p.kind===1){
        const cell=Math.floor(a[0]/16)+Math.floor(a[1]/16)*10000;
        if(p!==picked&&occupied.has(cell))continue;
        occupied.add(cell);
        plane(ctx,...a,p.heading,p===picked);continue;
      }
      if(p.kind){
        dot(...a,picked===p?7:3.2,({6:"#6ce3ed",7:"#ffc364",8:"#fb9384",9:"#ae9dff",10:"#6feeb3",11:"#ff99ce",12:"#ff946a",13:"#58f4cc"})[p.kind]);
        ctx.strokeStyle=picked===p?"#fff":"#061b34";ctx.lineWidth=picked===p?2:1;ctx.stroke();
        continue;
      }
      if(!p.b){
        const r=Math.max(5,Math.sqrt(p.value)*(w<480?2:3.2));
        dot(...a,r,color+"50");ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke();dot(...a,3,"white");
        continue;
      }
      const b=project(p.b);if(!b)continue;
      const [x,y]=a,[dx,dy]=[b[0]-x,b[1]-y];
      const curve=scene==="air" ? .14 : .035;
      const path=t=>[x+t*dx-4*curve*t*(1-t)*dy,y+t*dy+4*curve*t*(1-t)*dx];
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+dx/2-2*curve*dy,y+dy/2+2*curve*dx,...b);
      ctx.strokeStyle=color+"b5";ctx.lineWidth=scene==="air"?1.5:Math.min(7,1+Math.sqrt(p.value)/14);ctx.stroke();
      if(scene==="grid"){
        const t=(still||expired) ? .56 : .15+.7*((performance.now()/3200)%1);
        const q=path(t),d=path(t+.01);
        ctx.save();ctx.translate(...q);ctx.rotate(Math.atan2(d[1]-q[1],d[0]-q[0]));
        ctx.beginPath();ctx.moveTo(7,0);ctx.lineTo(-5,-5);ctx.lineTo(-5,5);ctx.closePath();ctx.fillStyle="white";ctx.fill();ctx.restore();
      }
      if(!picked||p===picked){labels.set(p.from,a);labels.set(p.to,b);}
      dot(...a,3,color);dot(...b,3,color);
    }
    ctx.globalAlpha=1;
    if(centres.length){
      for(const c of centres){
        if(here&&here!==c||picked)continue;
        const p=project(c.at);
        if(p)label(c.name+"  ·  "+fmt(c.n),p[0],p[1]-(here?Math.min(h*.29,124):17));
      }
    }
    if(scene==="sea"){
      for(const [name,lat,lon] of [["Bordeaux",44.838,-.578],["La Seyne",43.101,5.879],["Saint-Mandrier",43.079,5.926],["Brisbane",-27.47,153.03],["Norway",62,8],["Finland",62.9,25.8],["Sweden",61.5,16.5],["Helsinki",60.35,25.5],["Tallinn",59.25,24.8],["Turku",60.7,22.2],["Oulu",65.15,25.7]]){
        const p=project([lat,lon]);if(p)label(name,p[0],p[1]-12);
      }
      for(const p of picked?[picked]:points.slice(0,6)){
        const a=project(p.a);if(a&&(!p.kind||picked))label(p.kind?p.name:String(p.value),...a);
      }
    }else{
      if(scene==="air"&&labels.has("OSL")){
        const [x,y]=labels.get("OSL");label("Oslo",x,y-17);labels.delete("OSL");
      }
      for(const [name,[x,y]] of [...labels].reverse())label(name,x,y-15);
    }
  }
  // Place observed positions with the same camera as the Earth shader.
  // One symbol per screen cell at world scale. No extrapolation or tracks.
  let seaVisit=-1,filter="",centres=[],spot=null,tourStep=-1;
  $("mapArea").onchange=()=>{
    hold();focus=null;filter=$("mapArea").value;refresh(true);
    if(innerWidth<800)$("globeBox").scrollIntoView({block:"center"});
  };
  let worldSample=0,worldShips=[],worldAir=[],model="";
  const layer=document.createElement("canvas");
  layer.id="trafficLayer";layer.setAttribute("aria-hidden","true");
  const jet=new Path2D("M0 -8 Q1 -8 1 -6 L1 -1 7 3 7 4 1 2 1 5 3 7 3 8 0 7 -3 8 -3 7 -1 5 -1 2 -7 4 -7 3 -1 -1 -1 -6 Q-1 -8 0 -8");
  function plane(ctx,x,y,heading,selected){
    ctx.save();ctx.translate(x,y);
    ctx.fillStyle=selected?"white":"#73e9ff";ctx.strokeStyle="#041628";ctx.lineWidth=1.15;
    if(heading===-1){ctx.beginPath();ctx.arc(0,0,3.5,0,Math.PI*2);ctx.fill();ctx.stroke();}
    else{
      ctx.rotate(heading*Math.PI/180);
      if(selected)ctx.scale(1.65,1.65);
      ctx.fill(jet);ctx.stroke(jet);
    }
    ctx.restore();
  }
  function overview(earth,now){
    if(!earth||earth.kind==="none")return;
    if(!layer.parentNode)$("earthFx").after(layer);
    if(+now-worldSample>=1000||+now<worldSample){
      worldSample=+now;
      worldShips=NordlBrief.liveShips();
      const air=NordlBrief.liveAir();
      worldAir=air.points;model=air.model;
      $("airCount").textContent=worldAir.length?fmt(worldAir.length)+(air.regions?" flights":" "+model+" flights"):"Flight routes";
      $("shipCount").textContent=worldShips.length?fmt(worldShips.length)+" ships":"Shipping";
      $("trafficAge").textContent=worldAir.length||worldShips.length?"Reports under 5 min · Dense areas grouped":"No fresh positions";
      $("flightCredit").hidden=!worldAir.length||!!air.regions;
      $("regionalCredit").hidden=!air.regions;
      const port=worldShips.find(p=>p[3]===11);
      $("portCredit").hidden=!port;
      if(port)$("portTime").textContent=stamp(port[2]);
      const tbm=worldShips.find(p=>p[3]===13);
      $("tbmCredit").hidden=!tbm;
      if(tbm)$("tbmTime").textContent=stamp(tbm[2]);
      $("bostonCredit").hidden=!worldShips.some(p=>p[3]===12);
      $("ferryCredit").hidden=!worldShips.some(p=>p[3]===10);
      $("shipCredit").hidden=!worldShips.some(p=>p[3]<=8);
      $("norwayCredit").hidden=!worldShips.some(p=>p[3]===9);
    }
    if(layer.width!==earth.canvas.width||layer.height!==earth.canvas.height){
      layer.width=earth.canvas.width;layer.height=earth.canvas.height;
    }
    const k=earth.pxScale||1,ctx=layer.getContext("2d");
    ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,layer.width/k,layer.height/k);
    const cells=new Set();
    for(const group of [worldAir,worldShips]){
      cells.clear();
      const jets=group===worldAir,step=jets?19:6;
      for(const [lat,lon,t,kind] of group){
        if(+now-t>=300000)continue;
        const p=earth.project(lat,lon);
        if(!p||p.z<.10)continue;
        const x=p.x/k,y=p.y/k,key=Math.floor(x/step)+Math.floor(y/step)*10000;
        if(cells.has(key))continue;
        cells.add(key);
        if(jets)plane(ctx,x,y,kind,false);
        else{
          ctx.beginPath();ctx.arc(x,y,2.7,0,Math.PI*2);ctx.fillStyle="#ffd27d";ctx.fill();
          ctx.strokeStyle="#331b09";ctx.lineWidth=.85;ctx.stroke();
        }
      }
      layer.dataset[jets?"air":"ships"]=String(cells.size);
    }
  }
  window.NordlNetworks={overview,
    enter(id,earth,pause){
      if(id==="sea")seaVisit++;
      NordlAtlas.enter(id,pause);
      scene=id;prev=null;spot=null;tourStep=-1;filter="";focus=null;hold=pause;
      if(earth)saved=[earth.lat,earth.lon,earth.opts.scale];
      refresh();
    },
    leave(earth){
      if(scene&&saved&&earth)[earth.lat,earth.lon,earth.opts.scale]=saved;
      NordlAtlas.leave();scene=null;canvas.remove();
    },
    draw,refresh
  };
})();