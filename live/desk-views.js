/* Web and TV rehearsal only. Reuse the validated public player feeds. */
(function(){
  const groups=["Europe","Taiwan","United States","Global","Industrials","Finance"];
  const watch=[
    [
      ["Schneider Electric","Power systems","Electrical equipment orders can reveal how quickly businesses are expanding power capacity.","ref:XPAR:SU","EUR"],
      ["ABB","Automation","Factory automation orders can offer a window into industrial investment.","ref:XSTO:ABB","SEK"],
      ["LVMH","Luxury","Luxury sales can offer clues about spending by affluent consumers.","ref:XPAR:MC","EUR"],
      ["Equinor","Oil and gas","Gas production in Norway helps supply European homes and industry.","ref:XOSL:EQNR","NOK"],
      ["Allianz","Insurance","Large insurance claims can show how severe weather is affecting businesses.","ref:XETR:ALV","EUR"],
      ["TotalEnergies","Energy","Changes in gas supply and refining margins can affect different parts of its business.","ref:XPAR:TTE","EUR"]
    ],[
      ["TSMC","Chip manufacturing","Demand for advanced chips connects factories in Taiwan to data centres around the world.","2330"],
      ["Hon Hai","Electronics","Production plans can offer clues about orders for phones and servers.","2317"],
      ["MediaTek","Chip design","Orders for mobile processors can shed light on smartphone demand.","2454"],
      ["Delta Electronics","Power electronics","Data centres need power conversion and cooling as well as chips.","2308"],
      ["UMC","Chip manufacturing","Older chip designs still power many everyday products, from cars to appliances.","2303"],
      ["Chunghwa Telecom","Networks","Network spending shows how operators are investing in connectivity.","2412"]
    ],[
      ["Nvidia","Computing","Demand for processors can signal how quickly companies are building AI infrastructure."],
      ["Apple","Devices","Device sales offer a window into household spending on electronics."],
      ["Microsoft","Cloud","Cloud demand helps explain why technology firms invest in data centres."],
      ["Alphabet","Search","Advertising revenue gives a glimpse of how businesses are spending on digital marketing."],
      ["Amazon","Retail and cloud","Online shopping and cloud services offer two different views of demand."],
      ["JPMorgan Chase","Banking","Loan losses and lending volumes can reveal pressure on borrowers."]
    ],[
      ["Toyota","Japan · Vehicles","Hybrid and electric car sales help track changes in what drivers buy."],
      ["Tencent","China · Digital services","Games and digital payments offer a view into consumer activity in China."],
      ["Samsung Electronics","South Korea · Memory","Memory chips connect demand for phones to investment in servers."],
      ["ASML","Netherlands · Chip tools","Orders for chipmaking equipment can reveal expansion plans before new factories open."],
      ["Saudi Aramco","Saudi Arabia · Oil","Oil production and exports help shape global crude supply."],
      ["BHP","Australia · Mining","Iron ore demand links mining to steel production and construction."]
    ],[
      ["BMW","Vehicles","Vehicle deliveries can reveal how consumers respond to changes in borrowing costs.","ref:XETR:BMW","EUR"],
      ["Mercedes-Benz","Vehicles","Demand for premium cars can differ sharply from the mass market.","ref:XETR:MBG","EUR"],
      ["RWE","Generation","Wind and fuel prices can change which power plants run.","ref:XETR:RWE","EUR"],
      ["Fortum","Power","Reservoir levels affect how much hydroelectric power can be generated.","ref:XHEL:FORTUM","EUR"],
      ["Wärtsilä","Marine equipment","Orders for new ship engines can give an early indication of fleet investment.","ref:XHEL:WRT1V","EUR"],
      ["Alfa Laval","Heat transfer","Industrial heat recovery can reduce energy costs for manufacturers.","ref:XSTO:ALFA","SEK"]
    ],[
      ["Deutsche Bank","Germany","Credit costs can reveal emerging pressure on businesses and households.","ref:XETR:DBK","EUR"],
      ["BNP Paribas","France","Corporate lending can shed light on demand for investment in Europe.","ref:XPAR:BNP","EUR"],
      ["DNB Bank","Norway","Changes in mortgage rates affect the monthly budgets of Norwegian households.","ref:XOSL:DNB","NOK"],
      ["ING Groep","Netherlands","Competition for deposits affects the price banks pay for funding.","ref:XAMS:INGA","EUR"],
      ["Danske Bank","Denmark","Household lending can show how rate changes affect the housing market.","ref:XCSE:DANSKE","DKK"],
      ["Nordea","Finland","Lending across Nordic economies offers a broad view of regional credit demand.","ref:XHEL:NDA FI","EUR"]
    ]
  ];
  const validDay=(day,now)=>/^\d{4}-\d\d-\d\d$/.test(day)&&Date.parse(day)<=now&&new Date(day).toISOString().slice(0,10)===day;
  const amount=v=>v.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:5});
  const change=v=>(v>0?"+":"")+v.toFixed(2)+"%";
  function select(index,market,tw,now){
    const european=index===0||index>=4;
    const session=european?market?.date:tw?.session;
    const valid=(european||index===1)&&validDay(session,now);
    const rows=watch[index].map(([name,sector,why,id,currency])=>{
      const item={name,sector,why,id};
      if(!valid)return item;
      const matches=(european?market.companies:tw.prices).filter(r=>(european?r.listingId:r.code)===id);
      const r=matches[0];
      if(matches.length!==1||r.name!==name||!(Number.isFinite(r.close)&&r.close>0))return item;
      if(european){
        if(r.currency!==currency||r.date!==session||!validDay(r.previous?.date,now)||r.previous.date>=session||
          !Number.isFinite(r.previous.close)||r.previous.close<=0||!Number.isFinite(r.changePct)||
          Math.abs(100*(r.close/r.previous.close-1)-r.changePct)>.011)return item;
        Object.assign(item,{pct:r.changePct,prior:r.previous});
      }
      return Object.assign(item,{close:r.close,currency:currency||"TWD"});
    });
    const priced=rows.filter(r=>r.close);
    return {rows,session:priced.length?session:null,older:!!priced.length&&(now-Date.parse(session)>4*86400000||european&&market.retained),
      lead:european?priced.sort((a,b)=>Math.abs(b.pct)-Math.abs(a.pct))[0]:priced[0]};
  }
  function weather(s,meta,now){
    const time=Date.parse(s?.observedAt),checked=Date.parse(s?.retrievedAt);
    if(!(time<=checked&&checked<=now)||!Array.isArray(s.data?.items))return null;
    const rows=s.data.items.slice().sort((a,b)=>a.severity===b.severity?b.count-a.count:a.severity==="Extreme"?-1:1);
    const count=rows.reduce((n,r)=>n+r.count,0);
    return {rows,count,stamp:s.observedAt.slice(0,16).replace("T"," ")+" UTC",
      old:s.status!=="ok"||!meta?.ok||meta.carried||now-time>3600000};
  }
  let group=0,turn=0,signature="",story=null,focus=0;
  function paint({id,market,tw,s,meta,esc,advance,pause,refresh}){
    const now=Date.now();
    const host=document.getElementById(id+"Board");
    if(id==="weather"){
      const w=weather(s,meta,now);
      const key="wx"+JSON.stringify(w);
      if(signature===key)return;
      signature=key;story=null;
      if(!w){host.textContent="Waiting for a dated US weather snapshot.";return;}
      const lead=w.rows[0],max=Math.max(1,...w.rows.map(r=>r.count));
      const line=w.count+" severe or extreme US weather message"+(w.count===1?"":"s");
      const why="Several messages can describe one event. Check local warnings for your area.";
      story={line:(w.old?"Earlier snapshot · ":"")+line,why,key:"weather|"+w.stamp,
        voice:!w.old&&lead?"In the United States, the National Weather Service lists "+lead.count+" messages in the "+lead.event+" category. "+why:""};
      host.innerHTML='<div class="wxHero"><small>'+(w.old?"Earlier snapshot":"US weather watch")+' · '+esc(w.stamp)+'</small><strong>'+w.count+'</strong>Severe or extreme messages<p>'+why+'</p><a href="https://www.weather.gov/" target="_blank" rel="noopener">US National Weather Service ↗</a></div>'+
        '<div class="wxPlot"><small>By alert type · Up to six categories</small>'+w.rows.slice(0,6).map(r=>'<div><span>'+esc(r.event)+' · '+esc(r.severity)+'</span><b>'+r.count+'</b><i style="width:'+100*r.count/max+'%"></i></div>').join("")+'</div>';
      return;
    }
    if(advance){group=turn++%groups.length;focus=Math.floor((turn-1)/groups.length)%6;}
    const v=select(group,market,tw,now);
    const key=JSON.stringify([group,v,focus]);
    if(signature===key)return;
    signature=key;
    const priced=group<2||group>=4,lead=v.lead||v.rows[focus];
    const source=["Cboe Europe · Venue closes","TWSE · Daily closes","Company profiles","Company profiles"][group>=4?0:group];
    const stamp=priced?(v.session?(v.older?"Earlier session · ":"")+v.session:"Prices unavailable"):"Profiles only · No quotes";
    const line=lead.name+" · "+(lead.close?amount(lead.close)+" "+lead.currency+(lead.prior?"   /   "+change(lead.pct):""):lead.sector);
    const date=v.session&&new Date(v.session).toLocaleDateString("en-GB",{day:"numeric",month:"long",timeZone:"UTC"});
    const intro=lead.prior?"On "+date+", "+lead.name+(lead.pct===0?" was unchanged":(lead.pct>0?" rose ":" fell ")+Math.abs(lead.pct).toFixed(2)+" percent")+" on Cboe Europe. ":
      lead.close?"On "+date+", "+lead.name+" closed at "+lead.close+" Taiwan dollars. ":"A company to watch is "+lead.name+". ";
    story={line,why:lead.why,key:"leaders|"+line+"|"+v.session,voice:(v.older?"From an earlier session. ":"")+intro+lead.why};
    if(!host.querySelector("nav")){
      host.innerHTML='<nav aria-label="Company groups"></nav><div class="watchTitle"></div><div class="watchRows"></div><footer></footer>';
      groups.forEach((g,i)=>{
        const b=document.createElement("button");b.type="button";b.textContent=g;
        b.onclick=()=>{pause();group=i;focus=0;refresh();};
        host.querySelector("nav").append(b);
      });
    }
    host.querySelectorAll("nav button").forEach((b,i)=>b.setAttribute("aria-pressed",String(i===group)));
    host.querySelector(".watchTitle").innerHTML='<strong>'+groups[group]+' <span>/</span> '+source+'</strong><span>'+esc(stamp)+'</span>';
    host.querySelector(".watchRows").innerHTML=v.rows.map(r=>'<article'+(lead===r?' class="inFocus"':'')+'><small>'+esc(r.sector)+(group===1?' · '+r.id:'')+'</small><strong>'+r.name+'</strong>'+
      (r.close?'<div>'+amount(r.close)+' <small>'+r.currency+'</small>'+(r.prior?'<b class="'+(r.pct<0?'minus':r.pct>0?'plus':'')+'">'+change(r.pct)+'</b>':'')+'</div>':priced?'<div>Close unavailable</div>':'')+
      (r.prior?'<p>Prior · '+esc(r.prior.date)+' · '+amount(r.prior.close)+'</p>':'<p>'+r.why+'</p>')+'</article>').join("");
    const foot=host.querySelector("footer");
    foot.textContent=["Source · Cboe Europe end of day. Prices can differ from official home exchange closes.",
      "","Nordl selection · US companies by industry","Nordl selection · Companies across regions"][group>=4?0:group];
    if(group===1)foot.innerHTML=NordlGlobal.twCredit;
    const widget=document.querySelector('[data-gl="quotes"]');
    if(!priced&&widget){
      const b=document.createElement("button");b.type="button";b.className="watchQuote";
      b.textContent="Open TradingView quotes ↗";b.onclick=()=>widget.click();foot.append(b);
    }
  }
  const api={select,weather,paint,story:()=>story};
  if(typeof module!=="undefined")module.exports=api;
  else window.NordlDeskViews=api;
})();
