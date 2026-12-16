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
