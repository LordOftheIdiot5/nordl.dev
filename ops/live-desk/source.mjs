// One public index, using the same publishers and event vocabulary as live_shared.py.
import {dispatch,regionalNotice,regionalUpdate} from "./dispatch.mjs";
import {development} from "./developments.mjs";
import {extractor} from "./facts.mjs";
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
const eventFact=extractor(["Hong Kong","United Arab Emirates","Ireland","Singapore","Greece","Netherlands","Belgium","Portugal","Kenya","Morocco",...policy.areas,...Object.keys(policy.locations)]);
// Syndication and source attributions cannot supply a second witness.
const derivative=/\b(?:Reuters|Associated Press|AP|AFP|EFE|dpa|TASS|according to|citing|via|reported by|reports? that|según|selon|laut)\b/i;
function describe(title){
  const limited=/\b(?:only|except|partial|exercise|drill|unconfirmed|hoax|deny|denied|denies|never|false|rumou?r|reportedly|simulation|retract\w*)\b|airspace (?:to |for (?!\d))|\?/i.test(title);
  if(!limited&&!risk.test(title)){
    const specific=eventFact(title);
    if(specific)return specific;
  }
  if(!limited&&!risk.test(title)){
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
    const data=regionalNotice(title)||describe(title);
    if(!data)continue;
    const key=title.toLowerCase().split(/ [|\-–] /)[0].replace(/[^\p{L}\p{N}]/gu,"");
    if(!key||seen.has(key)||seen.has(url))continue;
    seen.add(key);seen.add(url);
    if(data.decision&&derivative.test(title))data.reportOnly=true;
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


// Public newsroom accounts. Pin the domain and DID together. No reposts,
// replies, article downloads, quoted post text or third-party media.
export const desks=[
  ["cnn.com","CNN","dzezcmpb3fhcpns4n4xm4ur5"],
  ["nbcnews.com","NBC News","wmho6q2uiyktkam3jsvrms3s"],
  ["washingtonpost.com","Washington Post","k5nskatzhyxersjilvtnz4lh"],
  ["euronews.com","Euronews","6uybbvnd3pfjh5oztjngzdss"],
  ["japantimes.co.jp","Japan Times","rddeinqb45gzem3n3zyma7im"],
  ["cnbc.com","CNBC","m7ks2xhfuku7errrtfjux2lg"],
  ["cbsnews.com","CBS News","3bxtpdpr73tf7tldv5q4oyqc"],
  ["thetimes.com","The Times","klknudxgybzgrr4nkyjm2owg"],
  ["reuters.com","Reuters","jbvnehrrdqoulco4rf5gxg5r"],
  ["apnews.com","AP","a67zdrt4nl2tv2qojpngogbq"],
  ["theguardian.com","The Guardian","vovinwhtulbsx4mwfw26r5ni"],
  ["aljazeera.com","Al Jazeera","2lofqead276vtc5647ye7sl2"],
  ["france24.com","France 24","wkreszch2k4mumsrlkeaflgn"],
  ["nytimes.com","New York Times","eclio37ymobqex2ncko63h4r"],
  ["bloomberg.com","Bloomberg","uewxgchsjy4kmtu7dcxa77us"],
  ["npr.org","NPR","ln72v57ivz2g46uqf4xxqiuh"],
  ["afp.com","AFP","ffccycfh6c6pmxwkhvq5clkv"],
  ["thehindu.com","The Hindu","ppvk7zgqniviafvy46nl6op3"],
  ["news.abc.net.au","ABC Australia","7v6ep3lckb5f2uaw62b4khev"],
  ["thejournal.ie","The Journal","qjaqauwzfmqz3uzauuufhrc4"],
  ["theglobeandmail.com","The Globe and Mail","y3xrmnwvkvsq4tqcsgwch4na"],
  ["politico.eu","POLITICO Europe","bak7f4b3jsiqlpyo6o4ejaji"],
  ["hongkongfp.com","Hong Kong Free Press","ayvwywv74nznrdd5nxera5wa"],
  ["thenationalnews.com","The National","4d3enxq3fk4ukwwupihczbjg"],
  ["kyivindependent.com","The Kyiv Independent","yazbevg3wkzp5llnzb44tqgh"],
  ["globalnews.ca","Global News","dl733qoamovlx7pxkcymfbvi"],
  ["rte.ie","RTÉ","ilo5g7lh5xvh7ppgl7xqygpk"],
  ["politico.com","POLITICO","yf6hctt2ug3qyfty4in64yob"],
  ["axios.com","Axios","f6avy7jkujdhusski5n64joj"],
  ["semafor.com","Semafor","2jwxoziacifmtqa5felhqms6"],
  ["the-independent.com","The Independent","yc54nj2zlnqrdotewpkbrauy"],
  ["businessinsider.com","Business Insider","azsiq6a5plbpa7ekw7pdrnum"],
  ["thestar.com","Toronto Star","w5pxbmkjntxfw6mt4emennhv"],
  ["latimes.com","Los Angeles Times","d2jith367s6ybc3ldsusgdae"],
  ["wsj.com","The Wall Street Journal","i3fhjvvkbmirhyu4aeihhrnv"],
  ["lemonde.fr","Le Monde","qqxqxgdu5z3he2piqfbfaku4"],
  ["elpais.com","El País","u6mkbcgviwlbhuwqirmhcgu3"],
  ["franceinfo.fr","franceinfo","vb7d3zz6khc7zqcg7743eqiq"],
  ["theverge.com","The Verge","7exlcsle4mjfhu3wnhcgizz6"],
  ["techcrunch.com","TechCrunch","vtpyqvwce4x6gpa5dcizqecy"],
  ["arstechnica.com","Ars Technica","wld6fad6xsm4tz4kfkoikun2"],
  ["esa.int","ESA","yqfmy2p54vqgekrcz5zzykhl"],
  ["space.com","Space.com","7rwabpmvyln22hq5vbsuq2ks"],
  ["eldiario.es","elDiario.es","sv2ivxvf7fxchmo2xamo3wwx"],
  ["liberation.fr","Lib\u00e9ration","uo4didwt5qe4onrscbmqwvwm"],
  ["bfmtv.com","BFMTV","wb4ovhhcrif6cp66oe2pqx7i"],
  ["rfi.fr","RFI","vvlpfarso2eojm2xpzc7qrd7"],
  ["spiegel.de","DER SPIEGEL","6xofcnvvojjnmggqx43zghwh"],
  ["thehill.com","The Hill","longoqrn76dzlzuczatyu6np"],
  ["marketwatch.com","MarketWatch","mkvth2qwl7mohbagow7macxl"],
  ["financialtimes.com","Financial Times","5u54z2qgkq43dh2nzwzdbbhb"],
  ["kyivpost.com","Kyiv Post","gzqhucwylp2oah35ra76oyju"],
  ["abc.es","ABC Spain","j22lmfbgns43aqcy5rzhavx3"],
  ["20minutos.es","20minutos","7zw6euiay4tdf7mphq2opnks"],
  ["efe.com","EFE","ybty5x2ny6ydl4hh6rxqezdo"],
  ["zeit.de","DIE ZEIT","42pjb4dy3p3ubiekmwpkthen"],
  ["theinformation.com","The Information","2zrav4rcsqjxswz6yxo45uiw"],
  ["english.nv.ua","NV","z7lsdlhrbqynzzhkkam7yr7d"],
  ["themoscowtimes.com","The Moscow Times","dfbxu43srqkd2xplm2qborth"],
  ["irishtimes.com","The Irish Times","465tbrqfeduj3lhludc6nbog"],
  ["en.france24.com","France 24 English","6wtfzpgtmc6h6rgsnhkeaope"],
  ["lavanguardia.com","La Vanguardia","ma7n4u3bhcyc5bznvk7fsgkh"],
  ["publico.es","Diario Público","obruk6nipsroeivgkqwpowgt"]
];
const subjectsExtra=[
 ["World affairs",/\b(?:protestas?|manifestaciones|manifestantes|desplazados|alto el fuego|refugiados|evacuaciones|inundaciones|terremoto|apagón)\b/i],
 ["Spaceflight",/\b(?:SpaceX|Starlink|NASA|ESA|Ariane|Falcon 9|Rocket Lab|orbit|satellite|spacecraft)\b/i],
 ["Technology",/\b(?:OpenAI|Apple|Nvidia|Samsung|Nintendo|Microsoft|Google|GPT-\d|AI companies)\b/i],
 ["Diplomacy",/\b(diplomat|foreign minister|embassy|summit|hostages?|cease-fire|negotiators?|peace agreement)\b/i],
 ["Politics",/\b(vote|parliament|veto|resignation|coup|president|cabinet|election|senate)\b/i],
 ["Markets",/\b(wall street|nasdaq|s&p 500|stocks|equities|yields|bitcoin|markets?|bonds?)\b/i],
 ["World affairs",/\b(conflict|war|protesters?|airstrikes?|violence|international court|border|humanitarian|refugees?)\b/i],
 ["Technology",/\b(semiconductors?|chipmakers?|technology|cyberattack|artificial intelligence|data cent(?:re|er)s?)\b/i],
 ["Transport",/\b(trains?|railways?|travel|transport|ports?)\b/i],
 ["Weather",/\b(storms?|snow|weather|rainfall|extreme heat)\b/i]
];
// The court's announcement is the reported action. The case is undecided.
// Accept the narrow institutional construction only, leaving conditional
// language in the rest of the post subject to all ordinary exclusions.
function courtNotice(clean,publisher){
  const match=clean.match(/^(?:The )?((?:US |U\.S\. )?Supreme Court) (?:said it would|announced it (?:will|would)|agreed to|has agreed to) (?:hear|consider|review|take up) (?:a |an |the )?(case|appeal|challenge)\b(.+)$/i);
  if(!match||risk.test(match[3])||/[“”"?]|\b(?:didn't|except|never|unless|alleged|reportedly|wrong|declines?|denied|pending|without|whether to|withdraw\w*|but|however|said|says|according to|suggest\w*|after|previously|earlier|proposed|will)\b/i.test(match[3]))return;
  const states=/^ (?:testing|challenging|concerning|on|over|about) state (?:bans?|restrictions?|laws?)\b/i.test(match[3]);
  const domestic=states&&["New York Times","Washington Post","NBC News","CBS News","The Wall Street Journal"].includes(publisher);
  if(!domestic&&!/^U\.?S\.? /i.test(match[1]))return;
  const subject=states?"a case about state restrictions":match[2].toLowerCase()==="appeal"?"an appeal":"a case";
  return {area:"United States",topic:"Court review",reportOnly:true,
    decision:"The US Supreme Court announced it would review "+subject,
    why:"The court has agreed to hear the case. It has not decided the outcome."};
}
export function posts(feed,[domain,publisher,key],now,lookback=1800000){
  if(!Array.isArray(feed?.feed)||feed.feed.length>20)throw Error("invalid newsroom feed");
  const out=[],did="did:plc:"+key, prefix="at://"+did+"/app.bsky.feed.post/";
  for(const entry of feed.feed){
    const post=entry?.post,r=post?.record;
    if(!r||entry.reason||entry.reply||r.reply||post.author?.handle!==domain||post.author.did!==did||
       post.labels?.length||r.embed?.$type?.includes("record")||r.$type!=="app.bsky.feed.post"||!post.uri?.startsWith(prefix))continue;
    const id=post.uri.slice(prefix.length),t=Date.parse(r.createdAt),seen=Date.parse(post.indexedAt);
    if(!/^[a-z2-7]{13}$/.test(id)||!(t<=now&&t>now-lookback&&seen>=t-60000&&seen<=now))continue;
    const text=typeof r.text==="string"?r.text.replace(/\s+/g," ").trim():"";
    if(!text||text.length>1500||/\b(correction|corrected|clarification|retracted|opinion|analysis|podcast|fact.check|satire|explainer|sponsored|commentary|archive|football|cricket|baseball)\b/i.test(text))continue;
    const urgent=/^(?:\u{1F534}\s*)?(?:breaking(?: news)?|just in|news alert|alerte|urgente|última hora|eilmeldung)\s*[:\-–—]/iu.test(text);
    const clean=text.replace(/^\u{1F534}\s*/u,"").replace(/^(?:(?:breaking(?: news)?|just in|news alert|alert|update|alerte|urgente|eilmeldung|ultima hora|última hora)\s*[:\-–—]\s*)/i,"")
      .replace(/https?:\/\/\S+/g,"").trim();
    const extra=subjectsExtra.find(([,rx])=>rx.test(clean));
    const court=courtNotice(clean,publisher);
    const attributed=regionalUpdate(clean,t);
    const data=court||attributed||regionalNotice(clean)||development(clean,publisher)||dispatch(clean)||describe(clean);
    if(!data&&!extra&&!urgent)continue;
    const countries=new Set(clean.match(location));
    const area=countries.size===1?[...countries][0]:"Global";
    const row=data||{area,topic:extra?.[0]||"World news",decision:""};
    if(!court&&!attributed&&row.decision&&/\b(according to|citing|via|says|interview|quote|report by|sources|told|said|predicted|unless|denied|suggested)\b/i.test(text.replace(/\bopen-source\b/gi,"open")))row.decision="";
    if(row.decision&&!row.reportOnly){
      // A third-party link can be the original evidence. Never count that
      // post as another origin, including shortened or redirected URLs.
      const refs=[r.embed?.external?.uri,...(r.facets||[]).flatMap(f=>(f.features||[]).map(x=>x.uri)),
        ...(text.match(/https?:\/\/\S+/gi)||[])].filter(Boolean);
      if(derivative.test(clean)||refs.some(link=>{
        try{
          const u=new URL(link);
          return u.protocol!=="https:"||!(u.hostname===domain||u.hostname.endsWith("."+domain))||
            /[?&](?:url|target|redirect)=/i.test(u.search);
        }catch{return true;}
      }))row.reportOnly=true;
    }
    // A publisher flag can surface a link. It never asserts a fact.
    if(urgent&&!row.decision&&!risk.test(clean))row.notice=true;
    const canonical=clean.toLowerCase().replace(/(?:^|\s)(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}\/\S+/gi,"").replace(/[^\p{L}\p{N}]/gu,"");
    if(!canonical)continue;
    out.push({...row,publisher,indexed:iso(t),url:"https://bsky.app/profile/"+domain+"/post/"+id,canonical});
  }
  return out;
}
// The existing ten-post responses can include a first edition outside the
// display window. Those older rows are used only to suppress repeat notices.
const memoryAge=6*3600000;
export function editions(feed,desk,now){
  return posts(feed,desk,now,memoryAge);
}
export async function suppressRepeats(results,previous,now){
  const first=new Map((previous||[]).filter(([hash,t])=>
    /^[a-f0-9]{32}$/.test(hash)&&Number.isFinite(t)&&t>now-memoryAge&&t<=now));
  const keyed=new Map(),encoder=new TextEncoder();
  const valid=results.filter(item=>item.status==="fulfilled");
  await Promise.all(valid.flatMap(item=>item.value).map(async row=>{
    const t=Date.parse(row.indexed);
    if(!(t<=now&&t>now-memoryAge)||!row.canonical)return;
    const digest=await crypto.subtle.digest("SHA-256",encoder.encode(row.canonical));
    const hash=Array.from(new Uint8Array(digest,0,16),b=>b.toString(16).padStart(2,"0")).join("");
    keyed.set(row,hash);
    first.set(hash,Math.min(first.get(hash)??t,t));
  }));
  for(const item of valid)item.value=item.value.filter(row=>{
    const t=Date.parse(row.indexed);
    return t>now-1800000&&first.get(keyed.get(row))===t;
  });
  // Bound memory even on a busy day. This list stays private to the object.
  return Array.from(first).sort((a,b)=>b[1]-a[1]).slice(0,512);
}
export function combine(inputs){
  const seen=new Set(),rows=[];
  // Deduplicate oldest first within the source window. A repost must not reset the clock.
  for(const {canonical,...r} of inputs.flat().sort((a,b)=>a.indexed.localeCompare(b.indexed))){
    if(seen.has(canonical)||seen.has(r.url))continue;
    seen.add(canonical);seen.add(r.url);rows.push(r);
  }
  const rank=r=>r.decision?2:r.notice?1:0;
  return rows.sort((a,b)=>rank(b)-rank(a)||b.indexed.localeCompare(a.indexed)).slice(0,64);
}

// Same provider, ROC date and validation boundary as Stockwatch's 11549 adapter.
// Publish only a small selection of actual closes, never an unofficial index.
const selected=new Map([["2330","TSMC"],["2317","Hon Hai"],["2454","MediaTek"],["2308","Delta Electronics"],["2303","UMC"],["2412","Chunghwa Telecom"]]);
export function taiwan(rows,now,prior){
  if(!Array.isArray(rows)||rows.length<500||rows.length>10000)throw Error("TWSE shape");
  let session="";
  const seen=new Set(),prices=[];
  for(const item of rows){
    const {Date:day,Code:code,ClosingPrice:value}=item;
    if(typeof day!=="string"||!/^\d{7}$/.test(day)||typeof code!=="string"||seen.has(code))throw Error("TWSE identity");
    seen.add(code);
    const date=(Number(day.slice(0,3))+1911)+"-"+day.slice(3,5)+"-"+day.slice(5);
    if(session&&date!==session)throw Error("mixed session");
    session=date;
    if(!selected.has(code)||!value||/^[-]+$/.test(value))continue;
    if(typeof value!=="string"||!/^\d{1,8}(?:\.\d{1,5})?$/.test(value)||!(+value>0))throw Error("TWSE amount");
    prices.push({code,name:selected.get(code),close:+value});
  }
  const stamp=Date.parse(session);
  if(!(stamp<=now-19800000&&stamp>=now-14*86400000)||iso(stamp).slice(0,10)!==session||
     [0,6].includes(new Date(stamp).getUTCDay())||session<prior?.session||prices.length!==selected.size)throw Error("TWSE date or coverage");
  prices.sort((a,b)=>Number(b.code==="2330")-Number(a.code==="2330"));
  return {session,prices,checked:now};
}

// NESO publishes separate mix and intensity documents. Only join a completed
// UTC settlement interval. Retain the previous pair if the two clocks differ.
export function britishGrid(generation,emissions,now,prior){
  const g=generation?.data,rows=emissions?.data;
  const from=Date.parse(g?.from),to=Date.parse(g?.to);
  if(!Array.isArray(rows)||rows.length!==1||!g||rows[0]?.from!==g.from||rows[0]?.to!==g.to||
    !/^\d{4}-\d\d-\d\dT\d\d:(00|30)Z$/.test(g.from)||!/^\d{4}-\d\d-\d\dT\d\d:(00|30)Z$/.test(g.to)||
    to-from!==1800000||to>now||now-to>5400000||prior&&to<Date.parse(prior.to))throw Error("GB interval");
  const {actual,forecast}=rows[0].intensity||{};
  if(![actual,forecast].every(v=>Number.isInteger(v)&&v>=0&&v<=2000))throw Error("GB intensity");
  const fuels=new Set(["biomass","coal","imports","gas","nuclear","other","hydro","solar","wind"]);
  if(!Array.isArray(g.generationmix)||g.generationmix.length!==fuels.size)throw Error("GB mix");
  let sum=0;
  const mix={};
  for(const {fuel,perc} of g.generationmix){
    if(!fuels.delete(fuel)||!Number.isFinite(perc)||perc<0||perc>100)throw Error("GB fuel");
    sum+=perc;mix[fuel]=perc;
  }
  if(Math.abs(sum-100)>.5)throw Error("GB total");
  return {from:g.from,to:g.to,actual,forecast,mix,source:"NESO",checkedAt:now};
}

// MAIB publication dates describe updates to investigations, never the accident time.
export function marineBulletins(xml,at){
  if(typeof xml!=="string"||xml.length>250000||!xml.includes("Marine Accident Investigation Branch (MAIB)")||
      !xml.includes("</feed>")||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Invalid MAIB edition");
  const rows=[];
  for(const [,entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
    const title=entry.match(/<title>([^<>]+)<\/title>/)?.[1]?.trim()||"";
    const type=/ report published$/i.test(title)?"report":/ preliminary assessment update$/i.test(title)?"assessment":null;
    const url=entry.match(/<link [^>]*href="(https:\/\/www\.gov\.uk\/government\/news\/[a-z0-9-]+)"/)?.[1];
    const t=Date.parse(entry.match(/<updated>([^<>]+)<\/updated>/)?.[1]);
    if(type&&url&&t<=at&&t>at-180*86400000&&!rows.some(x=>x.url===url))rows.push({type,url,t});
  }
  if(!rows.length)throw Error("Missing MAIB publications");
  return {checked:at,items:rows.sort((a,b)=>b.t-a.t).slice(0,3)};
}
