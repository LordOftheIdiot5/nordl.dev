// Web-only additions. Load hosted maps and quotes only after an explicit choice.
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const centres=[
    ["New York","NYSE · Nasdaq","America/New_York",40.71,-74.01,"www.nyse.com"],
    ["Tokyo","JPX","Asia/Tokyo",35.68,139.78,"www.jpx.co.jp/english/"],
    ["Taipei","TWSE","Asia/Taipei",25.03,121.56,"www.twse.com.tw/en/"],
    ["Shanghai","SSE","Asia/Shanghai",31.23,121.5,"english.sse.com.cn"],
    ["Shenzhen","SZSE","Asia/Shanghai",22.54,114.05,"www.szse.cn/English/"],
    ["Hong Kong","HKEX","Asia/Hong_Kong",22.28,114.16,"www.hkex.com.hk"],
    ["Seoul","KRX","Asia/Seoul",37.53,126.93,"global.krx.co.kr"],
    ["Mumbai","NSE · BSE","Asia/Kolkata",19.06,72.86,"www.nseindia.com"],
    ["London","LSE","Europe/London",51.51,-.1,"www.londonstockexchange.com"],
    ["Toronto","TSX","America/Toronto",43.65,-79.38,"www.tsx.com"],
    ["Sydney","ASX","Australia/Sydney",-33.87,151.21,"www.asx.com.au"],
    ["Singapore","SGX","Asia/Singapore",1.28,103.85,"www.sgx.com"],
    ["São Paulo","B3","America/Sao_Paulo",-23.55,-46.63,"www.b3.com.br/en_us/"],
    ["Riyadh","Tadawul","Asia/Riyadh",24.7,46.68,"www.saudiexchange.sa"],
    ["Johannesburg","JSE","Africa/Johannesburg",-26.1,28.06,"www.jse.co.za"],
    ["Zurich","SIX","Europe/Zurich",47.38,8.54,"www.six-group.com"],
    ["Mexico City","BMV","America/Mexico_City",19.43,-99.16,"www.bmv.com.mx"],
    ["Jakarta","IDX","Asia/Jakarta",-6.22,106.81,"www.idx.co.id"]
  ].map(([name,code,timeZone,lat,lon,host])=>({name,code,at:[lat,lon],url:"https://"+host,
    clock:new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}));
  // Adapted from the dated table cited on the card. Billions of USD.
  const rank=[["Nvidia",4237],["Apple",3726],["Alphabet",3475],["Microsoft",2749],["Amazon",2236],
    ["Saudi Aramco",1766],["Broadcom",1465],["Meta",1447],["TSMC",1427],["Tesla",1395],
    ["Berkshire Hathaway",1033],["Walmart",991],["Eli Lilly",823],["JPMorgan Chase",793],
    ["ExxonMobil",707],["Samsung Electronics",697],["Johnson & Johnson",589],["Visa",576],["Tencent",556],["ASML",497]];
  // Keep TradingView in its own sandboxed origin. No widget loader in the Nordl document.
  const quotes={
  "width": "100%",
  "height": 520,
  "symbolsGroups": [
    {
      "name": "World",
      "symbols": [
        {name:"NASDAQ:NVDA"},
        {name:"NASDAQ:AAPL"},
        {name:"NYSE:TSM"},
        {name:"NYSE:TM"},
        {name:"SSE:600519"},
        {name:"SZSE:000001"},
        {name:"FOREXCOM:JP225"},
        {name:"NYSE:BABA"},
        {name:"HKEX:700"},
        {name:"KRX:005930"},
        {name:"TADAWUL:2222"},
        {name:"ASX:BHP"}
      ]
    },
    {
      "name": "Leaders",
      "symbols": [
        {name:"NASDAQ:MSFT"},
        {name:"NASDAQ:GOOGL"},
        {name:"NASDAQ:AMZN"},
        {name:"NASDAQ:META"},
        {name:"NASDAQ:AVGO"},
        {name:"NASDAQ:TSLA"},
        {name:"NASDAQ:ASML"},
        {name:"NASDAQ:WMT"}
      ]
    },
    {
      "name": "US",
      "symbols": [
        {name:"NYSE:BRK.B"},
        {name:"NYSE:LLY"},
        {name:"NYSE:JPM"},
        {name:"NYSE:XOM"},
        {name:"NYSE:JNJ"},
        {name:"NYSE:V"}
      ]
    },
    {
      "name": "ETFs",
      "symbols": [
        {name:"AMEX:SPY"},
        {name:"AMEX:EWJ"},
        {name:"AMEX:FXI"},
        {name:"AMEX:EWY"},
        {name:"AMEX:EWT"}
      ]
    }
  ],
  "showSymbolLogo": true,
  "isTransparent": false,
  "colorTheme": "dark",
  "utm_source": "nordl.dev",
  "utm_medium": "widget_new",
  "utm_campaign": "market-quotes",
  "page-uri": "nordl.dev/live/"
};
  const maps={
    flights:["World flights","AvioADSB · Live receiver coverage varies. A missing aircraft may be outside coverage.",
      '<iframe src="https://avioadsb.org/embed/map?lat=28&amp;lon=14&amp;zoom=2&amp;style=dark&amp;theme=dark" width="100%" height="520" style="border:0;max-width:100%" title="Live flight tracker map by AvioADSB" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe><p style="margin:4px 0 0;font:12px/1.4 sans-serif"><a href="https://avioadsb.org/flight-tracker-widget">Free flight tracker widget</a> by AvioADSB</p>'],
    freight:["Global cargo · Selected ships","Shyppy · 16 container ships. Last reported AIS positions can be old outside receiver coverage. For information only.",
      '<iframe src="https://shyppy.cy/widget/fleet?imo=9929429,9893890,9863297,9440801,9294800,9868326,9706748,9447914,9783538,9839143,9632143,9465291,9811000,9776418,9321483,9631935&amp;theme=dark" width="100%" height="520" style="border:0;border-radius:8px" loading="lazy" title="Live vessel positions"></iframe><p style="font:12px/1.4 sans-serif;margin:4px 0 0">Live AIS by <a href="https://shyppy.cy/vessels">Shyppy vessel tracking</a></p>'],
    cruises:["Cruise ships","CruiseShipTracking · 30-minute refresh. Zoom in to explore reported positions. For information only.",
      '<iframe src="https://www.cruiseshiptracking.com/embed/map?zoom=2&amp;theme=dark" width="100%" height="520" frameborder="0" style="border-radius:8px;border:1px solid #e2e8f0" title="Cruise Ship Tracking" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups"></iframe><p style="font-size:12px;color:#64748b;margin-top:6px;background:#fff;padding:4px"><a href="https://www.cruiseshiptracking.com/map" rel="nofollow" style="color:#0F2A40;">Live cruise ship tracker</a></p>'],
    quotes:["World quotes","TradingView · Selected securities. Data may be delayed or end of day. TSM and TM are US receipts. JP225 is a FOREX.com product. ETFs are US-listed funds.",
      '<iframe sandbox="allow-scripts allow-same-origin allow-popups" width="100%" height="520" title="TradingView quotes" style="border:0"></iframe><div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/markets/" rel="noopener nofollow" target="_blank"><span class="blue-text">Markets today</span></a><span class="trademark"> by TradingView</span></div>']
  };
  function tick(){
    for(const m of centres){
      const value=m.clock.format(new Date());
      if(m.el.textContent!==value)m.el.textContent=value;
      if(m.marker&&m.marker.textContent!==value)m.marker.textContent=value;
    }
  }
  function marks(host,all){
    if(!$("cityGrid"))return;
    for(const m of centres){
      const d=document.createElement("div");
      d.className="mk cityMark";
      d.innerHTML="<i></i><b>"+m.name+"</b><span></span>";
      m.marker=d.lastElementChild;host.append(d);all.push({d,at:m.at});
    }
    tick();
  }
  const twCredit=`<p><a href="https://data.gov.tw/en/datasets/11549" target="_blank" rel="noopener">Stock daily transaction information · 11549</a> · Securities and Futures Bureau, FSC / TWSE, 2026 · Normalized by Nordl · <a href="https://data.gov.tw/en/license" target="_blank" rel="noopener">Open Government Data License v1.0</a></p>`;
  function mount(pause){
    const panel=document.createElement("div");
    panel.className="glMarkets";
    panel.innerHTML=`
      <div class="glHead"><strong>World markets</strong><button data-gl="quotes">View quotes ↗</button>
        <button id="capShow" aria-expanded="false" aria-controls="capTable">Global top 20</button>
        <button id="cityShow" aria-expanded="false" aria-controls="cityGrid">All 18 cities</button>
      </div>
      <div id="capTable" hidden>
        <h2>Largest listed companies · 31 March 2026</h2>
        <p>Historical market value in billions of US dollars</p>
        <ol></ol>
        <p>Adapted by Nordl from <a href="https://de.wikipedia.org/wiki/Liste_der_gr%C3%B6%C3%9Ften_Unternehmen_der_Welt#PwC_Global_Top_100_%E2%80%93_Gr%C3%B6%C3%9Fte_b%C3%B6rsennotierte_Unternehmen_nach_Marktkapitalisierung" target="_blank" rel="noopener">Wikipedia contributors · PwC Global Top 100</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a></p>
      </div>
      <p>Local clocks · Select a city for the exchange website. Trading hours and holidays vary.</p>
      <div id="cityGrid"></div>
      <div id="twDaily" hidden><h2></h2><div></div>
        ${twCredit}</div>
      <h2>Europe · Cboe end of day</h2>`;
    $("scene-markets").prepend(panel);
    for(const m of centres){
      const a=document.createElement("a");
      a.href=m.url;a.target="_blank";a.rel="noopener";
      a.innerHTML="<span>"+m.name+"</span><small>"+m.code+" ↗</small><b></b>";
      m.el=a.lastElementChild;$("cityGrid").append(a);
    }
    tick();setInterval(tick,10000);
    for(const [i,[name,value]] of rank.entries()){
      const li=document.createElement("li");
      li.style.setProperty("--share",100*value/rank[0][1]+"%");
      li.innerHTML="<small>"+(i+1)+"</small><span>"+name+"</span><b>"+value.toLocaleString("en-US")+"</b>";
      $("capTable").querySelector("ol").append(li);
    }
    $("capShow").onclick=()=>{
      pause();$("capTable").hidden=!$("capTable").hidden;
      $("capShow").setAttribute("aria-expanded",String(!$("capTable").hidden));
    };
    $("cityShow").onclick=()=>{
      pause();const open=$("cityGrid").classList.toggle("all");
      $("cityShow").setAttribute("aria-expanded",String(open));
      $("cityShow").textContent=open?"Fewer cities":"All 18 cities";
    };
    const traffic=document.createElement("div");traffic.id="worldTraffic";
    traffic.innerHTML='<button data-gl="flights">World flights ↗</button><button data-gl="freight">Global cargo ↗</button><button data-gl="cruises">Cruise ships ↗</button>';
    $("netExplain").before(traffic);
    const shortcut=document.createElement("button");
    shortcut.id="glShortcut";shortcut.textContent="World markets & top 20 →";
    shortcut.onclick=()=>document.querySelector('[data-group="Markets"]').click();
    $("exList").after(shortcut);
    const dlg=document.createElement("dialog");dlg.id="glView";dlg.setAttribute("aria-labelledby","glTitle");
    dlg.innerHTML='<div class="glHead"><strong id="glTitle"></strong><button autofocus>Close ×</button></div><p id="glNote"></p><div id="glFrame"></div>';
    document.body.append(dlg);
    dlg.querySelector("button").onclick=()=>dlg.close();
    dlg.onclose=()=>$("glFrame").replaceChildren();
    for(const btn of document.querySelectorAll("[data-gl]")){
      btn.setAttribute("aria-haspopup","dialog");
      btn.onclick=()=>{
        pause();
        const [title,note,html]=maps[btn.dataset.gl];
        $("glTitle").textContent=title;$("glNote").textContent=note;
        $("glFrame").innerHTML=html;
        if(btn.dataset.gl==="quotes")$("glFrame").firstChild.src="https://www.tradingview-widget.com/embed-widget/market-quotes/?locale=en#"+encodeURIComponent(JSON.stringify(quotes));
        dlg.showModal();
      };
    }
  }
  function update(tw){
    const box=$("twDaily");
    if(!tw||!/^\d{4}-\d\d-\d\d$/.test(tw.session)||tw.session<box?.dataset.session||
      !(Date.parse(tw.session)<=Date.now())||!Array.isArray(tw.prices)||tw.prices.length!==6||
      !tw.prices.every(p=>typeof p.name==="string"&&/^\d{4}$/.test(p.code)&&Number.isFinite(p.close)&&p.close>0))return;
    if(!box)return true;
    const heading="Taiwan · "+tw.session+" close · TWD"+(Date.now()-Date.parse(tw.session)>4*86400000?" · Older session":"");
    if(box.dataset.session===tw.session&&box.dataset.checked===String(tw.checked)&&box.firstElementChild.textContent===heading)return;
    box.dataset.session=tw.session;box.dataset.checked=String(tw.checked);
    box.firstElementChild.textContent=heading;
    const list=box.querySelector("div");list.replaceChildren();
    for(const r of tw.prices){
      const el=document.createElement("div");
      for(const [tag,value] of [["span",r.name],["small",r.code],["b",r.close.toLocaleString("en-GB",{minimumFractionDigits:2})]]){
        const node=document.createElement(tag);node.textContent=value;el.append(node);
      }
      list.append(el);
    }
    box.hidden=false;
    return true;
  }
  window.NordlGlobal={twCredit,mount,marks,update};
})();
