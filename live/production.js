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
  function story(id,data,meta,market,finView){
    if(id==="earth"){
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
  window.NordlProgramme=(id,...args)=>{
    $("pgClock").textContent=new Date().toISOString().slice(11,19)+" UTC";
    let view;
    try{view=story(id,...args);}catch{view=null;}
    const key=JSON.stringify([id,view]);
    if(key===prior)return;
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
  };
})();
