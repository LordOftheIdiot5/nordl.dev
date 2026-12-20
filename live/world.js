/* One camera with two sources. Web reporting stays outside fixed video output. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id), web=document.body.dataset.layout==="fluid";
  const regions={
    "Bosnia and Herzegovina":[44,18],"Zimbabwe":[-19,30],"Dominica":[15.4,-61.36],
    "Red Sea":[20,39],"Gulf of Aden":[12,48],"Black Sea":[43,34],"Gulf of Guinea":[2,4],"Arabian Sea":[15,65],
    "Persian Gulf":[27,52],"Strait of Hormuz":[26,56],"Strait of Malacca":[4,100],"Suez Canal":[30,32],
    "Panama Canal":[9,-80],"Baltic Sea":[57,19],"Mediterranean":[36,18],"South China Sea":[14,114],"Indian Ocean":[-9,77],
    "Oman":[21,57],"Haiti":[19,-72],"Yemen":[15,48],"European Union":[50.85,4.35],
    "Hong Kong":[22.32,114.17],"United Arab Emirates":[24,54],"Singapore":[1.35,103.82],
    "Belarus":[53,28],"Ukraine":[49,32],"Russia":[56,54],"Sudan":[15,30],"South Sudan":[7,30],
    "Nepal":[28,84],"Bangladesh":[24,90],"China":[35,104],"Zambia":[-14,28],"Botswana":[-22,24],"Israel":[31,35],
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
      const place=named || (names.length===1 ? names[0] : /^The British government /.test(r.title)?"United Kingdom":null);
      return {...r,old,key:r.citations[0].url,checked:s.retrievedAt,place,at:regions[place],
        recent:!old && r.addedAt && age(r.addedAt)>=0 && age(r.addedAt)<1};
    });
  }
  // Reporting can lead the web programme. Interruptions require two separate
  // approved newsrooms matching the same complete structured event, not just topic.
  const trusted = new Map(Object.entries({
    "thehill.com":"The Hill",
    "marketwatch.com":"MarketWatch",
    "financialtimes.com":"Financial Times",
    "kyivpost.com":"Kyiv Post",
    "abc.es":"ABC Spain",
    "20minutos.es":"20minutos",
    "efe.com":"EFE",
    "zeit.de":"DIE ZEIT",
    "theinformation.com":"The Information",
    "english.nv.ua":"NV",
    "themoscowtimes.com":"The Moscow Times",
    "irishtimes.com":"The Irish Times",
    "en.france24.com":"France 24 English","lavanguardia.com":"La Vanguardia","publico.es":"Diario Público",

    "theverge.com":"The Verge",
    "techcrunch.com":"TechCrunch",
    "arstechnica.com":"Ars Technica",
    "esa.int":"ESA",
    "space.com":"Space.com",
    "eldiario.es":"elDiario.es",
    "liberation.fr":"Lib\u00e9ration",
    "bfmtv.com":"BFMTV",
    "rfi.fr":"RFI",
    "spiegel.de":"DER SPIEGEL",

    "axios.com":"Axios",
    "semafor.com":"Semafor",
    "the-independent.com":"The Independent",
    "businessinsider.com":"Business Insider",
    "thestar.com":"Toronto Star",
    "latimes.com":"Los Angeles Times",
    "wsj.com":"The Wall Street Journal",
    "lemonde.fr":"Le Monde",
    "elpais.com":"El País",
    "franceinfo.fr":"franceinfo",

    "hongkongfp.com":"Hong Kong Free Press",
    "thenationalnews.com":"The National",
    "kyivindependent.com":"The Kyiv Independent",
    "globalnews.ca":"Global News",
    "rte.ie":"RTÉ",
    "politico.com":"POLITICO",
    "news.abc.net.au":"ABC Australia","thejournal.ie":"The Journal",
    "theglobeandmail.com":"The Globe and Mail","politico.eu":"POLITICO Europe",
    "thetimes.com":"The Times","apnews.com":"AP","reuters.com":"Reuters","bbc.com":"BBC","bbc.co.uk":"BBC",
    "afp.com":"AFP","cnn.com":"CNN","npr.org":"NPR","nrk.no":"NRK","euronews.com":"Euronews",
    "abcnews.go.com":"ABC News","cbsnews.com":"CBS News","nbcnews.com":"NBC News",
    "washingtonpost.com":"Washington Post","scmp.com":"SCMP","japantimes.co.jp":"Japan Times",
    "channelnewsasia.com":"CNA","independent.co.uk":"The Independent","straitstimes.com":"Straits Times",
    "cnbc.com":"CNBC","ft.com":"Financial Times","bloomberg.com":"Bloomberg",
    "cbc.ca":"CBC","abc.net.au":"ABC Australia","news.sky.com":"Sky News",
    "france24.com":"France 24","dw.com":"DW","theguardian.com":"The Guardian",
    "thehindu.com":"The Hindu","aljazeera.com":"Al Jazeera","nytimes.com":"New York Times"
  }));
  function direct(r){
    if(typeof r?.url!=="string")return false;
    const m=r.url.match(/^https:\/\/bsky\.app\/profile\/([a-z0-9.-]+)\/post\/[a-z2-7]{13}$/);
    return !!m&&trusted.get(m[1])===r.publisher;
  }
  const context={
    "Local government":"Changes in local budgets can affect the services residents use.",
    "Legislation":"A parliamentary vote is one stage. Check the effective date before relying on a change.",
    "Inflation":"A change in inflation measures how quickly prices are moving.",
    "Business":"The timing and terms of this change may affect customers or staff.",

    "Product announcement":"Dates and prices vary by market.",
    "Civilian impact":"Check regional updates for local conditions.",
    "Demonstrations":"Local authorities and operators can confirm whether travel is disrupted.",
    "Spaceflight":"Payload deployment needs separate confirmation.",

    "Court review":"The court accepted the case for review. Its decision is still pending.",
    "Prisoner exchange":"The scope of any further releases remains uncertain.",
    "Market session":"This is a snapshot of the trading session.",
    "Rates on hold":"The policy rate stays at its previous level.",
    "Budget":"Spending depends on when the budget takes effect.",
    "Severe weather":"The extent of damage and any local restrictions still need confirmation.",
    "Maritime":"The port authority can confirm any effect on vessel movements or berthing times.",
    "Justice":"A charge is an allegation. The court record establishes the latest stage of a case.",
    "Transport disruption":"Service changes and the timing of reopening need confirmation from the operator.",
    "Mine accident":"The operator and local authorities can confirm the extent of the disruption.",
    "Industrial fire":"The extent of damage and impact on nearby operations are still unclear.",
    "Elections":"An early vote shortens the campaign. The election authority can confirm the timetable.",
    "Trade":"The impact depends on which goods are covered, the tariff rates and when they take effect.",
    "Diplomacy":"An agreement can set a timetable for a pause. Its start time and implementation still need confirmation.",
    "Oil exports":"The impact on supply depends on the volumes involved, available stocks and alternative routes.",
    "Gas exports":"Storage levels and alternative suppliers can affect how much of the disruption reaches customers.",
    "Public health":"Emergency measures vary by region. Check the local health authority for current guidance.",
    "Rate decision":"A rate change can affect borrowing costs. The effect on households depends on how lenders respond.",
    "Air travel":"Check the airport or airline before travelling. The extent and duration of disruption can change.",
    "Public safety":"The scope and duration of the emergency may change. Follow the local authorities for guidance.",
    "Power outages":"The number of customers affected and the time to full restoration remain uncertain.",
    "Politics":"The next step depends on the responsibilities of the office and the local rules.",
    "Flooding":"Travel conditions can change quickly. The extent of the flooding is still uncertain.",
    "Wildfires":"Conditions can change. The affected area and any remaining restrictions need local confirmation."
  };
  function background(row){
    if(direct(row)&&typeof row.why==="string"&&row.why.length>=12&&row.why.length<=160)return row.why;
    const fact=row.summary||row.decision||"";
    if(row.topic==="Power outages"&&/restored|resumed/i.test(fact))
      return "Power can return in stages. Some homes may still be waiting for a local connection.";
    if(row.topic==="Rate decision"&&/basis points/i.test(fact))
      return "A quarter of a percentage point is 25 basis points. Lenders decide when their own rates change.";
    if(row.topic==="Air travel"&&/closed|shut|suspended/i.test(fact))
      return "Connecting flights can be affected beyond the closure area. Airlines may reroute services.";
    return context[row.topic];
  }
  // Conservative editorial families across direct posts and the index.
  const desksTogether=[
    ["POLITICO","POLITICO Europe","Business Insider"],
    ["The Wall Street Journal","MarketWatch","The Times"],
    ["France 24","France 24 English","RFI"],["NBC News","NBC Washington"]
  ];
  const family=p=>desksTogether.find(group=>group.includes(p))?.[0]||p;
  function newsroom(){
    const s=web && window.NordlBrief?.feeds["news-desk"];
    if(!s || s.status!=="ok" || !NordlBrief.meta["news-desk"]?.ok ||
       ![s.retrievedAt,s.observedAt].every(t=>age(t)>=0&&age(t)<.8))return [];
    if(s.fast&&age(s.retrievedAt)>125/3600)return [];
    const groups=new Map(),stories=[];
    const singles=new Set();
    // Keep the earliest available timestamp for repeat summaries. A later
    // article cannot make an old bulletin look like a fast new report.
    const ordered=s.data.items.slice().sort((a,b)=>a.indexed.localeCompare(b.indexed));
    for(const x of ordered){
      if(x.reportOnly===true && typeof x.summary==="string" && x.summary.length>8 && x.summary.length<=145 &&
          regions[x.area] && Object.hasOwn(context,x.topic) && age(x.indexed)>=0 && age(x.indexed)<.5 &&
          (direct(x)||trusted.get(new URL(x.url).hostname.replace(/^www\./,""))===x.publisher)){
        if(!singles.has(x.summary))stories.push({key:x.url,desk:true,corroborated:false,topic:x.topic,title:x.summary,
          place:x.area,at:regions[x.area],checked:s.retrievedAt,url:x.url,indexed:x.indexed,citations:[x],
          meaning:background(x),oneSource:true});
        singles.add(x.summary);
        continue;
      }
      if(x.reportOnly||!x.decision || !regions[x.area] || !Object.hasOwn(context,x.topic) || !(age(x.indexed)>=0&&age(x.indexed)<1))continue;
      const id=[x.area,x.topic,x.decision].join("|");
      if(!groups.has(id))groups.set(id,[]);
      const members=groups.get(id);
      if(!members.some(r=>family(r.publisher)===family(x.publisher)||r.url===x.url))members.push(x);
    }
    for(const [id,members] of groups){
      const first=members[0];
      const sources=members.filter(x=>age(x.indexed)<.5 &&
        (direct(x)||trusted.get(new URL(x.url).hostname.replace(/^www\./,""))===x.publisher));
      const related=[...groups.values()].filter(m=>m[0].area===first.area&&
        (m[0].topic===first.topic||["Rates on hold","Rate decision"].includes(m[0].topic)&&["Rates on hold","Rate decision"].includes(first.topic)));
      if(related.length!==1)continue;
      const corroborated=s.interrupt && age(s.observedAt)<.5 && age(s.retrievedAt)<.5 &&
        sources.length>=2;
      const citations=(corroborated?sources:members).slice(0,3);
      stories.push({key:id,desk:true,corroborated,topic:first.topic,title:first.decision,
        place:first.area,at:regions[first.area],checked:s.retrievedAt,url:citations[0].url,
        indexed:citations[0].indexed,citations,meaning:background(first)});
    }
    for(const story of stories){
      // Index timestamps measure discovery only. Use the earliest direct
      // post in the citations even if an index row is listed first.
      const times=story.citations.filter(direct).map(x=>x.indexed).sort();
      story.postedAt=times[0];
      // The first direct post starts timing. The latest confirmation can
      // trigger an interruption, never an old pair on a newly opened page.
      story.breaking=story.corroborated&&(!times.length||age(times.at(-1))<=2/60);
      story.status=story.breaking?"Breaking":story.corroborated?"Corroborated":"Reported";
    }
    // A syndicated summary and an original report should yield one reading.
    const unique=new Map();
    for(const story of stories){
      const key=[story.place,story.topic,story.title].join("|"),old=unique.get(key);
      if(!old||story.corroborated||(!old.corroborated&&story.indexed<old.indexed))unique.set(key,story);
    }
    return [...unique.values()].sort((a,b)=>Number(b.breaking)-Number(a.breaking)||b.indexed.localeCompare(a.indexed));
  }
  const shown=new Set();
  let lastStory=-Infinity;
  function nextBulletin(active){
    const current=newsroom().filter(r=>r.corroborated);
    if(active)return current.find(r=>r.key===active.id && r.title===active.item.title && r.meaning===active.item.meaning && r.citations.map(c=>c.url).join("|")===active.updated);
    if(Date.now()-lastStory<30000)return null;
    const item=current.find(r=>r.breaking&&!shown.has(r.key));
    if(!item)return null;
    shown.add(item.key);lastStory=Date.now();
    if(shown.size>128)shown.delete(shown.values().next().value);
    return {id:item.key,desk:true,lat:item.at[0],lon:item.at[1],place:item.place,
      updated:item.citations.map(c=>c.url).join("|"),item};
  }
  function deskCredit(host,refs){
    if(refs.every(direct)){host.append("Nordl · Original newsroom posts on ");link(host,"Bluesky","https://bsky.app/");return;}
    if(refs.some(direct))host.append("Direct newsroom posts + ");
    host.append("Nordl · Coverage indexed by ");link(host,"GDELT","https://www.gdeltproject.org/");
  }
  // Separate, dated regional context. No inferred connection to the cause
  // of the event or the performance of a particular company.
  function regional(item){
    const live=window.NordlLive,place=item?.place;
    if(!live||!place||item.old||item.path)return null;
    if(item.topic==="Maritime"||item.monitor?.theme==="shipping")return ["Commercial shipping","Compare ocean corridors and recent regional reports.","./?scene=sea&layer=lanes"];
    if(item.topic==="Civilian impact"||item.monitor?.theme==="people")return ["Humanitarian updates · OCHA","Check the latest regional situation reports on ReliefWeb.","https://reliefweb.int/"];
    if(item.monitor?.theme==="services"&&/power stations?|substations?/i.test(item.title))return ["Electricity","Explore available grid measurements.","./?scene=grid"];
    if(item.topic==="Spaceflight")return ["Space desk","Explore selected missions and calculated civilian orbits.","./?scene=launches"];
    if(item.topic==="Product announcement")return null;
    const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&age(d)>=0&&age(d)<=7*24;
    if(place==="Taiwan"&&/\b(?:TSMC|Taiwan Semiconductor)\b/i.test(item.title)){
      const sample=NordlBrief.taiwan(),c=sample?.prices.find(x=>x.code==="2330");
      if(c&&valid(sample.session))return ["Asia · FSC Securities and Futures Bureau / TWSE · "+sample.session,
        "TSMC closed at "+c.close.toLocaleString("en-GB")+" Taiwan dollars.","https://data.gov.tw/en/datasets/11549"];
    }
    if(place==="United States"&&/electricity|power grid|power outage/i.test(item.title)){
      const grid=live.data.usgrid,peak=grid?.authorities?.filter(x=>x.coreMarket&&Number.isFinite(x.peakDemandMW)&&x.peakDemandMW>0)
        .sort((a,b)=>b.peakDemandMW-a.peakDemandMW)[0];
      if(peak&&valid(grid.date))return ["North America · US EIA · "+grid.date+" · Preliminary",
        peak.code+" recorded a peak demand of "+peak.peakDemandMW.toLocaleString("en-GB")+" megawatts.",
        "./?scene=grid&layer=usa"];
    }
    if(/natural gas|gas storage|gas exports|gas imports/i.test(item.title)&&["Norway","Sweden","France","Germany","Italy","Spain","Netherlands","Ireland","Portugal","United Kingdom",
        "Poland","Belgium","Denmark","Finland","Greece","Hungary","Romania","Ukraine","Switzerland"].includes(place)){
      const eu=live.data.energy?.gasStorage?.countries?.find(x=>x.code==="EU");
      if(valid(eu?.date)&&Number.isFinite(eu.fullPct)&&eu.fullPct>=0&&eu.fullPct<=100)
        return ["Europe · GIE · "+eu.date,"EU gas storage was "+eu.fullPct.toFixed(1)+"% full.","./?scene=grid&layer=gas"];
    }
    return null;
  }
  function bulletin(item){
    $("reportLabel").textContent="Breaking · "+item.topic+" · "+item.citations.length+" newsrooms";
    $("reportPlace").textContent=item.title;
    NordlReports.measure($("reportPlace"),item);
    $("reportWhen").textContent=item.place+" · Regional view · "+(direct(item.citations[0])?"Posted ":"Indexed ")+utc(item.indexed);
    $("reportContext").textContent=item.meaning;
    const links=$("newsProof");links.replaceChildren();
    for(const ref of item.citations)link(links,ref.publisher+" ↗",ref.url);
    const credit=document.createElement("small");deskCredit(credit,item.citations);links.append(credit);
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
  // The index measures coverage. A topic link never asserts an event.
  function coverage(){
    const host=$("deskNow"), feed=window.NordlBrief?.feeds["news-desk"];
    const current=feed?.status==="ok" && NordlBrief.meta["news-desk"]?.ok &&
      [feed.observedAt,feed.retrievedAt].every(t=>age(t)>=0 && age(t)<.8);
    const rows=current?feed.data.items.filter(x=>!x.decision&&!x.summary&&age(x.indexed)>=0&&age(x.indexed)<1):[];
    const picks=[];
    for(const row of rows){
      if(!picks.some(p=>p.topic===row.topic || p.publisher===row.publisher))picks.push(row);
      if(picks.length===2)break;
    }
    const key=JSON.stringify(picks);
    if(host.dataset.key===key)return;
    host.dataset.key=key;host.replaceChildren();host.hidden=!picks.length;
    if(!picks.length)return;
    const label=document.createElement("small");
    label.append("Also in the news · ");
    if(picks.some(direct))label.append(picks.every(direct)?"Direct newsroom posts":"Direct posts + ");
    if(!picks.every(direct))link(label,"GDELT index","https://www.gdeltproject.org/");
    host.append(label);
    for(const r of picks)link(host,r.topic+" · "+r.area+" · "+r.publisher+(direct(r)?" · Posted ":" · Indexed ")+r.indexed.slice(11,16)+" UTC ↗",r.url);
  }
  let selected, lastLead="", mode=false, cursor=0, saved, lastKey, start, pagePaused;
  const query=new URLSearchParams(location.search);
  let signals=web&&query.get("monitor")==="signals"&&query.get("tv")!=="1";
  let risk=web&&query.get("monitor")==="risk";
  let monitor=web&&(risk||query.get("monitor")==="conflict"||signals),filter="all",railKey="",pin,points=[];
  const tv=()=>document.body.classList.contains("studio");
  const themes=window.NordlConflict?.themes;
  function switchView(active,watch=false,combined=false){
    risk=combined;
    signals=watch;
    pagePaused?.();
    monitor=active;mode=false;filter="all";pin=null;selected=null;lastKey=null;
    const url=new URL(location.href);
    if(active)url.searchParams.set("monitor",risk?"risk":watch?"signals":"conflict");
    else url.searchParams.delete("monitor");
    history.replaceState(null,"",url);
    display();
  }
  $("conflictToggle").onclick=()=>switchView(true);
  $("allNews").onclick=()=>switchView(false);
  function signalCard(r){
    $("focusTopic").textContent="Signal watch · "+r.monitor.subject;
    $("focusRegion").textContent=r.place||r.issuer||"Energy markets";
    $("focusDate").textContent=(r.issuer?r.issuer+" · ":"")+r.when;
    $("focusCopy").textContent=r.title;
    $("focusKey").textContent=r.at?"Regional context · "+r.place:"Global context";
    $("monitorContext").hidden=false;
    $("monitorContext").textContent=r.why;
    const host=$("signalChart");
    if(r.bars){
      const max=r.unit==="%"?100:Math.max(...r.bars.map(x=>x[1]),1);
      for(const [label,value] of r.bars){
        const line=document.createElement("div"),name=document.createElement("span"),track=document.createElement("i");
        name.textContent=label;
        track.style.setProperty("--fill",100*value/max+"%");
        const val=document.createElement("strong");
        val.textContent=value.toLocaleString("en-GB",{maximumFractionDigits:r.unit===" MW"?0:2})+r.unit;
        line.append(name,track,val);
        host.append(line);
      }
      host.hidden=false;
    }
    for(const [name,url] of r.sources){
      if(url.startsWith("./?")){
        const a=document.createElement("a");
        a.href=url;a.textContent=name+" →";$("focusLinks").append(a);
      }else link($("focusLinks"),name,url);
    }
    if(r.deskEvidence)deskCredit($("focusCredit"),r.deskEvidence.citations);
    if(r.monitor.theme==="reports")$("focusCredit").textContent="Nordl · Direct publisher posts on Bluesky";
    if(r.issuer==="European Commission")link($("focusCredit"),"© European Union · CC BY 4.0","https://creativecommons.org/licenses/by/4.0/");
    if(r.issuer==="UK FCDO")link($("focusCredit"),"UK public sector information · Open Government Licence v3.0","https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/");
  }
  $("riskToggle").onclick=()=>switchView(true,false,true);
  $("signalsToggle").onclick=()=>switchView(true,true);
  const activeRisk=items=>!tv()||items.length;
  function paintRail(items,r,watch,subset){
    const host=$("scene-world");host.classList.toggle("risk",risk);
    NordlRisk.render(risk&&web&&!tv()?r:null,subset,direct,risk&&web&&!tv()?window.NordlLive?.market?.():null);
    const reader=web&&!tv();
    $("monitorSwitch").hidden=!reader;
    $("monitorFeed").hidden=!(reader&&monitor);
    $("monitorTV").hidden=!reader||!monitor||signals;
    $("riskToggle").setAttribute("aria-pressed",String(risk));
    $("monitorTV").href=risk?"?tv=1&monitor=risk":"?tv=1&monitor=conflict";
    $("signalCoverage").hidden=!signals;
    $("conflictNote").hidden=signals;
    const note=risk?"Regional coverage · NASA Blue Marble. Colours identify topics. Counts are reports and measurements, not risk scores. Empty areas may lack coverage.":"Reports from the past three UTC dates. Circles show broad regions. Gaps in reporting do not indicate safety.";
    if($("conflictNote").textContent!==note)$("conflictNote").textContent=note;
    $("signalsToggle").setAttribute("aria-pressed",String(signals));
    if(watch){
      const text=watch.status+" · "+(watch.coverage.length?"Checked "+watch.coverage.join(", "):"Energy comparisons unavailable")+
        ". Signals flag changes for review. They do not predict attacks or establish a cause.";
      if($("signalCoverage").textContent!==text)$("signalCoverage").textContent=text;
    }
    $("scene-world").classList.toggle("monitor",monitor);
    if(web&&$("stage").dataset.scene==="world")$("sceneTitle").textContent=risk&&activeRisk(items)?"Global risk map":signals?"Early warnings":monitor&&(!tv()||items.length)?"Conflict monitor":"World in focus";
    $("allNews").setAttribute("aria-pressed",String(!monitor));
    $("conflictToggle").setAttribute("aria-pressed",String(monitor&&!signals&&!risk));
    if(!reader||!monitor){
      railKey="";
      $("monitorCount").textContent="";
      return;
    }
    const key=JSON.stringify([items.map(x=>[x.key,x.title,x.old,x.status,x.when,x.layer]),filter,signals,risk]);
    if(key!==railKey){
      railKey=key;
      const controls=$("monitorFilters"),rail=$("monitorList");
      const active=document.activeElement;
      const target=active?.dataset?.filter,was=active?.dataset?.item;
      controls.replaceChildren();rail.replaceChildren();
      $("monitorCount").textContent=risk?items.length+" items":signals?items.length+" to review":items.length+" report"+(items.length===1?"":"s")+" · Past 3 days";
      const categories=risk?NordlRisk.categories:signals?Object.fromEntries(Object.entries(NordlSignals.labels).map(([k,v])=>[k,[v]])):themes;
      for(const [id,[label]] of Object.entries({all:["All"],...categories})){
        const count=items.filter(x=>id==="all"||x.monitor.tags.includes(id)).length;
        if(!count&&id!=="all"&&id!==filter)continue;
        const b=document.createElement("button");
        b.type="button";b.dataset.filter=id;b.textContent=label+" "+count;
        b.setAttribute("aria-pressed",String(filter===id));
        if(risk&&id!=="all")b.style.setProperty("--dot",categories[id][1]);
        b.onclick=()=>{pagePaused();filter=id;pin=null;selected=null;display();};
        controls.append(b);
        if(id===target)b.focus({preventScroll:true});
      }
      for(const item of items){
        if(filter!=="all"&&!item.monitor.tags.includes(filter))continue;
        const b=document.createElement("button"),label=document.createElement("strong"),date=document.createElement("small"),title=document.createElement("span");
        b.type="button";b.dataset.item=item.key;b.dataset.kind=item.monitor.theme;
        label.textContent=item.place||item.issuer||item.monitor.subject;
        if(signals&&!item.place&&!item.issuer)label.textContent="Fuel prices";
        date.textContent=item.signal?(item.issuer?new Date(item.time).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}):item.monitor.subject):(item.old?"Retained · ":"")+(item.desk?item.indexed.slice(11,16)+" UTC":
          new Date(item.day).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}));
        title.textContent=item.title;
        b.append(label,date,title);
        b.onclick=()=>{
          pagePaused();pin=item.key;display();
          if(matchMedia("(max-width:1020px)").matches)$("monitorSwitch").scrollIntoView({block:"start"});
        };
        rail.append(b);if(item.key===was)b.focus({preventScroll:true});
      }
    }
    for(const b of $("monitorList").children)b.setAttribute("aria-pressed",String(b.dataset.item===r?.key));
  }
  function display(step=0,advance=false,follow=false){
    if(web)coverage();
    const desk=newsroom(),news=[...desk,...reports()], storms=tracks();
    const watch=signals||risk&&!tv()?NordlSignals.build(window.NordlLive,NordlBrief,desk,direct,family,regions):null;
    const conflicts=monitor&&!signals?NordlConflict.prepare(news,regions):[];
    const items=risk?NordlRisk.combine(conflicts,watch?.items||[]):watch?watch.items:conflicts;
    const subset=items.filter(x=>filter==="all"||x.monitor.tags.includes(filter));
    const active=monitor&&(!tv()||subset.length>0);
    const storm=!active&&!!storms.length&&(mode||!news.length);
    points=active?subset:[];
    const list=active?subset:storm?storms:news;
    const i=list.findIndex(r=>r.key===(pin||selected?.key));
    pin=null;
    if(document.body.classList.contains("studio")&&follow&&selected&&window.NordlVoice?.active){
      const same=list[i];
      if(same&&same.title===selected.title&&same.meaning===selected.meaning&&same.old===selected.old)return;
      window.NordlVoice.stop();
    }
    const lead=(!storm&&list[0]?.desk)?list[0].key:"";
    const newLead=lead&&lead!==lastLead;
    lastLead=lead;
    const index=newLead&&(advance||follow&&!step)?(cursor=1,0):((advance?cursor++:Math.max(0,i))+step+list.length)%(list.length||1);
    selected=list[index];
    const r=selected, links=$("focusLinks"), credit=$("focusCredit");
    paintRail(items,r,watch,subset);
    $("weatherStory").hidden=monitor||!news.length||!storms.length;
    $("weatherStory").textContent=storm?"World reports":"Storm tracks";
    $("weatherStory").setAttribute("aria-pressed",String(storm));
    $("focusControls").hidden=!web || !r;
    $("previousStory").disabled=$("nextStory").disabled=list.length<2;
    // The story can stay the same while a newer market or fuel file arrives.
    if(web)window.NordlLive?.storyEvidence?.($("storyEvidence"),r);
    const key=JSON.stringify([r,index,list.length,active,filter]);
    if(key===lastKey) return;
    lastKey=key; start=performance.now();
    links.replaceChildren();credit.replaceChildren();
    $("signalChart").hidden=true;
    $("signalChart").replaceChildren();
    const card=$("localRead"),related=web&&!signals&&!r?.signal&&regional(r);
    card.hidden=!related;
    if(related){
      card.href=related[2];
      card.textContent=related[0]+"  ↗  "+related[1];
    }
    $("focusCount").textContent=r?String(index+1).padStart(2,"0")+" / "+list.length:"";
    $("focusTopic").textContent=!r?"Earth":storm?"Storm track":(r.recent?"New report · ":"")+r.topic;
    $("focusRegion").textContent=!r?"Earth right now":storm?r.title:r.place||"World report";
    $("focusKey").textContent=!r?"Day and night · UTC":storm?"Observed path · NASA EONET":r.at?"Regional view · "+r.place:"Global view";
    $("focusKey").title=web&&r?.at&&!storm?"Generalized Natural Earth boundaries. The circle indicates a region only.":"";
    const m=r?.monitor;
    $("monitorContext").hidden=!m||tv()||(!m.unlinked&&r.desk);
    $("monitorContext").textContent=m?(m.unlinked?"Context only · No link to conflict established. ":"")+
      (m.military?"Delayed policy report. No current positions are shown. ":r.desk?"":m.caution):"";
    if(r?.signal)return signalCard(r);
    if(m){
      $("focusTopic").textContent=m.theme==="conflict"?"Conflict monitor":m.unlinked?"Context · "+m.subject:"Conflict monitor · "+m.subject;
      $("focusRegion").textContent=r.place||(m.military?"Policy decision":"Regional briefing");
      if(!r.at)$("focusKey").textContent="No location assigned";
    }
    if(risk&&m)$("focusTopic").textContent="Risk map · "+NordlRisk.categories[r.layer][0];
    if(!r&&active){
      $("focusTopic").textContent=risk?"Risk map":signals?"Signal watch":"Conflict monitor";
      $("focusRegion").textContent="No matching reports";
      $("focusDate").textContent=filter==="all"?"Waiting for eligible reports":"Choose All to see other categories";
      $("focusCopy").textContent=signals?"No eligible change is available in this view. The coverage list shows which comparisons could be checked.":"Coverage depends on the sources available. An empty view does not mean an area is safe.";
      $("focusKey").textContent="Global view";
      return;
    }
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
    if(r.desk){
      if(!m)$("focusTopic").textContent="NORDL  /  "+(r.corroborated?r.status:"Developing");
      $("focusDate").textContent=(r.corroborated?"Corroborated reports":"Single source")+(direct(r.citations[0])?" · Posted ":" · Indexed ")+utc(r.indexed);
      const title=document.createElement("strong");title.textContent=r.title;
      const explanation=document.createElement("span");explanation.textContent=r.meaning;
      const [lat,lon]=r.at||[0,0];
      $("wideRegion").style.setProperty("--region-x",100*(lon+180)/360+"%");
      $("wideRegion").style.setProperty("--region-y",100*(90-lat)/180+"%");
      const contextLabel=document.createElement("small");
      contextLabel.className="impact-label";
      contextLabel.textContent=/^(Civilian impact|Power outages|Transport disruption|Flooding|Wildfires)$/.test(r.topic)?"Community impact":"Why it matters";
      $("focusCopy").replaceChildren(title,contextLabel,explanation);
      NordlReports.measure(title,r);
      for(const c of r.citations)link(links,c.publisher+" ↗",c.url);
      deskCredit(credit,r.citations);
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
  // Give the viewer bearings without implying a location for an incident.
  // Cache the projected geometry at rest. Use the same camera as the globe.
  let cartography;
  const labels=Object.entries(regions).filter(([name])=>!["European Union","England","Scotland","Gaza","Hong Kong","Strait of Hormuz","Strait of Malacca","Suez Canal","Panama Canal"].includes(name));
  function regionalMap(ctx,earth,place,center,k){
    if(!web||!window.NordlLand||earth.opts.scale<.62)return;
    const {width:w,height:h}=ctx.canvas;
    const signature=[place,w,h,k,earth.lat.toFixed(2),earth.lon.toFixed(2),earth.radius.toFixed(1)].join("|");
    if(cartography?.signature!==signature){
      const path=new Path2D(),boxes=[],names=[];
      for(const line of NordlLand){
        let joined=false;
        for(const [lat,lon] of line){
          const p=earth.project(lat,lon);
          if(!p||p.z<.51){joined=false;continue;}
          if(joined)path.lineTo(p.x,p.y);else path.moveTo(p.x,p.y);
          joined=true;
        }
      }
      const font="600 "+(13*k)+"px system-ui";
      ctx.save();ctx.font=font;
      const candidates=labels.map(([name,pt])=>({name,p:earth.project(...pt)}))
        .filter(({name,p})=>p&&name!==place&&p.z>.64&&p.y>34*k&&p.y<h-55*k)
        .sort((a,b)=>b.p.z-a.p.z);
      for(const {name,p} of candidates){
        const half=ctx.measureText(name).width/2+10*k;
        if(p.x-half<14*k||p.x+half>w-14*k||
          Math.hypot(Math.max(0,Math.abs(p.x-center.x)-half),p.y-center.y)<earth.radius*.16+48*k||
          boxes.some(b=>Math.abs(p.x-b.x)<half+b.half+20*k&&Math.abs(p.y-b.y)<46*k))continue;
        boxes.push({...p,half});names.push({name,x:p.x,y:p.y});
        if(names.length>=(w/k>620?6:3))break;
      }
      ctx.restore();
      cartography={signature,path,names,font};
    }
    ctx.save();
    ctx.globalAlpha=Math.min(1,(earth.opts.scale-.62)*3);
    ctx.strokeStyle="#04101fa0";ctx.lineWidth=k*2;ctx.stroke(cartography.path);
    ctx.strokeStyle="#cbeaff99";ctx.lineWidth=k*.85;ctx.stroke(cartography.path);
    ctx.textAlign="center";ctx.font=cartography.font;ctx.lineJoin="round";
    ctx.fillStyle="#e0f0fb";ctx.strokeStyle="#031222c9";ctx.lineWidth=4*k;
    for(const {name,x,y} of cartography.names){ctx.strokeText(name,x,y);ctx.fillText(name,x,y);}
    ctx.restore();
  }
  function draw(earth,now,dt,still){
    if(!earth || earth.kind==="none")return;
    const f=still?1:1-Math.exp(-dt/440);
    const pos=selected?.at, [lat,lon]=pos||[18,earth.lon+(still?0:dt*.002)];
    earth.lon+=(((lon-earth.lon)%360+540)%360-180)*(pos?f:1);
    earth.lat+=(lat-earth.lat)*f;
    const studio=document.body.classList.contains("studio");
    const fly=(studio||selected?.desk)&&!still&&pos&&!selected.path;
    const t=fly?Math.max(0,Math.min(1,(performance.now()-start-700)/4000)):1;
    const zoom=fly ? .45+(selected.desk ? .82:.58)*t*t*(3-2*t):selected?.path ? .85:pos?(selected.desk ? .87:.65):.43;
    earth.opts.scale+=(zoom-earth.opts.scale)*f;
    earth.draw(now);
    if(trail.parentElement!==$("globeBox")) $("globeBox").append(trail);
    if(trail.width!==earth.canvas.width||trail.height!==earth.canvas.height) {
      trail.width=earth.canvas.width;trail.height=earth.canvas.height;
    }
    const ctx=trail.getContext("2d");
    ctx.clearRect(0,0,trail.width,trail.height);
    const path=selected?.path;
    if(!path){
      if(monitor){
        const marked=new Set();
        for(const row of points){
          if(!row.at||row.place===selected?.place||marked.has(row.place))continue;
          marked.add(row.place);
          const q=earth.project(...row.at);
          if(!q||q.z<.3)continue;
          const unit=earth.pxScale||1;
          ctx.beginPath();ctx.arc(q.x,q.y,Math.max(7*unit,.053*earth.radius),0,2*Math.PI);
          const tone=risk?NordlRisk.categories[row.layer][1]:"#ffbf5b";
          ctx.fillStyle=tone+"38";ctx.strokeStyle=tone+"da";ctx.lineWidth=1.5*unit;ctx.fill();ctx.stroke();
        }
      }
      if(!selected?.at) return;
      const p=earth.project(lat,lon);
      if (!p || p.z<.92) return;
      const k=earth.pxScale||1;
      regionalMap(ctx,earth,selected.place,p,k);
      // A broad region, never a precise event marker.
      const radius=earth.radius*(.135+(still?0:.014*Math.sin(performance.now()/820)));
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,Math.PI*2);
      ctx.fillStyle="#3ee4d825";ctx.fill();ctx.strokeStyle="#70f2e3be";ctx.lineWidth=k*1.5;ctx.stroke();
      if(studio||selected.desk){
        ctx.save();
        ctx.beginPath();
        const arc=still?0:(performance.now()-start)/4600;
        for(let i=0;i<4;i++){
          const a=arc+i*Math.PI/2,r=radius+8*k;
          ctx.moveTo(p.x+r*Math.cos(a),p.y+r*Math.sin(a));
          ctx.arc(p.x,p.y,r,a,a+.24);
        }
        ctx.strokeStyle="#affff2";ctx.lineWidth=2*k;ctx.stroke();ctx.restore();
      }
      const name=(selected.place||"")+"  ·  Region";
      ctx.font="bold "+(k*14)+"px system-ui";
      const width=ctx.measureText(name).width+22*k;
      const y=p.y+radius+26*k;
      if(width<trail.width-12*k&&y<trail.height-32*k){
        ctx.fillStyle="#041529ed";ctx.fillRect(p.x-width/2,y-14*k,width,28*k);
        ctx.fillStyle="#9ff9e7";ctx.textAlign="center";ctx.fillText(name,p.x,y+5*k);
      }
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
  // Dated reports stay separate from the timed breaking-news desk. Extract
  // only complete, explicit relationships. Never truncate a quote or a number.
  // Report only the explicit civilian consequence. An account of clashes or
  // damage to a site does not establish a service outage, cause or final toll.
  function impactBrief(text,area){
    if(!area||!text||text.length>430||/[?"“”]|\b(?:unconfirmed|could|without confirmation|not|never|may|would|old|ago|years?|yesterday|den(?:y|ied|ies)|claim(?:s|ed)?|if|reportedly|allegedly|drill|warning|rumour|according to|previously|retract\w*|correction|false|20\d\d)\b/i.test(text))return;
    const count="(?:at least |more than |over )?(?:[1-9][0-9,]*|one|two|three|four|five|six|seven|eight|nine|ten|dozens of|hundreds of|several|multiple)";
    const harm=new RegExp("^"+count+" (?:people|persons|civilians|protesters|residents) (?:are |were |have been )?killed and "+count+" (?:others |people )?(?:are |were |have been )?(?:injured|wounded) in clashes (?:between|in|during|near) ","i");
    if(harm.test(text)&&text.includes(area)&&new Set(text.match(places)).size===1)return ["Clashes in "+area+" have reportedly left people dead and injured.",
      "The reported figures are a snapshot. A final toll and the number needing hospital care remain unclear."];
    if(text.includes(area)&&new Set(text.match(places)).size===1&&/^(?:[A-Z][\p{L}'’-]* ){1,5}(?:attack|attacked|strike|struck) (?:a|one|two|three|several|\d+) (?:power stations?|power plants?|electricity substations?) in /u.test(text))
      return ["An attack on power infrastructure was reported in "+area+".",
        "It is unclear whether customers lost electricity. Other parts of the grid may still be supplying power."];
    if(/^(?:Unidentified drones|Drones|Missiles) (?:hit|attack|strike|struck) (?:a|one|two|three|several|\d+) (?:commercial|merchant|cargo) (?:ships?|vessels?) in the /i.test(text)&&
       ["Black Sea","Red Sea","Gulf of Aden","Persian Gulf","Arabian Sea","Indian Ocean"].includes(area)&&text.includes("in the "+area))
      return ["An attack on commercial shipping was reported in the "+area+".",
        "The report concerns individual vessels. It does not establish a closure of the shipping route."];
  }
  function briefing(r){
    const t=r.title;
    if(!t||r.old||age(r.day)<0||age(r.day)>48)return null;
    if(r.citations?.length&&r.place){
      const summary=impactBrief(t,r.place);
      if(summary){
        const date=new Date(r.day).toLocaleDateString("en-GB",{day:"numeric",month:"long",timeZone:"UTC"});
        return ["From "+date+". "+summary[0],summary[1]];
      }
    }
    const vote=t.match(/^The National Assembly of ([^,]{2,36}), [^,]+ region in ([^,]{2,43}), votes \d+[–-]\d+ (?:with [a-z\d]+ absten[ts]ions? )?to elect ([\p{L} .'-]{2,42}) as the new prime minister\b/u);
    if(vote)return [vote[1]+"’s assembly has elected "+vote[3]+" as prime minister.",
      "The vote settles who runs the region. Choosing the national government of "+vote[2]+" is a separate process."];
    const fee=t.match(/^The British government an{2,3}ounces that the £(\d{1,4}) television licence fee will be replaced with a universal £(\d{1,4}) levy on all households, whether they own a television or not\. The new fee, to be brought in from (\d{4}),/);
    if(fee&&+fee[1]>+fee[2])return ["Britain plans to replace its £"+fee[1]+" TV licence with a £"+fee[2]+" household levy in "+fee[3]+".",
      "That’s £"+(fee[1]-fee[2])+" less for those paying the full fee today. Households without a television would pay too."];
    const toll=t.match(/^The death toll from (a [^,]{4,80}),[^.]{0,80}\b(?:increases|rises) to ([a-z\d-]+) following (a [a-z -]+ search)\.$/);
    if(toll&&r.place)return ["In "+r.place+", the reported death toll from "+toll[1]+" has risen to "+toll[2]+".",
      "That’s the total reported after "+toll[3]+", including deaths counted earlier."];
    if(t.length>170||!/[.!?]$/.test(t)||r.topic==="Armed conflicts and attacks")return null;
    if(/\b(?:suspends?|suspended|suspending) (?:all )?(?:passenger )?(?:flights|ferry services|rail services|train services)\b/i.test(t)&&!/\b(?:may|could|might|plans?|not|never|if|unless|expected|proposes?)\b/i.test(t))
      return [t,"For passengers, the next update to watch is when the operator confirms services can resume."];
    if(/\b(?:power outages?|power cuts?|without electricity)\b/i.test(t)&&/\b(?:homes|customers|households)\b/i.test(t))
      return [t,"The number of homes or accounts affected can differ from the number of people without power."];
    if(/\bvote to elect \d+ members\b/i.test(t))return [t,"Voters are choosing representatives. The result is still to be reported in this briefing."];
    if(/\bbringing the death toll\b/.test(t))return [t,"The total includes the deaths just reported."];
    return [t,""];
  }
  function story(){
    if(!selected||selected.path||selected.old||selected.signal)return null;
    if(selected.desk)return [selected.status+"  /  "+selected.citations[0].publisher,selected.title,selected];
    if(selected.monitor?.military)return ["Policy briefing  /  "+selected.day,selected.title,null,"This is a policy decision. Implementation needs separate confirmation."];
    if(risk&&selected.monitor&&!selected.desk){
      const blurb=impactBrief(selected.title,selected.place),flow=NordlRisk.context(selected);
      if(blurb&&flow){
        const date=new Date(selected.day).toLocaleDateString("en-GB",{day:"numeric",month:"long",timeZone:"UTC"});
        return [flow[1]+"  /  "+selected.citations[0].publisher+"  /  "+selected.day,"From "+date+". "+blurb[0],null,flow[2]];
      }
    }
    if(selected.monitor&&!selected.desk){
      const blurb=impactBrief(selected.title,selected.place);
      const intro="From "+new Date(selected.day).toLocaleDateString("en-GB",{day:"numeric",month:"long",timeZone:"UTC"})+". ";
      const spot=selected.place?" in "+selected.place:"";
      const header=selected.monitor.subject+"  /  "+selected.citations[0].publisher+"  /  "+selected.day;
      if(blurb)return [header,intro+blurb[0],null,blurb[1]];
      return [header,intro+selected.monitor.subject+" briefing"+spot+".",null,selected.monitor.caution];
    }
    const pair=briefing(selected);
    if(!pair){
      // A short dated introduction for the regional graphic. Do not speak
      // unreviewed casualty figures or infer a new development.
      if(!selected.place||!selected.day||age(selected.day)<0||age(selected.day)>48||!selected.citations?.length)return null;
      const date=new Date(selected.day).toLocaleDateString("en-GB",{day:"numeric",month:"long",timeZone:"UTC"});
      return ["World briefing  /  "+selected.day, "Our focus is "+selected.place+".", null,
        "This report is from "+date+". The map shows the wider region."];
    }
    return ["World briefing  /  "+selected.citations[0].publisher+"  /  "+selected.day,pair[0],null,pair[1]];
  }
  window.NordlWorld={locationFor:place=>Object.hasOwn(regions,place)?regions[place]:null,tracks,regional,briefing,story,direct,enter,leave,draw,display,reports,newsroom,nextBulletin,bulletin};
})();

/* Nothing connects to YouTube until the viewer chooses a player. */
(() => {
  if(document.body.dataset.layout!=="fluid") return;
  const $=id=>document.getElementById(id), panel=$("channels");
  const channels=[
    ["France 24 English","HvZt-nh9sGg"],["Sky News","53SxFKpbKDE"],
    ["NASA · Earth views","1NnJYU17ulc"],["NASA · Space station","zY-ep8L9KGQ"]
  ];
  let resume=false,armed=null,chosen=null;
  const dock=document.createElement("aside");
  dock.id="liveWindow";dock.hidden=true;
  const closeDock=()=>{dock.hidden=true;dock.replaceChildren();};
  function embed(name,id){
    const player=document.createElement("iframe");
    player.src="https://www.youtube-nocookie.com/embed/"+id;
    player.title=name;player.referrerPolicy="strict-origin-when-cross-origin";
    player.allow="encrypted-media; picture-in-picture; fullscreen";player.allowFullscreen=true;
    return player;
  }
  $("armCoverage").onchange=()=>{
    armed=$("armCoverage").checked?chosen:null;
  };
  function open(){
    closeDock();
    $("autoChannel").hidden=!armed;
    $("armCoverage").checked=!!armed;
    if(armed){
      chosen=armed;
      $("autoChannel").lastChild.textContent=" Load "+armed[0]+" on the next confirmed news map alert. YouTube will receive connection details. Playback stays manual.";
    }
    const fromReport=$("stage").dataset.scene==="report";
    resume=$("pause").getAttribute("aria-label")==="Pause rotation";
    if(resume) $("pause").click();
    const m=NordlLaunches.mission,space=!fromReport&&$("stage").dataset.scene==="launches";
    const offer=$("coverageOffer");offer.replaceChildren();
    const link=(name,url)=>{
      const a=document.createElement("a");a.target="_blank";a.rel="noopener noreferrer";a.href=url;a.textContent=name+" ↗";offer.append(a);
    };
    if(space&&m){
      offer.append(m.name+" · "+(m.launched?"Archive. ":"Schedule subject to change. "));
      link("NASA live schedule","https://www.nasa.gov/live/");
      if(m.provider==="SpaceX"){offer.append(" · ");link("SpaceX launches","https://www.spacex.com/launches/");}
      offer.append(" · Station cameras below are separate from launch coverage.");
      const cast=NordlLaunches.coverage();
      if(cast){
        const b=document.createElement("button");
        b.className="watchQuote";b.type="button";b.textContent=cast.label+" · Load NASA player";
        b.onclick=()=>{
          if(!NordlLaunches.coverage()){b.disabled=true;return;}
          for(const x of $("channelChoice").children)x.setAttribute("aria-pressed","false");
          $("autoChannel").hidden=true;
          $("videoWindow").replaceChildren(embed(cast.label,cast.id));
          const link=$("videoOriginal");link.href="https://www.youtube.com/watch?v="+cast.id;
          link.textContent="Open NASA coverage on YouTube ↗";link.hidden=false;
          if($("theme").getAttribute("aria-pressed")==="true")$("theme").click();
        };
        offer.append(b);
      }
    }else{
      offer.append("World coverage · These channels set their own running order. They may be covering a different story.");
    }
    for(const [i,b] of [...$("channelChoice").children].entries())b.style.order=String(space?(i+2)%4:i);
    panel.showModal();
  }
  if(!document.body.classList.contains("obs")&&new URLSearchParams(location.search).get("tv")!=="1"){
    const offer=document.createElement("button");
    offer.type="button";offer.className="watchQuote";offer.textContent="News channels ↗";
    offer.setAttribute("aria-haspopup","dialog");offer.onclick=open;
    $("focusControls").append(offer);
    const related=offer.cloneNode(true);
    related.id="reportCoverage";related.textContent="Open news coverage ↗";
    related.onclick=open;
    $("reportReturn").before(related);
    $("programme").after(dock);
    window.NordlCoverage={
      confirmed(){
        if(!armed||document.hidden||panel.open||!dock.hidden||!document.querySelector("#scene-report.on.news-report"))return;
        const [name,id]=armed;
        armed=null;
        const note=document.createElement("div"),close=document.createElement("button");
        note.textContent=name+" · Independent programming. Coverage of this story is unconfirmed.";
        close.type="button";close.textContent="Close ×";close.onclick=closeDock;
        note.append(close);
        dock.replaceChildren(note,embed(name,id));dock.hidden=false;
        if($("theme").getAttribute("aria-pressed")==="true")$("theme").click();
      }
    };
  }
  $("orbitalCast").onclick=open;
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
      chosen=[name,id];
      $("autoChannel").lastChild.textContent=" Load "+name+" on the next confirmed news map alert. YouTube will receive connection details. Playback stays manual.";
      if(armed?.[1]!==id)armed=null;
      $("autoChannel").hidden=channels.findIndex(c=>c[1]===id)>1||!window.NordlCoverage;
      $("armCoverage").checked=armed?.[1]===id;
      const player=embed(name,id);
      $("videoWindow").replaceChildren(player);
      const link=$("videoOriginal");
      link.href="https://www.youtube.com/watch?v="+id;
      link.textContent="Open "+name+" on YouTube ↗";link.hidden=false;
      if($("theme").getAttribute("aria-pressed")==="true") $("theme").click();
    };
    $("channelChoice").append(b);
  }
})();
