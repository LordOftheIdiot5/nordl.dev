/* Web-only city forecast, never a warning or current observation. */
(()=>{
 const cities=[["Madrid",40.42,-3.7],["Cape Town",-33.92,18.42],["New York",40.71,-74.01],["São Paulo",-23.55,-46.63],["Tokyo",35.68,139.69],["Sydney",-33.87,151.21],["Mumbai",19.08,72.88],["Paris",48.86,2.35]];
 const valid=(r)=>cities.some(([name,lat,lon])=>name===r.city&&lat===r.lat&&lon===r.lon)&&
   [r.temp,r.wind].every(Number.isFinite)&&r.temp>=-90&&r.temp<=65&&r.wind>=0&&r.wind<=150&&
   Date.parse(r.issued)<=Date.now()+300000&&Date.parse(r.validAt)>Date.parse(r.issued);
 const date=t=>new Date(t).toISOString().slice(0,16).replace("T"," ")+" UTC";
 let signature="",story=null;
 function paint(feed,meta,energy,energyOK){
   const host=document.getElementById("forecastBoard");
   const points=feed?.data?.items||[],due=Date.parse(points[0]?.validAt);
   const full=points.length===cities.length&&new Set(points.map(r=>r.city)).size===cities.length&&
     points.every(r=>valid(r)&&Date.parse(r.validAt)===due)&&due>Date.now()&&due<=Date.now()+7*3600000;
   // Reuse Energy's Nordic point forecast if a complete international set isn't available.
   const rows=full?points:Object.values(energy?.weather||{}).filter(r=>r&&
     r.windVectorSource==="MET Norway Locationforecast 2.0"&&r.windVectorLicense==="https://creativecommons.org/licenses/by/4.0/"&&
     typeof r.place==="string"&&/^[\p{L} -]{1,28}$/u.test(r.place)&&Number.isFinite(r.tempNow)&&Number.isFinite(r.windNow)&&
     Array.isArray(r.windPoint)&&r.windPoint.length===2&&r.windPoint.every(Number.isFinite)&&
     r.windValidAt&&Date.parse(r.windValidAt)===Date.parse(r.forecastStart)&&Math.abs(Date.parse(r.windValidAt)-Date.now())<3600000)
     .slice(0,8).map(r=>({city:r.place,temp:r.tempNow,wind:r.windNow,validAt:r.windValidAt,lon:r.windPoint[0],lat:r.windPoint[1]}));
   const held=full?!meta?.ok||feed.status!=="ok":!energyOK;
   const key=JSON.stringify([rows,held]);
   if(signature===key)return;
   signature=key;story=null;
   if(!rows.length||rows.some(r=>r.validAt!==rows[0].validAt)){
     host.textContent="No complete forecast for this hour. See US Weather for dated alert counts.";return;
   }
   const at=date(rows[0].validAt),label=full?"World forecast":"Nordic forecast";
   const warm=rows.reduce((a,b)=>a.temp>b.temp?a:b),wind=rows.reduce((a,b)=>a.wind>b.wind?a:b);
   const line=(held?"Retained · ":"")+label+" · "+at;
   const why=warm.city+" "+warm.temp.toFixed(1)+" °C   /   "+wind.city+" winds "+wind.wind.toFixed(1)+" m/s";
   const hour=new Date(rows[0].validAt).getUTCHours();
   const degrees=Math.round(warm.temp),speed=Number(wind.wind.toFixed(1));
   const when=hour===0?"midnight":hour===12?"noon":hour<12?hour+" a.m.":(hour-12)+" p.m.";
   const windLine=rows.length>1&&speed>0?" Of the cities shown, "+wind.city+" has the strongest forecast winds, at "+speed+(speed===1?" metre":" metres")+" per second.":"";
   story={line,why,key:"forecast|"+at,voice:held?"":"Here’s the outlook for "+when+" universal time. "+warm.city+" can expect about "+
      degrees+(Math.abs(degrees)===1?" degree":" degrees")+" Celsius."+windLine};
   const map=document.createElement("div");map.className="forecastMap";
   const list=document.createElement("ol");
   const title=document.createElement("h2");title.textContent=line;
   rows.forEach((r,i)=>{
     const point=document.createElement("span");
     const x=full?(180+r.lon)/360:(r.lon-2)/24,y=full?(90-r.lat)/180:(73-r.lat)/20;
     point.style.left=x*100+"%";point.style.top=y*100+"%";
     point.className=r.temp>=20?"warm":r.temp<=0?"cold":"mild";
     point.textContent=i+1;point.title=r.city;map.append(point);
     const li=document.createElement("li");
     for(const v of [(i+1)+"  "+r.city,r.temp.toFixed(1)+" °C",r.wind.toFixed(1)+" m/s"]){
       const el=document.createElement("span");el.textContent=v;li.append(el);
     }
     list.append(li);
   });
   map.classList.toggle("nordic",!full);
   const credit=document.createElement("small");
   credit.innerHTML='Point forecasts · <a target="_blank" rel="noopener" href="https://api.met.no/weatherapi/locationforecast/2.0/documentation">MET Norway</a> · Adapted by Nordl · <a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · NASA Blue Marble basemap';
   if(full)credit.append(" · Oldest model update "+date(Math.min(...rows.map(r=>Date.parse(r.issued)))));
   host.replaceChildren(title,map,list,credit);
   if(full)NordlSky.attach(map);
 }
 window.NordlForecast={valid,paint,story:()=>story};
})();
