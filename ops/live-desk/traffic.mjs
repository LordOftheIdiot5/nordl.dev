// Current snapshots only. Never send vehicle identifiers or retain tracks.
export function ferries(doc,now){
  const service=doc?.Siri?.ServiceDelivery;
  const age=now-Date.parse(service?.ResponseTimestamp);
  if(!(age>=0&&age<300000)||!Array.isArray(service.VehicleMonitoringDelivery))throw Error("Entur clock");
  const unique=new Map();
  for(const batch of service.VehicleMonitoringDelivery){
    for(const row of batch.VehicleActivity||[]){
      const m=row.MonitoredVehicleJourney;
      if(m?.Monitored!==true||m.VehicleMode?.length!==1||m.VehicleMode[0]!=="ferry")continue;
      const id=m.VehicleRef?.value, t=Date.parse(row.RecordedAtTime);
      const {Latitude:lat,Longitude:lon}=m.VehicleLocation||{};
      if(typeof id!=="string"||!id||!(t<=now&&now-t<300000)||!(Date.parse(row.ValidUntilTime)>now)||
        !Number.isFinite(lat)||!Number.isFinite(lon)||lat<57||lat>72||lon<4||lon>32)continue;
      if(!unique.has(id)||unique.get(id)[2]<t)unique.set(id,[+lat.toFixed(3),+lon.toFixed(3),t,9]);
    }
  }
  const cells=new Set();
  return [...unique.values()].sort(byTime).filter(([lat,lon])=>{
    const key=lat+"/"+lon;
    if(cells.has(key))return false;
    cells.add(key);return true;
  }).slice(0,400);
}
const byTime=(a,b)=>b[2]-a[2];
// Require a commercial airline flight number and a supported airliner type.
// No identifiers, callsigns, routes, registration or altitude in the output.
const airline=/^(?:SAS|NAX|NSZ|FIN|WIF|BAW|DLH|AFR|KLM|IBE|EZY|EJU|EZS|RYR|WZZ|WMT|WUK|SWR|AUA|BEL|TAP|THY|PGT|SXS|AEE|VLG|ITY|EIN|LOT|EWG|TVS|QTR|ETD|SVA|GFA|FDB|AIC|IGO|AXB|CSN|CES|CCA|CHH|CXA|SIA|JAL|ANA|APJ|KAL|AAR|PAL|CPA|EVA|CAL|JST|VOZ|QFA|ANZ|AWQ|GIA|AXM|VJC|HVN|THA|MAS|DAL|AAL|UAL|SWA|ASA|JBU|FFT|NKS|ACA|WJA|TSC|AMX|VOI|VIV|LAN|TAM|GLO|AVA|CMP|ARG|ETH|MSR|RAM|SAA|KEN)[0-9][A-Z0-9]{0,3}$/;
export const families=["A320","B738","A20N","A21N"];
export function flights(doc,model,now){
  const stamp=doc?.now*(doc?.now<1e11?1000:1);
  if(!families.includes(model)||typeof doc?.now!=="number"||!(stamp<=now&&stamp>now-90000)||
     !Array.isArray(doc.ac)||doc.ac.length>12000)throw Error("ADS-B clock or shape");
  const unique=new Map();
  for(const row of doc.ac){
    const {hex,t,flight,lat,lon,seen_pos,alt_baro,track}=row;
    if(t!==model||!airline.test(String(flight||"").trim())||!/^[a-f0-9]{6}$/i.test(hex)||
       row.dbFlags&&row.dbFlags!==8||row.type!=="adsb_icao"||
       ![lat,lon,seen_pos,alt_baro].every(Number.isFinite)||alt_baro<500||alt_baro>45000||
       lat < -90||lat>90||lon < -180||lon>180||(!lat&&!lon)||seen_pos<0||seen_pos>60)continue;
    const at=Math.floor(stamp-seen_pos*1000);
    if(!unique.has(hex)||unique.get(hex)[2]<at)unique.set(hex,[+lat.toFixed(2),+lon.toFixed(2),at,
      Number.isFinite(track)&&track>=0&&track<360?Math.floor(track):-1]);
  }
  return [...unique.values()].sort(byTime).slice(0,3500);
}

// One minute trigger, six 500 km samples per tick = at most 267,840
// requests in a 31-day month. Each quarter of the rotation crosses continents.
export const hubs=[
  ["London",51.47,-.45],["New York",40.64,-73.78],["Tokyo",35.55,139.78],
  ["Dubai",25.25,55.36],["Sydney",-33.94,151.18],["São Paulo",-23.44,-46.47],
  ["Oslo",60.2,11.1],["Chicago",41.98,-87.9],["Taipei",25.08,121.23],
  ["Delhi",28.56,77.1],["Johannesburg",-26.14,28.25],["Los Angeles",33.94,-118.41],
  ["Istanbul",41.26,28.74],["Atlanta",33.64,-84.43],["Singapore",1.36,103.99],
  ["Seoul",37.46,126.44],["Madrid",40.47,-3.56],["Mexico City",19.43,-99.07],
  ["Munich",48.35,11.79],["Dallas",32.9,-97.04],["Bangkok",13.69,100.75],
  ["Hong Kong",22.31,113.92],["Nairobi",-1.32,36.93],["Seattle",47.45,-122.31]
];
const jetType=/^(?:BCS[13]|A(19N|20N|21N|3(1[89]|2[01]|3[0239]|4[256]|5[9K]|88))|B(73[45789]|3[89]M|74[48]|75[23]|76[34]|77[237WL]|78[89X])|E(1[79][05]|[79]5L|[79]0L|29[05])|CRJ[279X]|DH8D|AT7[26])$/;
function distance(lat,lon,h){
  const k=Math.PI/180;
  const a=Math.sin((lat-h[1])*k/2)**2+Math.cos(lat*k)*Math.cos(h[1]*k)*Math.sin((lon-h[2])*k/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(a)));
}
export function regional(doc,zone,now){
  if(!hubs[zone]||!Number.isFinite(doc?.now)||!(doc.now*1000<=now&&doc.now*1000>now-90000)||
    !Array.isArray(doc.ac)||doc.ac.length>10000)throw Error("Bad flight frame");
  const unique=new Map();
  for(const r of doc.ac){
    if(!r||!jetType.test(r.t)||!airline.test(String(r.flight||"").trim())||
      !/^[a-f0-9]{6}$/i.test(r.hex)||r.type!=="adsb_icao"||
      (r.dbFlags!=null&&![0,8].includes(r.dbFlags))||r.military||r.ladd||r.pia||
      ![r.lat,r.lon,r.alt_baro,r.seen_pos].every(Number.isFinite)||Math.abs(r.lat)>90||Math.abs(r.lon)>180||
      r.seen_pos<0||r.seen_pos>60||r.alt_baro<500||r.alt_baro>45000)continue;
    const d=distance(r.lat,r.lon,hubs[zone]);
    if(d>500||hubs.some((h,i)=>i!==zone&&distance(r.lat,r.lon,h)<d))continue;
    const t=Math.floor((doc.now-r.seen_pos)*1000);
    if(!unique.has(r.hex)||t>unique.get(r.hex)[2])unique.set(r.hex,[
      +r.lat.toFixed(2),+r.lon.toFixed(2),t,
      Number.isFinite(r.track)&&r.track>=0&&r.track<360?Math.floor(r.track):-1
    ]);
  }
  return [...unique.values()].sort(byTime).slice(0,140);
}
export function airlineAreas(previous,now){
  return (previous||[]).filter(v=>hubs[v.zone]&&now-v.at<300000)
    .map(v=>({...v,points:v.points.filter(p=>p[2]<=now&&now-p[2]<300000)}));
}
export async function regionalBatch(prior,key,clock,read){
  const now=clock(),minute=Math.floor(now/60000);
  const current=airlineAreas(prior?.areas,now);
  if(!key)return null;
  if(prior?.minute===minute||prior?.retry>now)return {...prior,areas:current};
  const next={minute,areas:current,step:((prior?.step||0)+1)%4,retry:0};
  const start=(prior?.step||0)*6;
  const sample=async zone=>{
    const [,lat,lon]=hubs[zone];
    try{
      const url="https://api.flyitalyadsb.com/v2/lat/"+lat+"/lon/"+lon+"/dist/500";
      const body=await read(url,key);
      const at=clock(),points=regional(body,zone,at);
      next.areas=next.areas.filter(a=>a.zone!==zone);
      next.areas.push({zone,points,at});
    }catch(e){
      if(e.limited||e.denied)next.retry=Math.max(next.retry,e.retry||clock()+3600000);
      next.failed=(next.failed||0)+1;
    }
  };
  // Test one area before fanning out on initial authentication.
  let i=start;
  if(!prior||prior.retry)await sample(i++);
  while(i<start+6&&!next.retry){
    const batch=[];
    while(i<start+6&&batch.length<3)batch.push(sample(i++));
    await Promise.all(batch);
  }
  next.areas.sort((a,b)=>a.zone-b.zone);
  return next;
}
export function publicAir(batch,now){
  const areas=airlineAreas(batch?.areas,now).filter(x=>x.points.length);
  if(!areas.length)return null;
  return {model:"Regional",source:"FlyItalyADSB",areas:areas.map(({zone,points})=>[hubs[zone][0],points.length]),
    points:areas.flatMap(a=>a.points)};
}

// Small bounded GTFS-RT reader for Translink's ferry-only feed.
// Unknown fields are skipped. No text, stop IDs or journey IDs are stored.
function fields(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length>500000)throw Error("GTFS size");
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const out=new Map();
  let i=0;
  function integer(){
    let value=0;
    for(let n=0;n<10;n++){
      if(i>=bytes.length)throw Error("truncated protobuf");
      const b=bytes[i++];
      value+=(b&127)*2**(7*n);
      if(b<128)return value;
    }
    throw Error("GTFS varint");
  }
  for(let step=0;i<bytes.length;step++){
    if(step>4000)throw Error("GTFS fields");
    const tag=integer(),field=Math.floor(tag/8),wire=tag%8;
    if(!field||!Number.isSafeInteger(tag))throw Error("GTFS tag");
    let value;
    if(wire===0)value=integer();
    else if(wire===2){
      const size=integer();
      if(size>bytes.length-i)throw Error("GTFS overrun");
      value=bytes.subarray(i,i+size);i+=size;
    }else if(wire===5){value=view.getFloat32(i,true);i+=4;}
    else if(wire===1){i+=8;if(i>bytes.length)throw Error("GTFS fixed64");}
    else throw Error("GTFS encoding");
    if(!out.has(field))out.set(field,[]);
    out.get(field).push(value);
  }
  return {first:key=>out.get(key)?.[0],all:key=>out.get(key)||[]};
}
export function brisbane(bytes,now){return ferryFeed(bytes,now,10);}
export function toulon(bytes,now){return ferryFeed(bytes,now,11);}
export function bordeaux(bytes,now){return ferryFeed(bytes,now,13);}
function ferryFeed(bytes,now,kind){
  const routes=kind===13?["951","952","953"]:kind===11?["8M","18M","28M"]:null;
  const envelope=fields(bytes),header=fields(envelope.first(1));
  const generated=header.first(3)*1000;
  if(!(generated<=now&&now-generated<300000)||header.first(2))throw Error("GTFS stale or differential");
  const unique=new Map();
  for(const entity of envelope.all(2)){
    const msg=fields(entity);
    if(msg.first(2)||!msg.first(4))continue;
    const vehicle=fields(msg.first(4)),at=vehicle.first(5)*1000;
    if(routes){
      // The Bordeaux and Mistral feeds also report buses. Only three route_type=4
      // lines in the official timetable qualify, on scheduled trips in the respective service area.
      if(!vehicle.first(1))continue;
      const trip=fields(vehicle.first(1)),route=trip.first(5);
      if(!(route instanceof Uint8Array)||route.length>3||(trip.first(4)??0)!==0||
        !routes.includes(new TextDecoder().decode(route)))continue;
    }
    if(!vehicle.first(2)||!(at<=now&&at<=generated+5000&&now-at<300000))continue;
    const pos=fields(vehicle.first(2)),lat=pos.first(1),lon=pos.first(2);
    if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;
    if(kind===13?(lat<44.79||lat>44.922||lon< -0.587||lon> -0.493):kind===11?(lat<43.02||lat>43.15||lon<5.85||lon>6.01):(lat< -28.1||lat> -26.5||lon<152.7||lon>153.7))continue;
    const a=+lat.toFixed(3),b=+lon.toFixed(3),k=a+"/"+b;
    if(!unique.has(k)||unique.get(k)[2]<at)unique.set(k,[a,b,at,kind]);
  }
  return [...unique.values()].sort(byTime).slice(0,150);
}

// NOAA National Data Buoy Center, Ship Observations Report. Aggregate in
// memory before returning anything. A report is not a unique ship or an AIS fix.
export function shipWeather(html,now){
  const parse=(date,hour,minute=0)=>{
    const [m,d,y]=date.split("/").map(Number);
    const t=Date.UTC(y,m-1,d,+hour,+minute);
    const x=new Date(t);
    if(x.getUTCFullYear()!==y||x.getUTCMonth()+1!==m||x.getUTCDate()!==d||hour>23||minute>59)throw Error("Marine date");
    return t;
  };
  const top=html.match(/class="obs-count">(\d+) observations from (\d\d\/\d\d\/\d{4}) (\d\d)00 GMT to (\d\d\/\d\d\/\d{4}) (\d\d)(\d\d) GMT/);
  if(!top||+top[1]>8000)throw Error("Marine header");
  const from=parse(top[2],top[3]),through=parse(top[4],top[5],top[6]);
  if(through>now||now-through>3600000||through-from<10800000||through-from>=14400000)throw Error("Marine time");
  const bins=new Map(),hours=new Set(),places=new Map();
  // One completed observation hour. Never join identifiers or infer movement.
  const hourEnd=Math.floor(through/3600000)*3600000;
  const hourStart=hourEnd-3600000;
  let total=0;
  for(const block of html.matchAll(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi)){
    const group=block[1].match(/class="obs-hour-count">(\d+) ship observations? reported for (\d\d)00 GMT/);
    if(!group||!/\bHOUR\s+LAT\s+LON\b/.test(block[1]))throw Error("Marine block");
    const hour=+group[2],at=from+((hour-new Date(from).getUTCHours()+24)%24)*3600000;
    if(hour>23||hours.has(hour)||at>through)throw Error("Marine hour");
    hours.add(hour);
    let count=0;
    for(const line of block[1].replace(/<[^>]*>/g,"").split("\n")){
      const m=line.match(/^\s*\S+\s+(\d\d)\s+(-?\d{1,2}\.\d+)\s+(-?\d{1,3}\.\d+)\s/);
      if(!m)continue;
      const lat=+m[2],lon=+m[3];
      if(+m[1]!==hour||Math.abs(lat)>90||Math.abs(lon)>180)throw Error("Marine coordinates");
      count++;total++;
      if(!lat&&!lon)continue;
      if(at===hourStart&&/^\s*SHIP\s/.test(line)){
        const position=[Math.round(lat*10)/10,Math.round(lon*10)/10];
        places.set(position.join("/"),position);
      }
      const y=Math.min(89,2*Math.floor(lat/2)+1),x=Math.min(179,2*Math.floor(lon/2)+1);
      const k=y+"/"+x,p=bins.get(k)||[y,x,0,0];
      p[2]++;p[3]=Math.max(p[3],at);bins.set(k,p);
    }
    if(count!==+group[1])throw Error("Marine count "+count+"/"+group[1]);
  }
  if(!bins.size||total!==+top[1]||bins.size>4500)throw Error("Marine totals");
  const hour=places.size&&places.size<=2500?{start:hourStart,points:[...places.values()]}:null;
  return {from,through,hour,cells:[...bins.values()].sort((a,b)=>b[2]-a[2]),source:"NOAA NDBC"};
}

// MassDOT ferry routes from the type 4 route directory. Discard all trip
// and vehicle identifiers after selecting the freshest fixes in this frame.
const boatRoutes=new Set(["Boat-F4","Boat-F1","Boat-F2H","Boat-EastBoston","Boat-Lynn","Boat-F6","Boat-F7","Boat-F10"]);
export function bostonFerries(frame,now){
  if(!Array.isArray(frame?.data)||frame.data.length>100)throw Error("Boston frame");
  const byBoat=new Map();
  for(const entry of frame.data){
    const attrs=entry?.attributes,route=entry?.relationships?.route?.data;
    if(entry?.type!=="vehicle"||typeof entry.id!=="string"||!entry.id||!attrs||attrs.revenue===false||
        !entry.relationships?.trip?.data?.id||!boatRoutes.has(route?.id))continue;
    const {latitude:y,longitude:x,updated_at:observed}=attrs;
    const t=Date.parse(observed);
    if(!Number.isFinite(y)||!Number.isFinite(x)||y<42.215||y>42.475||x< -71.075||x> -70.865||
       typeof observed!=="string"||!/(?:Z|[+-]\d\d:\d\d)$/.test(observed)||!(t<=now&&now-t<300000))continue;
    if((byBoat.get(entry.id)?.[2]||0)<t)byBoat.set(entry.id,[+y.toFixed(3),+x.toFixed(3),t,12]);
  }
  return [...byBoat.values()].sort((a,b)=>b[2]-a[2]);
}
