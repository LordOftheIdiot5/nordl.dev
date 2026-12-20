// Constrained, attributed actions only. Never copy a post or project a track.
// These events do not establish a second, independent confirmation.
const place = new Map([
  ["US","United States"],["U.S.","United States"],["EU","European Union"],["UK","United Kingdom"],
  ["EE UU","United States"],["EE.UU.","United States"],["Estados Unidos","United States"],
  ["España","Spain"],["Ucrania","Ukraine"],["Francia","France"],["Alemania","Germany"],
  ["Rusia","Russia"],["Reino Unido","United Kingdom"],["Italia","Italy"],["Canadá","Canada"],
  ["États-Unis","United States"],["Allemagne","Germany"],["Russie","Russia"],["Royaume-Uni","United Kingdom"],
  ["Deutschland","Germany"],["Frankreich","France"],["Russland","Russia"],["Spanien","Spain"],
  ...("Japan|India|South Korea|China|Singapore|Hong Kong|Turkey|Canada|Australia|France|Italy|Spain|United States|United Kingdom|Germany|Ukraine|Norway|Poland|Sweden|Finland|Taiwan|Russia|Brazil|Israel|Iran|Egypt|Syria|Lebanon|Pakistan|Gaza|Sudan|Belgium|Denmark|Ireland|Mexico|Argentina|Venezuela|Chile|South Africa|Netherlands|Switzerland|Indonesia|New Zealand|Philippines|Thailand|Malaysia|Greece|Saudi Arabia".split("|").map(x=>[x,x]))
]);
const territory=[...place.keys()].sort((a,b)=>b.length-a.length).map(x=>x.replaceAll(".","\\.")).join("|");
const maritimeAreas=["Red Sea","Gulf of Aden","Black Sea","Gulf of Guinea","Arabian Sea","Persian Gulf","Strait of Hormuz","Strait of Malacca","Suez Canal","Panama Canal","Baltic Sea","Mediterranean","South China Sea","Indian Ocean"];
const areaName=maritimeAreas.join("|");
const seaEvent=new RegExp("^(?:An? |The )?(?:[A-Za-z-]+-flagged )?(?:commercial |merchant |oil |gas |cargo |container |passenger |bulk |freight )?(tanker|vessel|ship|freighter|ferry|carrier) (?:was |is |has been )?(attacked|hit|damaged|struck|sank|sinks|ran aground|caught fire|seized|hijacked|reported an attack) (?:in|near|while crossing) (?:the )?("+areaName+")(?=[, .!]|$)","i");
const locationFor=s=>maritimeAreas.find(x=>x.toLowerCase()===s.toLowerCase());
const decision=(area,topic,decision,why)=>({area,topic,decision,why,reportOnly:true});
const hazard=/[?“”"¿«»]|\b(?:unconfirmed|alleged\w*|reportedly|purported|unverified|would|rumou?r\w*|not|never|can't|didn't|won't|no|if|unless|until|unlikely|likely|could|might|may|threat\w*|propos\w*|plans?|planning|expects?|expected|says?|said|fake|denie[sd]|hoax|satire|parody|analys\w*|predic\w*|exercise|drill|simulation|retract\w*|misleading|last|earlier|previous\w*|ago|years?|yesterday|anniversary|recalls?|correction|corrected|false|historic(?:al)?|opinion|via|before|revers\w+|instead|except|however|but|according to|told|sources?|report by|citing|interview|podcast|commentary|video game|sin|según|podría|ayer|falso|pas|jamais|pourrait|hier|selon|nicht|gestern|soll|angeblich)\b/i;
const people=[
  ["Donald Trump","United States",/^(?:US |U\.S\. )?(?:President )?(?:Donald )?Trump /],
  ["Volodymyr Zelenskyy","Ukraine",/^(?:Ukrainian )?(?:President )?(?:Volodymyr )?Zelensk(?:yy|y|yi) /],
  ["Vladimir Putin","Russia",/^(?:Russian )?(?:President )?(?:Vladimir )?Putin /],
  ["Emmanuel Macron","France",/^(?:French )?(?:President )?(?:Emmanuel )?Macron /],
  ["Xi Jinping","China",/^(?:Chinese )?(?:President )?Xi Jinping /],
  ["Narendra Modi","India",/^(?:Indian )?(?:Prime Minister )?Narendra Modi /],
  ["Keir Starmer","United Kingdom",/^(?:UK )?(?:Prime Minister )?Keir Starmer /]
];
const company=new Map(Object.entries({
  Apple:"United States",Microsoft:"United States",Google:"United States",OpenAI:"United States",Amazon:"United States",Meta:"United States",Nvidia:"United States",NVIDIA:"United States",Tesla:"United States",AMD:"United States",Intel:"United States",Broadcom:"United States",Anthropic:"United States",Replit:"United States",Oracle:"United States",SpaceX:"United States",Netflix:"United States",Disney:"United States",Boeing:"United States",Uber:"United States",Ford:"United States",Salesforce:"United States",Samsung:"South Korea",BYD:"China",Volkswagen:"Germany",Airbus:"France",TSMC:"Taiwan",ASML:"Netherlands",Sony:"Japan",Toyota:"Japan",Shell:"United Kingdom",Equinor:"Norway",BP:"United Kingdom",ExxonMobil:"United States",ASUS:"Taiwan"
}));
const subject=new RegExp("^(?:The |La |El |Les |Die )?("+territory+") (?:has |ha |a |hat )?(.+)");
const destination=new RegExp("^(?:the )?("+territory+")(?=[,. !]|$)");
const official=new RegExp("^(?:The )?(?:president|prime minister|foreign minister) of (?:the )?("+territory+") (?:has )?(resigned|resigns|stepped down|steps down)(?:[.!]|$)","i");
const disruption=new RegExp("^(?:A |An )?(?:[Mm]ajor |[Ww]idespread |[Nn]ationwide )?(?:[Pp]ower outages?|[Bb]lackouts?) (?:hit|hits|reported in|affect|affects|disrupt|disrupts) (?:parts of |the )?("+territory+")(?=[,. !]|$)");
// An observation alone never establishes a strike, its cause or a closure.
// Use regional centres already in the player. Keep all of these report-only.
const districts=new Map([
  ["Ukraine",["Ukraine","Kyiv","Kharkiv","Odesa","Odessa","Lviv","Dnipro"]],
  ["Black Sea",["Black Sea","Crimea","Kerch","Crimean Bridge","Kerch Bridge","Kerch Strait"]],
  ["Russia",["Russia","Moscow"]],["Israel",["Israel","Tel Aviv","Haifa"]],
  ["Gaza",["Gaza","Gaza City"]],["Lebanon",["Lebanon","Beirut"]],
  ["Syria",["Syria","Damascus"]],["Iran",["Iran","Tehran"]],
  ["Yemen",["Yemen","Sanaa"]],["Sudan",["Sudan","Khartoum"]],
  ["Pakistan",["Pakistan","Islamabad"]],["Iraq",["Iraq","Baghdad"]]
]);
// Only complete, affirmative sentences. A country identifies the region,
// never an evacuation perimeter or the location of an individual incident.
const impactAreas=new Map(Object.entries({
 Bangladesh:"Bangladesh",Peru:"Peru",China:"China",Nepal:"Nepal",Gaza:"Gaza",Norway:"Norway",Noruega:"Norway",
 "United States":"United States","United Kingdom":"United Kingdom",
 Spain:"Spain",España:"Spain",Espagne:"Spain",Spanien:"Spain",France:"France",Francia:"France",Frankreich:"France",
 Germany:"Germany",Alemania:"Germany",Allemagne:"Germany",Deutschland:"Germany",Portugal:"Portugal",
 Italy:"Italy",Italia:"Italy",Italie:"Italy",Italien:"Italy",Greece:"Greece",Grecia:"Greece",Grèce:"Greece",
 Ukraine:"Ukraine",Ucrania:"Ukraine",Mexico:"Mexico",México:"Mexico",Chile:"Chile",Argentina:"Argentina",
 Brazil:"Brazil",Brasil:"Brazil",Colombia:"Colombia",Japan:"Japan",Japón:"Japan",Japon:"Japan",
 India:"India",Pakistan:"Pakistan",Indonesia:"Indonesia",Canada:"Canada",Australia:"Australia",
 Nigeria:"Nigeria",Sudan:"Sudan",Yemen:"Yemen",Somalia:"Somalia",Myanmar:"Myanmar",Iraq:"Iraq",Haiti:"Haiti",Philippines:"Philippines",Vietnam:"Vietnam",
 Lebanon:"Lebanon",Liban:"Lebanon",Líbano:"Lebanon",Soudan:"Sudan",Sudán:"Sudan",Israel:"Israel",Iran:"Iran",Syria:"Syria",Turkey:"Turkey",Taiwan:"Taiwan"
}));
const impacts=[
 [/^(?:Flooding (?:forces|prompts) evacuations in|Residents (?:evacuated|flee) (?:amid|due to) flooding in|Las inundaciones obligan a evacuar a vecinos en|Inundaciones provocan evacuaciones en|Des inondations provoquent des évacuations en|Evakuierungen wegen Hochwasser in) (.+)$/i,
 "Flooding","Flooding has forced residents to evacuate","The number of people displaced and when they can return are still unclear."],
 [/^(?:Wildfires? (?:force|forces|prompt|prompts) evacuations in|Evacuaciones por incendios forestales en|Évacuations en raison des incendies en|Evakuierungen wegen Waldbränden in) (.+)$/i,
 "Wildfires","Residents have been evacuated because of wildfires","Local authorities set the evacuation boundaries. The map shows the wider region."],
 [/^(?:Hospitals (?:switch|switched) to backup power in|Hospitales recurren a generadores en|Des hôpitaux passent sur groupes électrogènes en|Krankenhäuser schalten auf Notstrom in) (.+)$/i,
 "Civilian impact","Hospitals have switched to backup power","How long the generators are needed and whether care is disrupted remain unclear."],
 [/^(?:Drinking water supply (?:cut|interrupted) in|Cortes de agua potable en|Coupures d'eau potable en|Trinkwasserversorgung unterbrochen in) (.+)$/i,
 "Civilian impact","Drinking water supplies have been interrupted","The extent of the disruption and the time to restore service remain unclear."],
 [/^(?:Rail services? suspended in|Suspendido el tráfico ferroviario en|Trafic ferroviaire suspendu en|Zugverkehr eingestellt in) (.+)$/i,
 "Transport disruption","Rail services have been suspended","The affected routes and when trains will run again need confirmation from local operators."]
];
// An incident is not an evacuation order. Require the exact action,
// a named area and no extra clause changing its scope.
const services=[
  // Regional facts only. A pause is distinct from an agreement and
  // a disruption alone never establishes an attack or an attribution.
  [/^(?:A (?:ceasefire|cease-fire|truce) (?:takes|took) effect in|Un alto el fuego entra en vigor en|Un cessez-le-feu entre en vigueur en|Eine Waffenruhe tritt in Kraft in) (.+)$/i,
   "Diplomacy","A ceasefire has reportedly taken effect in ","The report concerns the start of a pause. Compliance and the duration of the pause remain uncertain."],
  [/^(?:Ceasefire talks (?:resume|resumed) in|Se reanudan las conversaciones de alto el fuego en|Les pourparlers de cessez-le-feu reprennent en) (.+)$/i,
   "Diplomacy","Ceasefire talks have resumed in ","Talks resuming does not mean an agreement has been reached or that fighting has stopped."],
  [/^(?:Aid (?:deliveries|shipments) (?:resume|resumed) in|Se reanuda el reparto de ayuda en|Les livraisons d'aide reprennent en) (.+)$/i,
   "Civilian impact","Aid deliveries have resumed in ","The volume of aid delivered and how many families have received supplies remain unclear."],
  [/^(?:Fighting (?:forces|forced) families to flee (?:their )?homes in|Los combates obligan a familias a abandonar sus hogares en|Des familles fuient les combats en) (.+)$/i,
   "Civilian impact","Families have fled fighting in ","The number of displaced families and when they can return home remain uncertain."],
  [/^(?:Hospitals (?:resume|resumed) emergency care in|Les hôpitaux reprennent les soins d'urgence en|Hospitales reanudan la atención de urgencias en) (.+)$/i,
   "Civilian impact","Emergency care has resumed at hospitals in ","The report covers emergency treatment. Other services may still be disrupted."],
  [/^(?:Thousands (?:take to the streets|march|rally|protest) in|Protests (?:erupt|break out) in|Des milliers de personnes manifestent en|Miles de personas se manifiestan en|Tausende demonstrieren in) (.+)$/i,
   "Demonstrations","Demonstrations were reported in ","The report does not establish whether roads or transit services have closed."],
  [/^(?:Flights (?:resume|have resumed) in|Se reanudan los vuelos en|Les vols reprennent en|Flugbetrieb wieder aufgenommen in) (.+)$/i,
   "Air travel","Flights have started to resume in ","A restart can be gradual. Some cancelled flights may still need to be rebooked."],
  [/^(?:Power (?:is |has been )?restored to parts of|Vuelve la luz a varias zonas de|Le courant revient dans plusieurs régions de|Stromversorgung teilweise wiederhergestellt in) (.+)$/i,
   "Power outages","Electricity has returned to parts of ","Restoration is partial. There is no confirmation yet that every household has power."],
  [/^(?:Schools (?:closed|close) due to flooding in|Cierran escuelas por inundaciones en|Fermeture des écoles pour cause d'inondations en|Schulen wegen Hochwasser geschlossen in) (.+)$/i,
   "Flooding","Floods have closed schools in ","Local education authorities determine when affected schools can reopen."],
  [/^(?:Authorities (?:order|ordered) residents to evacuate parts of|Residents ordered to evacuate parts of|Des évacuations sont ordonnées en|Ordenan evacuaciones en|Evakuierungen angeordnet in) (.+)$/i,
   "Public safety","Evacuations have been ordered in ","The order concerns affected areas. The map shows regional context only."],
  [/^(?:Aid (?:convoy|trucks) (?:enters?|entered)|Un convoi humanitaire entre en|Un convoy de ayuda entra en) (.+)$/i,
   "Civilian impact","An aid shipment has reached ","Arrival does not confirm delivery to families or hospitals."],
  [/^(?:Hospitals (?:suspend|halt) non-emergency care in|Des hôpitaux suspendent les soins non urgents en|Hospitales suspenden la atención no urgente en) (.+)$/i,
   "Civilian impact","Hospitals have suspended non-emergency care in ","Routine appointments may be delayed. The report does not describe emergency services."]
];
function civilianNotice(text){
 const lead=text.replace(/[.!]$/,"").replaceAll("’","'");
  const security=lead.match(/^Heavy police presence (?:squeezes? |at |during |for |as )?(Spain|France|Germany|Italy|Mexico|Chile|India|Bangladesh|Pakistan|Kenya|Nigeria|Brazil|Argentina|Greece|Portugal|Indonesia)(?:['’]s)? (?:pre-Christmas |anti-government |nationwide |student |labour |farmers['’]? )?protests?$/i);
  if(security&&impactAreas.has(security[1]))return decision(impactAreas.get(security[1]),"Demonstrations",
    "A heavy police presence was reported at protests in "+impactAreas.get(security[1]),
    "The report does not establish how many people took part or whether transport was disrupted.");
 for(const [pattern,topic,fact,why] of services){
   const area=impactAreas.get(pattern.exec(lead)?.[1]);
   if(area)return decision(area,topic,fact+area,why);
  }
 for(const [pattern,topic,fact,why] of impacts){
   const area=impactAreas.get(pattern.exec(lead)?.[1]);
   if(area)return decision(area,topic,fact+" in "+area,why);
 }
}
// An attributed government statement is one claim even if it is repeated.
// No coordinates, operational details, casualty estimates or extra votes.
export function regionalUpdate(text,posted){
  const line=text.replace(/^live:\s*/i,"").trim();
  if(/^(?:Ukraine (?:launches|launched) (?:a )?(?:new )?attack on (?:a |the )?(?:key )?(?:bridge to Crimea|Crimean Bridge|Kerch Bridge), Russia says|Russia says Ukraine (?:attacked|has attacked) (?:a |the )?(?:key )?(?:bridge to Crimea|Crimean Bridge|Kerch Bridge))[.]?$/i.test(line))
    return decision("Black Sea","Transport disruption","Russia reports an attack on a bridge linking Crimea to Russia",
      "This is a Russian government account. Damage, restrictions on civilian travel and responsibility remain unverified.");
  // A dated casualty update is not a new strike. Preserve the reported
  // date and attribution, with no inference about the present situation.
  const impact=line.match(/^(?:Russian )?(?:air ?strikes?|missile strikes?|drone strikes?) (?:on|in) (Kyiv|Kharkiv|Zaporizhzhia|Odesa|Odessa|Lviv|Dnipro|Ukraine) on (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.? ([1-9]|[12]\d|3[01]), killed (?:at least )?(?:[1-9]\d{0,2}|one|two|three|four|five|six|seven|eight|nine|ten) (?:people|civilians) and (?:injured|wounded) (?:at least )?(?:[1-9]\d{0,3}|one|two|three|four|five|six|seven|eight|nine|ten)(?: others?)?, Ukrainian (?:authorities|officials) (?:said|reported)(?: on (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))?[.]?$/i);
  const date=impact&&new Date(posted);
  if(impact&&Number.isFinite(date.getTime())&&[-1,0].some(offset=>{
    const d=new Date(+date+offset*86400000);
    return d.getUTCDate()===+impact[4]&&d.toUTCString().slice(0,3)===impact[2].slice(0,3)&&d.toUTCString().slice(8,11)===impact[3].slice(0,3);
  }))return decision("Ukraine","Civilian impact","Ukrainian officials reported deaths and injuries from strikes on "+impact[4]+" "+impact[3],
    "The date refers to the strikes. This is an update from officials and the final toll remains uncertain.");
  // Scope and service must both be explicit. A cancelled flight or a report
  // about a planned closure cannot imply that the airport has shut down.
  const airport=line.match(/^(?:All )?(?:Flights|Passenger flights) (?:have been |were |are )?(suspended|halted|resumed) at (?:the )?(Heathrow|London Heathrow|London Gatwick|Frankfurt|Amsterdam Schiphol|Dubai International|Tokyo Haneda|Paris Charles de Gaulle|Oslo|Copenhagen|Stockholm Arlanda|Helsinki|Sydney|Hong Kong International|Singapore Changi) (?:airport|Airport)(?: (?:because of|due to) (?:heavy snow|fog|a power outage|severe weather|strong winds))?[.]?$/i);
  if(airport){
    const airports={"United Kingdom":["Heathrow","London Heathrow","London Gatwick"],Germany:["Frankfurt"],Netherlands:["Amsterdam Schiphol"],
      "United Arab Emirates":["Dubai International"],Japan:["Tokyo Haneda"],France:["Paris Charles de Gaulle"],Norway:["Oslo"],Denmark:["Copenhagen"],
      Sweden:["Stockholm Arlanda"],Finland:["Helsinki"],Australia:["Sydney"],"Hong Kong":["Hong Kong International"],Singapore:["Singapore Changi"]};
    for(const [area,names] of Object.entries(airports)){
      const name=names.find(n=>n.toLowerCase()===airport[2].toLowerCase());
      if(name)return decision(area,"Air travel","Flights "+(/^resumed$/i.test(airport[1])?"resumed":"were suspended")+" at "+name+" Airport",
        "Individual flights can still change. Check with the airline before travelling.");
    }
  }
}
export function regionalNotice(text){
  const service=civilianNotice(text);
  if(service)return service;
  if(text.length>420)return;
  const lead=text.replace(/\ba short time ago\b/i,"").replace(/\s+/g," ").trim();
  if(hazard.test(lead)||/\b(?:hours?|minutes?|days?|weeks?|months?|202\d|old|footage from|past|previous|disputed|unrelated|suspected|tomorrow|soon|debunk\w*|film|movie|test|fireworks|earlier|archive|fears?|risk|potential|possible|warning|avoided|prevented|after|if|replay|anniversary|denial|scheduled|planned|memory)\b/i.test(lead))return;
  const blast=/^(?:reports of |witnesses report )?(?:(?:multiple|several|a series of|a|an|two|three|four|large|loud|powerful|strong|major) )*(?:explosions?|blasts?) (?:have been |were |are |has been |was |is )?(?:(?:reported|heard|felt|rock|rocks|rocked) )?(?:(?:in|across|near|over|around|outside|at|hit) (?:the )?|during (?:tonight['’]s )?[^.!?]{1,70} (?:on|near) (?:the )?)([^.,!;:]+)/i;
  const disruption=/^(?:public transport|passenger trains?|passenger flights?|ferry services?) (?:are |were |have been |is |has been )?(?:halted|suspended|disrupted|cancelled) (?:across|in|around) (?:the )?([^.,!;:]+)/i;
  const match=blast.exec(lead)||disruption.exec(lead);
  if(!match)return;
  const areas=[];
  let region;
  for(const [area,names] of districts){
    if(names.some(n=>new RegExp("\\b"+n+"\\b","i").test(lead)))areas.push(area);
    if(names.some(n=>new RegExp("^"+n+"(?:$| tonight$| this morning$| this evening$)","i").test(match[1].trim())))region=area;
  }
  if(!region||areas.length!==1)return;
  const place=region==="Black Sea"?"the Black Sea region":region;
  return disruption.test(lead)?
    decision(region,"Transport disruption","Passenger transport disruption reported in "+place,
      "The affected routes and restart times need confirmation from local operators."):
    decision(region,"Civilian impact","Explosions reported in "+place,
      "The cause and impact on residents are still unclear. The map shows the wider region.");
}
export function dispatch(text){
  const lead=text.replace(/^(?:LIVE|EXCLUSIVE|UPDATE|FLASH|ALERT|ÚLTIMA HORA|URGENTE|EN DIRECT|EIL|BREAKING NEWS)\s*[:|–—-]\s*/i,"").trim();
  if(!lead||hazard.test(lead.replace(/\bopen-source\b/gi,"open"))||/\b(?:in|since|from|on|during) (?:19|20)\d\d\b|\b(?:fiction|theory|warning of|risks?|to be|appears?|seems?|asks?|op-ed|potential|prevented|attempted|denial)\b/i.test(lead))return;
  // Narrow, attributed action matches. Require a definite verb and subject.
  // Never infer a closure, cause or second confirmation from a topic tag.
  const civilian=lead.match(/^(?:Militants|Gunmen|Attackers) (?:kill|killed) ([1-9]\d{0,3}) civilians(?:, (?:a )?soldier)? in (Pakistan|India|Nigeria|Sudan|Syria|Ukraine|Somalia)(?= after |[.!]|$)/);
  if(civilian&&!/\b(?:military|near|claims?|estimate|disputed|denies|police say)\b/i.test(lead))
    return decision(civilian[2],"Civilian impact",civilian[1]+" civilian"+(civilian[1]==="1"?" was":"s were")+" reported killed in "+civilian[2],
      "This count covers civilians. It may change as local authorities confirm details.");
  const supply=lead.match(/^(Nvidia|Microsoft|Apple|Google|Amazon|Meta|Intel|Tesla|OpenAI|Anthropic) is in talks with lenders to raise (?:about |up to )?\$[\d,.]+ (?:billion|million) to buy chips from (Nvidia|Intel|AMD)(?=[,.!]|$)/);
  if(supply)return decision("United States","Business",supply[1]+" is discussing financing for a purchase of "+supply[2]+" chips",
    "The talks concern funding. They do not confirm a loan, order or delivery date.");
  const reopening=lead.match(/^(?:The )?(Suez Canal|Panama Canal) (?:has )?(reopens|reopened|closes|closed) to (?:commercial shipping|commercial traffic|all traffic)(?:[.!]|$)/);
  if(reopening){
    const open=reopening[2].startsWith("re");
    return decision(reopening[1],"Maritime","The "+reopening[1]+(open?" reopened":" closed")+" to commercial traffic",
      open?"Vessels waiting for passage may still face delays.":"Operators may have to wait or reroute. The duration of the closure is unclear.");
  }
  const portChange=lead.match(/^(?:El |Le |Der )?(?:puerto de|port de|Hafen von) (Rotterdam|Hamburgo|Hambourg|Hamburg|Marsella|Marseille|Barcelona|Barcelone|Valencia) (suspende|suspendió|reanuda|suspend|reprend|stoppt) (?:las |ses |den )?(operaciones|opérations|Betrieb)(?:[.!]|$)/i);
  if(portChange){
    const city=({Hamburgo:"Hamburg",Hambourg:"Hamburg",Marsella:"Marseille",Barcelone:"Barcelona"})[portChange[1]]||portChange[1];
    const nation=({Hamburg:"Germany",Rotterdam:"Netherlands",Barcelona:"Spain",Marseille:"France",Valencia:"Spain"})[city];
    if(nation)return decision(nation,"Maritime","The port of "+city+(/^(?:reanuda|reprend)$/i.test(portChange[2])?" resumed":" suspended")+" operations",
      "This update applies to a single port. Check individual operators for changes to sailing times.");
  }
  const port=lead.match(/^(?:The )?(?:Port of )?(Rotterdam|Hamburg|Antwerp|Valencia|Marseille|Singapore|Los Angeles|Long Beach|Baltimore|Felixstowe|Dover|Shanghai|Oslo)( Port| port)? (?:has )?(suspends|suspended|halts|halted|resumes|resumed) (?:all )?(?:cargo |container |port )?operations(?:[.!]|$)/);
  if(port&&(port[2]||/Port of | port operations/.test(lead))){
    const nation=({Rotterdam:"Netherlands",Hamburg:"Germany",Antwerp:"Belgium",Valencia:"Spain",Marseille:"France",Singapore:"Singapore",Felixstowe:"United Kingdom",Dover:"United Kingdom",Shanghai:"China",Oslo:"Norway"})[port[1]]||"United States";
    return decision(nation,"Maritime","The port of "+port[1]+(port[3].startsWith("resum")?" resumed":" suspended")+
      (/ cargo operations/.test(lead)?" cargo":/ container operations/.test(lead)?" container":"")+" operations",
      "One port can affect connected sailings without closing the wider shipping route.");
  }
  const grid=lead.match(/^(?:El |Le |Un |Une )?(?:apagón|corte de luz|panne de courant|coupure de courant) (?:afecta a|deja sin luz a|touche|affecte) (?:más de |plus de )?[1-9][0-9 .\u202f]* (?:hogares|viviendas|foyers) (?:en|au) (France|España|Canada|México|Portugal|Belgique|Allemagne|Italia|Argentina|Chile)(?:[.!]|$)/i);
  if(grid){
    const area=place.get(grid[1])||({México:"Mexico",Portugal:"Portugal",Belgique:"Belgium"})[grid[1]];
    if(area)return decision(area,"Power outages","Households in "+area+" were affected by a power outage",
      "The report concerns homes without electricity. It does not establish a nationwide blackout or a restoration time.");
  }
  // No allegations are repeated as established wrongdoing. The office,
  // action and company must be explicit, including the subject after "into".
  const regulator=lead.match(/^(?:The )?(?:(?:[A-Z][a-z]+ ){1,3}[A-Z][a-z]+, (?:the )?)?(attorney general of (?:New York|California|Texas)|(?:New York|California|Texas) attorney general|(?:US |U\.S\. )?(?:Justice Department|Federal Trade Commission|SEC|FTC)|European Commission)(?: [A-Z][a-z]+ [A-Z][a-z]+)?[,]? (?:has )?(?:opens|opened|launches|launched|begins|began) (?:a |an )?(?:formal |new )?(?:investigation|inquiry|probe) into ([A-Za-z]+)(?:[.!]|$| over | for | on | following )/i);
  if(regulator&&company.has(regulator[2])){
    const eu=/European Commission/i.test(regulator[1]);
    return decision(eu?"European Union":"United States","Justice","The "+regulator[1]+" opened an inquiry into "+regulator[2],
      "An investigation examines evidence. It does not establish wrongdoing or mean charges have been filed.");
  }
  if(/^(?:US |U\.S\. )?Supreme court to review (?:a )?(?:\$[\d.]+m(?:illion)? )?verdict that (?:Donald )?Trump defamed E\.? Jean Carroll(?:[.!]|$)/i.test(lead))
    return decision("United States","Court review","The US Supreme Court will review the defamation verdict involving Donald Trump and E. Jean Carroll",
      "Reviewing the verdict does not overturn it. The court has yet to rule on the appeal.");
  const un=lead.match(/^(?:Des )?(?:casques bleus|membres de l'ONU|travailleurs humanitaires)(?: [\p{L}-]+)? (?:ont été )?(tués|blessés) (?:en|au|à) (Syrie|Liban|Soudan|Ukraine|Gaza)(?=[,. !]|$)/iu);
  const local=lead.match(/^(Syrie|Liban|Soudan|Ukraine|Gaza)\s*:\s*des (?:casques bleus|membres de l['’]ONU|travailleurs humanitaires) (?:ont été )?(tués|blessés) (?:dans|lors|par)\b/iu);
  const country=({Syrie:"Syria",Liban:"Lebanon",Soudan:"Sudan",Ukraine:"Ukraine",Gaza:"Gaza"})[un?.[2]||local?.[1]];
  if(country){
    const who=/travailleurs humanitaires/i.test(lead)?"Aid workers":/casques bleus/i.test(lead)?"UN peacekeepers":"UN personnel";
    const what=(un?.[1]||local?.[2])==="tués"?"killed":"injured";
    return decision(country,"Civilian impact",who+" were reported "+what+" in "+country,
      "The report concerns people working in the region. The circumstances and number affected need independent confirmation.");
  }
  const bank=lead.match(/^(?:The )?(Fed|Federal Reserve|European Central Bank|ECB|Bank of England|Bank of Japan|Bank of Canada|Norges Bank) (?:has )?(keeps|kept|leaves|left|holds|held) (?:its |key |benchmark |policy |interest )*rates? (?:steady|unchanged|on hold)(?=[,. !]|$)/i);
  if(bank){
    const area=({"fed":"United States","federal reserve":"United States","european central bank":"European Union","ecb":"European Union","bank of england":"United Kingdom","bank of japan":"Japan","bank of canada":"Canada","norges bank":"Norway"})[bank[1].toLowerCase()];
    return decision(area,"Rates on hold",bank[1]+" kept rates unchanged","The policy rate stays at its previous level. Future rate decisions remain open.");
  }
  const cargo=lead.match(/^(?:An? |The )?(?:[A-Za-z-]+-flagged )?(?:commercial |merchant |oil |gas |cargo |container |passenger |bulk |freight )?(tanker|vessel|ship|freighter|ferry) (?:was |is |has been )?(attacked|damaged|seized|hijacked|reported an attack) (?:off|near) (?:the coast of )?(Yemen|Somalia|Nigeria|Greece|Iran|Oman|Ukraine|Egypt|India)(?=[, .!]|$)/i);
  if(cargo&&/^[A-Z]/.test(cargo[3]))return decision(cargo[3],"Maritime","A "+cargo[1].toLowerCase()+
    (cargo[2].toLowerCase().startsWith("reported")?" reported an attack":" was "+cargo[2].toLowerCase())+" near "+cargo[3],
    "Crew safety and the extent of damage need confirmation. One incident does not mean a shipping lane is closed.");
  const airline=lead.match(/^(Lufthansa|Delta Air Lines|United Airlines|Air France|British Airways|Emirates|Air Canada|Qantas|Turkish Airlines|Ryanair|Norwegian|SAS) (?:has )?(suspends|suspended|resumes|resumed|cancels|cancelled|canceled) (?:all )?flights to (.+)/);
  if(airline){
    const target=airline[3].match(destination);
    if(target&&/^(?:[.!]|$)/.test(airline[3].slice(target[0].length))){
      const home=place.get(target[1]),verb=/resum/.test(airline[2])?"resumed":/cancel/.test(airline[2])?"cancelled":"suspended";
      return decision(home,"Air travel",airline[1]+" "+verb+" flights to "+home,
        "This applies to one airline. Other carriers may operate different schedules.");
    }
  }
  const hearing=lead.match(/^(?:The )?(?:US |U\.S\. )?(Senate|House|European Parliament) (?:has )?(approves|approved|passes|passed|rejects|rejected) (?:a |an |the )?(?:new )?(bill|measure|proposal|legislation) to (ban|limit|restrict|expand|increase|cut|protect|extend|fund|support) (?:the )?(foreign aid|health care|healthcare|rail travel|border funding|social benefits|unemployment benefits|tax credits|trade|energy production|immigration|electric vehicles|social media|AI|artificial intelligence|data centers|data centres|exports|imports)(?=[.,!]|$)/i);
  if(hearing&&(!/^house$|^senate$/i.test(hearing[1])||/^(?:The )?(US |U\.S\. )/.test(lead))){
    const area=/European/.test(hearing[1])?"European Union":"United States";
    return decision(area,"Politics","The "+hearing[1]+(/^reject/.test(hearing[2])?" rejected ":" approved ")+"a measure to "+hearing[4]+" "+hearing[5],
      "A vote in one chamber does not establish that the policy is in effect.");
  }
  const sea=lead.match(seaEvent);
  if(sea&&!/\b(?:military|naval|navy|destroyer|warship|aircraft|defence|defense)\b/i.test(lead)){
    const area=locationFor(sea[3]),action=sea[2].toLowerCase();
    const verb=({attacked:"was attacked",hit:"was hit",struck:"was struck",damaged:"was damaged",seized:"was seized",hijacked:"was hijacked",sinks:"sank"})[action]||action;
    const type=sea[1].toLowerCase();
    return decision(area,"Maritime","A "+(type==="carrier"?"ship":type)+" "+verb+" in the "+area+" region",
      "The report concerns one vessel. Crew safety and wider effects on commercial traffic remain unconfirmed.");
  }
  const route=lead.match(/^(?:The )?(Suez Canal|Panama Canal|Strait of Hormuz|Strait of Malacca|Red Sea|Black Sea) (?:has )?(reopens? to|reopened to|closed to|closes to) (?:commercial )?(?:shipping|traffic|navigation)(?:[.!]|$)/i);
  if(route)return decision(locationFor(route[1]),"Maritime","Commercial traffic "+(/open/i.test(route[2])?"resumed":"was suspended")+" in the "+locationFor(route[1]),
    "Schedules may take time to adjust. The scope of local restrictions needs confirmation from operators.");
  const power=lead.match(disruption);
  if(power)return decision(place.get(power[1]),"Power outages","Power outages have affected parts of "+place.get(power[1]),
    "The number of customers affected and the restoration timetable are still unclear.");
  const leader=lead.match(official);
  if(leader&&lead.includes(" of ")&&place.has(leader[1]))return decision(place.get(leader[1]),"Politics","The "+lead.replace(/^The /i,"").split(" of ")[0].toLowerCase()+" of "+place.get(leader[1])+" stepped down",
    "The timetable for a successor and transfer of responsibilities remains to be confirmed.");
  for(const [name,home,pattern] of people){
    if(!pattern.test(lead))continue;
    const action=lead.replace(pattern,"").replace(/^has /,"");
    const talk=action.match(/^(meets with|met with|meets|met|spoke with|spoke to|held talks with|holds talks with|speaks with|speaks to) (.+)/i);
    if(talk){
      const other=people.find(([n,,rx])=>n!==name&&rx.test(talk[2].replace(/[,.!]$/,"")+" "));
      if(other)return decision(home,"Diplomacy",name+" "+(/spok|speak/i.test(talk[1])?"spoke with ":"held talks with ")+other[0],
        "The contact alone does not establish an agreement. Separate statements may clarify the outcome.");
    }
    const signed=action.match(/^(signs|signed|vetoes|vetoed) (?:a |an |the )?(?:new )?(spending bill|budget bill|defense bill|trade agreement|executive order|emergency declaration|climate law|tax bill|funding bill)(?=[., !]|$)/i);
    if(signed)return decision(home,"Politics",name+(/^veto/i.test(signed[1])?" vetoed ":" signed ")+(/^[aeiou]/i.test(signed[2])?"an ":"a ")+signed[2].toLowerCase(),
      "The text of the measure sets out who is covered and when changes could take effect.");
  }
  const s=lead.match(subject);
  if(s){
    const home=place.get(s[1]),action=s[2];
    const talks=action.match(/^(resumes|resumed|opens|opened|begins|began|suspends|suspended|halts|halted) (?:direct )?(peace |trade |ceasefire |diplomatic )?(?:talks|negotiations) with (.+)/i);
    const target=talks?.[3]?.match(destination);
    if(target&&place.get(target[1])!==home)return decision(home,"Diplomacy",home+(/^(?:suspend|halt)/i.test(talks[1])?" paused ":" started ")+(talks[2]||"")+"talks with "+place.get(target[1]),
      "Negotiations can change the timetable for a deal. No final terms are confirmed by this report.");
    if(/^(?:approves?|approved|aprueba|aprobado|autorise|autorisé) (?:el |the |un |une |le |a )?(?:first |primer |premier )?(?:blood test|test de sangre|test sanguin)\b/i.test(action))
      return decision(home,"Public health",home+" approved a blood test","Regulatory approval and availability are separate. Rollout dates and eligibility may vary.");
    const policy=action.match(/^(?:imposes|imposed|announces|announced|lifts|lifted|introduces|introduced|aprueba|impone|levanta|adopte|lève) (?:new |additional |nuevas |de nouvelles )?(sanctions|sanciones|tariffs|aranceles) (?:on|against|contra|a|à|contre) (.+)/i);
    const country=policy?.[2]?.match(destination);
    if(country&&home!==place.get(country[1])){
      const removal=/^(?:lift|levanta|lève)/i.test(policy[0]);
      const what=/^s/i.test(policy[1])?"sanctions":"tariffs";
      return decision(home,"Trade",home+(removal?" lifted ":" announced ")+what+" on "+place.get(country[1]),
        "Scope and timing determine which businesses and goods are affected.");
    }
  }
  const org=lead.replace(/^The /,"").split(" ")[0];
  const home=company.get(org);
  if(home){
    const tail=lead.slice(lead.indexOf(org)+org.length+1);
    const deal=tail.match(/^(?:has )?(buys|bought|acquires|acquired|agrees to buy|agreed to acquire|agreed to buy) (?:(?:[a-z-]+ ){0,3}(?:startup|company|firm|platform) )?([A-Z][A-Za-z0-9-]{2,18})(?= for | in a | at a |[.!]?$)/);
    if(deal&&(company.has(deal[2])||/ (?:startup|firm|company|platform) /.test(deal[0]))&&/^[A-Z][a-z]+(?:[A-Z][a-z]+)?$/.test(deal[2])&&!/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Europe|Asia|America|China|India|Japan|Germany|France|Canada)$/.test(deal[2]))
      return decision(home,"Business",org+(/^agree/.test(deal[1])?" agreed to acquire ":" acquired ")+deal[2],
        "The terms of the deal determine what changes for employees and customers.");
    const ai=tail.match(/^(?:has )?(releases|released|introduces|introduced|unveils|unveiled|launches|launched) (?:its |a |an |the )?(?:[a-z-]+ ){0,4}(AI model|AI assistant|AI chip|electric vehicle|electric car|satellite service|cloud service|smartphone)(?=[ .,!]|$)/);
    if(ai)return decision(home,"Product announcement",org+" introduced "+(/^[aeiou]/i.test(ai[2])?"an ":"a ")+ai[2],
      "The announcement alone does not establish pricing, rollout dates or availability in every market.");
    const cuts=tail.match(/^(?:has )?(cuts|cut|eliminates|eliminated|is cutting|announces cuts of) ([1-9]\d{0,2}(?:,\d{3}){0,2}) (?:jobs|positions)(?=[ .,!]|$)/i);
    if(cuts)return decision(home,"Business",org+" announced cuts affecting "+cuts[2]+" positions",
      "The timetable and which operations will be affected need separate confirmation.");
  }
}
