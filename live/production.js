/* This overlay has an explicit programme allowlist. It never copies the
   website ticker, newsroom, station tracks, third-party players or audio. */
(() => {
  "use strict";
  const q=new URLSearchParams(location.search);
  if(q.get("obs")!=="1"||q.get("production")!=="1")return;
  const $=id=>document.getElementById(id);
  const host=document.createElement("section");
  host.id="onAir4";
  host.innerHTML='<div class="ident"><b>NORDL <i>LIVE</i></b><span id="pgDesk"></span><time id="pgClock"></time></div>'+
    '<div id="pgStory"></div><div class="strap"><b id="pgLine"></b><div id="pgCredit"></div></div>';
  $("stage").append(host);
  document.body.classList.add("production");
  const names={earth:"Planet Earth",energy:"Power",markets:"European equities",commodities:"Oil markets",launches:"Spaceflight"};
  const node=(type,txt)=>{const n=document.createElement(type);n.textContent=txt;return n;};
  const fixed=(n,d=1)=>n.toFixed(d);
  const date=t=>new Date(t).toISOString().slice(0,16).replace("T"," ")+" UTC";
  let prior="",lastGrid,grid;
  // Overlay on the existing fixed stage. No web-only data enters this mode.
  const bulletin=q.get("bulletin")==="1";
  const audio=bulletin?q.get("audio"):"";
  let edition=-1,earthPass=0,sceneTime=-1,focus=null;
  const utcHour=()=>Math.floor(Date.now()/3600000);
  const wantsVoice=audio==="voice"||audio==="both";
  if(bulletin){
    const tag=node("small","");
    tag.id="pgEdition";
    host.append(tag);
    const indicator=node("span","");
    indicator.id="pgAudio";
    host.append(indicator);
    const updateAudio=()=>{
      const active=id=>$(id).getAttribute("aria-pressed")==="true";
      indicator.textContent=[active("narrate")?"AI narration":"",active("theme")?"Nordl music":""].filter(Boolean).join("   /   ");
    };
    const observer=new MutationObserver(updateAudio);
    for(const id of ["narrate","theme"])observer.observe($(id),{attributes:true,attributeFilter:["aria-pressed"]});
    if(["voice","music","both"].includes(audio)){
      // One explicit interaction unlocks browser audio. Clicking again mutes.
      $("stage").addEventListener("click",event=>{
        if(!event.isTrusted||event.target.closest("button"))return;
        const theme=$("theme"),voice=$("narrate");
        const stop=[theme,voice].some(b=>b.getAttribute("aria-pressed")==="true");
        for(const [button,wanted] of [[voice,wantsVoice],[theme,audio!=="voice"]]){
          if(wanted&&!button.hidden&&!button.disabled&&
             (button.getAttribute("aria-pressed")==="true")===stop)button.click();
        }
      });
    }
  }
  function editionStory(){
    const quake=window.NordlReports?.reviewed().find(r=>r.mag>=5&&Date.now()-Date.parse(r.time)<12*3600000&&
      r.place.length<=60&&!/\S{23}/.test(r.place));
    const sw=window.NordlLayers;
    const wind=sw?.feeds["space-weather"]?.sections?.solarWind;
    const sample=wind?.data?.latest;
    const current=t=>Date.now()-Date.parse(t)>=0&&Date.now()-Date.parse(t)<=30*60000;
    const available=sw?.meta["space-weather"]?.ok&&wind?.status==="ok"&&
      [wind.observedAt,wind.retrievedAt,sample?.time].every(current)&&
      Number.isFinite(sample?.speedKms)&&sample.speedKms>0&&sample.speedKms<4000;
    const imagery="   /   Historical Earth imagery from NASA";
    if(quake&&(!available||earthPass%2===1)){
      focus=quake;
      return ["Reviewed   /   "+date(quake.time),"M "+fixed(quake.mag),quake.place,
        "Magnitude measures the earthquake’s size. Local shaking can vary.",
        "USGS Earthquake Hazards Program"+imagery];
    }
    if(available)return ["Solar wind   /   "+date(sample.time),Math.round(sample.speedKms)+" km/s","Particles flowing from the Sun",
      "Speed alone cannot predict a geomagnetic storm.","NOAA Space Weather Prediction Center"+imagery];
  }
  function spoken(id,view){
    if(!view)return "";
    const [label,value,detail,line]=view;
    const day=label.match(/\d{4}-\d\d-\d\d/)?.[0];
    const when=day?"On "+new Date(day).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})+", ":"";
    if(id==="earth"){
      if(focus)return when+"the U.S. Geological Survey recorded a magnitude "+fixed(focus.mag)+" earthquake. "+detail+". "+line;
      if(label.startsWith("Solar wind"))return "NOAA measured the solar wind at "+parseInt(value,10)+" kilometres per second. "+line;
      return "";
    }
    if(id==="markets")return when+"the average change at the Cboe Europe close was "+value.replace("+","plus ").replace("-","minus ")+". "+line+".";
    if(id==="energy")return when+"Finland generated "+value+" of the electricity it used in this measurement period.";
    if(id==="commodities")return when+"Brent crude was "+value.slice(1)+" US dollars a barrel.";
    if(id==="launches")return (label.startsWith("Archive")?"From the archive. ":"Mission preview. ")+value+". "+
      line.replace(/\s+·\s+Launch archive$/,"").replace(/\s+·\s+/,". ")+".";
    return "";
  }
  function story(id,data,meta,market,finView){
    if(id==="earth"){
      const update=bulletin&&editionStory();
      if(update)return update;
      return ["Solar position","Day and night",$("sunLine").textContent,
        $("sunNote").textContent,"Nordl solar calculation   /   NASA Blue Marble & Black Marble   ·   Historical imagery"];
    }
    if(id==="launches"){
      const m=window.NordlLaunches?.mission;
      if(!m||m.dynamic||m.source||!m.url?.match(/^https:\/\/(?:science|www)\.nasa\.gov\//))return;
      return [m.launched?"Archive   /   "+m.launched.slice(0,10):"Mission plan   /   "+m.reviewed,
        m.name,m.provider+"  ·  "+m.vehicle+"  /  "+m.region,
        m.summary+"   ·   "+(m.target||"Launch archive"),"NASA   /   Mission facts   ·   NASA Blue Marble & Black Marble   /   Historical imagery"];
    }
    if(id==="markets"){
      const m=market();
      if(!m?.companies.length||!Number.isFinite(m.mean)||!(Date.parse(m.date)<=Date.now()))return;
      const n=m.companies.length,up=m.companies.filter(c=>c.changePct>0).length,down=m.companies.filter(c=>c.changePct<0).length;
      return [(m.retained?"Retained close":"Session close")+"   /   "+m.date,(m.mean>0?"+":"")+fixed(m.mean,2)+"%","Average move across "+n+" listings",
        up+" rose and "+down+" fell against their previous available close",
        "Cboe Europe   /   CEUX end of day   ·   Nordl sample   ·   Previous trading dates vary",
        [["Rising",up],["Unchanged",n-up-down],["Falling",down]]];
    }
    if(id==="energy"){
      const inputs=[data.fingrid2,data.fingrid,meta.fingrid2?.ok,meta.fingrid?.ok];
      if(!lastGrid||inputs.some((v,i)=>v!==lastGrid[i])){grid=finView();lastGrid=inputs;}
      if(!grid?.pair||!(grid.paired<=Date.now()))return;
      const prod=grid.pair.get("192"),use=grid.pair.get("193");
      if(!(prod>=0&&use>0))return;
      return [(grid.retained||Date.now()-grid.paired>5400000?"Last valid":"Finland")+"   /   "+date(grid.paired),
        fixed(100*prod/use)+"%","Finland’s generation as a share of demand",
        "Power output and demand measured over the same three minutes",
        "Fingrid open data   /   CC BY 4.0   ·   Converted to gigawatts and compared by Nordl",
        [["Generation",prod/1000],["Consumption",use/1000]]," GW"];
    }
    if(id==="commodities"){
      const pair=["eia:RBRTE","eia:RWTC"].map(k=>data.econ?.series?.find(s=>s.key===k));
      if(!pair.every(s=>s?.unit==="USD/barrel"&&Number.isFinite(s.value)&&s.value>0&&Date.parse(s.period)<=Date.now()))return;
      const [a,b]=pair,same=a.period===b.period;
      return [(meta.econ?.ok?"Spot price":"Retained price")+"   /   "+a.period,
        "$"+fixed(a.value,2),"Brent crude per barrel",
        same?"Brent and West Texas Intermediate   ·   US dollars per barrel":"Different observation dates   ·   US dollars per barrel",
        "US Energy Information Administration   /   Daily crude oil spot prices",
        [["Brent   /   "+a.period,a.value],["WTI   /   "+b.period,b.value]]," $"];
    }
  }
  window.NordlProgramme=(id,started,paused,remaining,...args)=>{
    $("pgClock").textContent=new Date().toISOString().slice(11,19)+" UTC";
    const entered=sceneTime!==started;
    if(entered){
      if(bulletin&&sceneTime>=0&&window.NordlVoice?.active)NordlVoice.stop();
      sceneTime=started;
      if(id==="earth")earthPass++;
    }
    if(bulletin){
      if(id==="earth")edition=utcHour();
      const editionDate=new Date(edition*3600000);
      $("pgEdition").textContent=edition<0?"Nordl  /  Bulletin":editionDate.toISOString().slice(11,13)+"00 UTC   /   Bulletin";
    }
    const previous=focus;
    focus=null;
    let view;
    try{view=story(id,...args);}catch{view=null;}
    const key=JSON.stringify([id,view]);
    if(wantsVoice){
      // Corrections supersede an active script. An ordinary clock tick
      // does not restart a sentence or clear the post-speech hold.
      if(key!==prior&&window.NordlVoice?.active&&!entered){
        if(previous||!view)NordlVoice.stop();
        else {focus=previous;return;}
      }
    }
    const narrate=()=>{
      if(wantsVoice&&(!window.NordlVoice?.active||paused)){
        const line=spoken(id,view);
        window.NordlVoice?.cue(line,paused,{key:"edition/"+id+"/"+line,scene:started,briefing:true,remaining});
      }
    };
    if(key===prior)return narrate();
    prior=key;
    const [label,value,detail,line,credit,bars,unit]=view||
      ["Data check",names[id]||"Nordl","Waiting for a verified update","Coverage will resume when data is available","Nordl   /   No current reading"];
    host.dataset.shot=id;
    $("pgDesk").textContent=names[id]||"Programme";
    $("pgLine").textContent=line;
    $("pgCredit").textContent=credit;
    const copy=node("div","");
    copy.append(node("small",label),node("strong",value),node("p",detail));
    const content=$("pgStory");
    content.replaceChildren(copy);
    if(bars){
      const graph=node("div",""),max=Math.max(...bars.map(r=>r[1]));
      graph.className="pgBars";
      for(const [name,n] of bars){
        const row=node("div",name),bar=node("i","");
        bar.style.setProperty("--amount",100*n/max+"%");
        row.append(node("b",unit===" $"?"$"+fixed(n,2):unit?fixed(n,2)+unit:n),bar);
        graph.append(row);
      }
      content.append(graph);
    }
    // A speech engine can start synchronously. Finish the matching graphic first.
    narrate();
  };
  window.NordlProgramme.focus=()=>focus;
  window.NordlProgramme.due=()=>bulletin&&edition>=0&&edition!==utcHour();
})();
