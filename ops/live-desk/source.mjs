// One public index, using the same publishers and event vocabulary as live_shared.py.
import policy from "./rules.json" with {type:"json"};
const banks=Object.entries(policy.banks).map(([name,[area,rx]])=>[name,area,new RegExp("^(?:"+rx+") (cuts|raises|hikes|lifts|lowers) (?:key |benchmark |policy |interest )*rates? (?:by )?(10|15|20|25|50|75|100) ?(?:bps|basis points)\\b","i")]);
const events=policy.actions.map(([rx,topic,title])=>[new RegExp("^(?:"+rx+")(?:$|[ ,.:;-])","i"),topic,title]);
const regional={
 "businesstoday.in":"Business Today","nbcwashington.com":"NBC Washington","wfae.org":"WFAE","laist.com":"LAist","fox4news.com":"FOX 4","wpbf.com":"WPBF","wlwt.com":"WLWT","wamc.org":"WAMC","onlinekhabar.com":"Onlinekhabar","pakistantimes.com":"Pakistan Times","inforum.com":"InForum","wfmz.com":"WFMZ","chinatimes.com":"China Times","news.ltn.com.tw":"Liberty Times","chinanews.com.cn":"China News Service","vneconomy.vn":"VnEconomy","www1.folha.uol.com.br":"Folha","dantri.com.vn":"Dân trí","ohmynews.com":"OhmyNews"
};
const international=[
 ["Energy",/原油|天然氣|天然气|電力|石油|energia elétrica|điện lực|국제유가/],
 ["Economy",/通膨|通胀|央行|利率|金利|inflação|lạm phát|기준금리/],
 ["Trade",/關稅|关税|関税|tarifas|관세/],
 ["Air travel",/機場|机场|空港|aeroporto|공항/],
 ["Flooding",/洪水|水災|enchentes|lũ lụt|홍수/],
 ["Politics",/大選|选举|選挙|eleições|선거/],
 ["Wildfires",/山火|山林火災|incêndio florestal|산불/]
];
const subjects=Object.entries(policy.subjects).map(([name,rx])=>[name,new RegExp("\\b(?:"+rx+")\\b","i")]);
const places=new RegExp("^("+Object.keys(policy.locations).join("|")+") ");
const location=new RegExp("\\b("+policy.areas.join("|")+")\\b","g");
const risk=/[?]|\b(if|may|could|possible|plans?|might|not|would|rumou?rs?|denies|false|allegedly|last|ago|recalls|expected|before|partial|correction|analysis|anniversary|fact.check|old|fake|retract\w*|unconfirmed|reportedly|claims?|hoax|historical|simulation|drill|except|only|unless|video game|next|likely|predict\w*|preview|misleading|satire|opinion|years?|yesterday|weeks?|months?|denial|202[0-9])\b/i;
function describe(title){
  if(!risk.test(title)){
    for(const [bank,area,rx] of banks){
      const match=title.replace(/^U\.S\. /i,"US ").match(rx);
      if(match&&!/\bafter\b/i.test(title)){
        const action=/cuts|lowers/i.test(match[1])?"cuts":"raises";
        return {area,topic:"Rate decision",decision:bank+" "+action+" rates by "+match[2]+" basis points"};
      }
    }
    const name=title.match(places)?.[1];
    if(name)for(const [rx,topic,pattern] of events){
      if(rx.test(title.slice(name.length+1)))return {area:policy.locations[name],topic,decision:pattern.replace("{}",name)};
    }
  }
  const topic=subjects.find(([,rx])=>rx.test(title))?.[0]||international.find(([,rx])=>rx.test(title))?.[0];
  if(!topic)return null;
  const countries=new Set(title.match(location));
  return {area:countries.size===1?[...countries][0]:"Global",topic,decision:""};
}
const decode=s=>s.replace(/&(?:amp|quot|apos|#39|#x27|#8217|#34|#38);/gi,x=>/amp|38/i.test(x)?"&":/quot|34/i.test(x)?'"':"'").trim();
const iso=t=>new Date(t).toISOString().replace(/\.\d+Z$/,"Z");
export function news(xml,now){
  if(!xml.includes("<title>GDELT Article List")||!xml.trimEnd().endsWith("</rss>"))throw Error("index format");
  const built=Date.parse(xml.match(/<lastBuildDate>([^<]+)</)?.[1]);
  if(!(built<=now&&built>now-45*60000))throw Error("index clock");
  const seen=new Set(),rows=[];
  for(const [,raw,link,date] of xml.matchAll(/<item>\s*<title>([^<]{1,1024})<\/title>\s*<link>(https:\/\/[^<]{1,1800})<\/link>\s*<pubDate>([^<]+)<\/pubDate>\s*<\/item>/g)){
    const host=link.split("/",3)[2].replace(/^www\./,"");
    if(!Object.hasOwn(policy.desks,host)&&!Object.hasOwn(regional,host))continue;
    const url=decode(link),publisher=policy.desks[host]||regional[host];
    let u;try{u=new URL(url);}catch{continue;}
    const t=Date.parse(date);
    if(u.hostname.replace(/^www\./,"")!==host||u.username||u.password||u.pathname.length<6||/[?&](url|target|redirect)=/i.test(url)||!(t<=built && t>now-45*60000))continue;
    const title=decode(raw).replace(/\s+/g," ");
    if(title.length<9||title.length>400||/\b(tag|quiz|opinion|podcast|horoscope|film|movie|soccer|nba|nfl|cricket|football|betting|replay|flashback|fact.check|correction|retraction)\b/i.test(title))continue;
    const data=describe(title);
    if(!data)continue;
    const key=title.toLowerCase().split(/ [|\-–] /)[0].replace(/[^\p{L}\p{N}]/gu,"");
    if(!key||seen.has(key)||seen.has(url))continue;
    seen.add(key);seen.add(url);
    rows.push({...data,url,publisher,indexed:iso(t)});
  }
  if(!xml.includes("<item><title>")||!xml.includes("</pubDate></item>"))throw Error("index items");
  rows.sort((a,b)=>Number(!!b.decision)-Number(!!a.decision)||b.indexed.localeCompare(a.indexed));
  return {observedAt:iso(built),retrievedAt:iso(now),items:rows.slice(0,96)};
}
// Only current civil passenger, cargo and tanker reports. No identifiers or history.
export function marine(positions,ships,now){
  const types=new Map();
  for(const v of ships)if(Number.isInteger(v.shipType)&&v.shipType>=60&&v.shipType<90)types.set(v.mmsi,Math.floor(v.shipType/10));
  const active=new Map();
  for(const f of positions.features){
    const p=f.properties,cat=types.get(f.mmsi),t=p?.timestampExternal;
    const [lon,lat]=f.geometry?.coordinates||[];
    if(!cat||f.mmsi!==p?.mmsi||!Number.isInteger(t)||t>now||t<=now-300000||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<59||lat>=66.5||lon<18||lon>=32)continue;
    if(!active.has(f.mmsi)||active.get(f.mmsi)[2]<t)active.set(f.mmsi,[+lat.toFixed(3),+lon.toFixed(3),t,cat]);
  }
  if(!active.size)throw Error("no current ships");
  return [...active.values()].sort((a,b)=>b[2]-a[2]).slice(0,1200);
}
