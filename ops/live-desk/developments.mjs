// Public facts only. Emit fixed Nordl wording, no excerpts or generated quotes.
// Generic developments stay on the strip. Only narrowly identified events
// may enter the player's independent corroboration check.
const actors = new Map([
  ["US","United States"],["U.S.","United States"],["United States","United States"],
  ["UK","United Kingdom"],["Britain","United Kingdom"],["EU","European Union"],
  ...["China","France","Germany","Japan","Russia","Ukraine","Israel","Iran","India","Pakistan",
    "Canada","Australia","Mexico","South Korea","North Korea","Turkey","Brazil","Taiwan",
    "Poland","Italy","Spain","Saudi Arabia","Norway","Sweden","Finland","Denmark",
    "Netherlands","Ireland","South Africa","Argentina","Indonesia","Thailand","Egypt",
    "Lebanon","Gaza","Syria","Venezuela","United Kingdom","European Union"].map(s=>[s,s])
]);
const names=[...actors.keys()].map(s=>s.replaceAll(".","\\.")).join("|");
const pair=new RegExp("^(?:The |the )?("+names+") (?:and|&) (?:the )?("+names+") (?:have )?(.+)$");
const action=new RegExp("^(?:The |the )?("+names+") (?:has )?(.+)$");
const pact=new RegExp("^("+names+")[–-]("+names+") (?:free )?trade (?:deal|agreement|pact) (?:was |has been )?signed(?=[ .,!]|$)","i");
const object=new RegExp("^(?:the )?("+names+")(?=[.,! ]|$)");
const banks=[
 ["Federal Reserve","United States",/^(?:Fed|Federal Reserve|US Federal Reserve) /i],
 ["Bank of England","United Kingdom",/^Bank of England /i],
 ["European Central Bank","Germany",/^(?:ECB|European Central Bank) /i],
 ["Bank of Japan","Japan",/^Bank of Japan /i],
 ["Bank of Canada","Canada",/^Bank of Canada /i],
 ["Reserve Bank of Australia","Australia",/^(?:RBA|Reserve Bank of Australia) /i],
 ["Norges Bank","Norway",/^Norges Bank /i]
];
const blocked=/[?“”"]|\b(?:unverified|unconfirmed|appears?|alleged|rumou?rs?|false|didn['’]t|hasn['’]t|isn['’]t|won['’]t|did not|no|not|never|reportedly|expects?|expected|may|might|could|would|should|likely|unlikely|if|plans?|proposes?|correction|retract\w*|denied|denies|according to|sources?|says?|said|told|via|opinion|analysis|last|yesterday|ago|earlier|previously|amid speculation|in 20\d\d|from 20\d\d|years? later|anniversary|satire|drills?|mock|fake|simulation|before|revers\w+|cancel\w+|postpon\w+|instead|except|unless|but|however)\b/i;
const fact=(area,topic,decision,why,confirm=false)=>({area,topic,decision,why,...(confirm?{}:{reportOnly:true})});
const labels=new Map([["Wall St","US stocks"],["Wall Street","US stocks"],["Dow","The Dow"],["Dow Jones","The Dow"],
  ["Nasdaq","The Nasdaq"],["S&P 500","The S&P 500"],["US stocks","US stocks"],["U.S. stocks","US stocks"]]);
// Distinguish a completed step from enactment, implementation or a ruling.
// Only publish fixed wording and validated fields. These forms are never
// sufficient to identify a shared event for an automatic map interruption.
const compactTreaty=new RegExp("^(?:The )?("+names+") and (?:the )?("+names+") (?:on (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) )?(?:inked|signed) a (?:free )?trade (?:agreement|deal|pact) reached earlier this year(?:, cementing their economic partnership[\\p{L} ,’-]{0,135})?[.!]?$","u");
const canadian=new Set(["Global News","CBC","The Globe and Mail","CTV News"]);
function completedStep(text,publisher){
  const lead=text.replace(/\s+(?:reut\.rs|globalnews\.ca|cbc\.ca|bloom\.bg)\/[a-zA-Z0-9._/-]+$/,"");
  // Require an explicit chamber or a US-specific institutional context.
  // Never treat a completed vote as a signed law.
  if(!blocked.test(lead)&&!/\b(?:past|incorrect|misleading|walks? back|untrue|repealed|previous|disputed|rejected|rejection|denial|fails?|failure|refuses?|to reconsider|in 20\d\d|retrospective|recap|proposal to|delayed|withdrawn)\b/i.test(lead)){
    const sent=lead.match(/^(?:The )?(?:US |U\.S\. )?(Senate|House|Congress) (?:sends|sent|has sent) (?:a |an |the )?(college sports|education|immigration|health care|energy|tax|defense|defence|budget|spending|transportation|disaster relief|foreign aid|farm|infrastructure) (overhaul|bill|package) to (?:the White House|(?:President )?(?:Donald )?Trump(?:['’]s desk)?|the US president)(?: for (?:his )?signature)?[.]?$/);
    if(sent)return fact("United States","Legislation","US lawmakers sent "+(/^[aeiou]/.test(sent[2])?"an ":"a ")+sent[2]+" measure to the president",
      "The measure has reached the presidential stage. A signature or veto requires separate confirmation.");
    const vote=lead.match(/^(?:The )?(?:(US |U\.S\. )?Senate) (?:has )?(?:approved|approves|passed|passes) (?:a |an |the )?(?:sweeping |major )?(?:overhaul of )?(college sports|energy|health care|tax|education|infrastructure|immigration) (?:bill|package|overhaul|reform)(?:[.]|$)/);
    if(vote&&vote[1])return fact("United States","Legislation","The US Senate approved a measure on "+vote[2],
      "A Senate vote alone does not establish a change in law. Check the final text and its effective date.");
    if(/^(?:The )?(?:US |U\.S\. )?Senate (?:has )?(?:confirmed|confirms) (?:more than |over )?[1-9]\d{0,2} of President (?:Donald )?Trump['’]s executive branch nominees(?: as Republicans [^.!?]{1,125})?[.]?$/.test(lead))
      return fact("United States","Politics","The US Senate confirmed a group of executive branch nominees",
        "Confirmation clears a step in the appointments process. The start dates for each office may differ.");
  }
  const trade=lead.match(compactTreaty);
  if(trade&&actors.has(trade[1])&&actors.has(trade[2])&&!/\b(?:no|never|not|failed|cancelled|doubts?|denied|fake|incorrect|reversed|according|if|unless|but|however|withdrawn|rumours?|retracted|unconfirmed)\b/i.test(lead)){
    const parties=[actors.get(trade[1]),actors.get(trade[2])].sort();
    if(parties[0]!==parties[1])return fact(parties[0],"Trade",parties.join(" and ")+" signed a trade agreement negotiated earlier this year",
      "Signing is one step. Importers need the start date and the tariff schedule to know which goods will cost less.");
  }
  const vote=lead.match(/^(?:The )?(Canadian Senate|Senate of Canada|Senate) (?:has )?passed Bill ([CS]-[1-9]\d{0,2}) without amendments by a vote of (\d{1,3}) to (\d{1,3})(?:, with ([a-z]+|\d{1,3}) abstentions?)?, and it now awaits royal assent[.]?$/i);
  if(vote&&(/Canada|Canadian/i.test(vote[1])||canadian.has(publisher))&&+vote[3]>+vote[4]&&+vote[3]+ +vote[4]<=105)
    return fact("Canada","Legislation","Canada’s Senate passed Bill "+vote[2].toUpperCase()+" by "+vote[3]+" votes to "+vote[4]+", without changes",
      "The bill still needs royal assent before it becomes law. Its provisions may take effect later.");
  const docket=lead.match(/^(?:The )?(?:US|U\.S\.) Supreme Court to (?:weigh|review|consider) (New Jersey|California|Texas|Florida|New York|Illinois|Oregon|Washington|Maryland|Massachusetts) (?:[a-z]{3,12} [a-z]{3,12} )?(restrictions|voting rules|tax rules|privacy law|election law)[.]?$/);
  if(docket&&!/\b(?:new|plans|rejecting|reject|blocking|block|allowing|banning|retaining|limit|repealing|ending|no|not|proposed|possible|potential|future|old|past|previous|withdrawn|rumored|rejected|lifting|loosening|expanding|easing|tightening|removing|ending)\b/i.test(lead))
    return fact("United States","Court review","The US Supreme Court is set to review "+docket[1]+" "+docket[2],
      "A review means the justices will consider the issue. The outcome is still open.");
  const rate=lead.match(/^(?:The )?(UK|US|Canada|Japan|Germany|France|India|Norway|Sweden|Australia)(?:['’]s)? (?:annual |annual consumer price )?inflation (rose|climbed|fell|slowed|eased|accelerated) to (\d{1,2}(?:\.\d)?)% in (January|February|March|April|May|June|July|August|September|October|November|December) from (\d{1,2}(?:\.\d)?)% (?:the previous month|a month earlier)[.]?$/);
  if(rate&&+rate[3]>0&&+rate[5]>0&&+rate[3]!==+rate[5]){
    const up=+rate[3]>+rate[5];
    if(up===/^(?:rose|climbed|accelerated)$/.test(rate[2]))return fact(actors.get(rate[1]),"Inflation",
      actors.get(rate[1])+" inflation "+(up?"rose":"slowed")+" to "+rate[3]+"% in "+rate[4]+", from "+rate[5]+"%",
      up?"The pace of price increases picked up. The effect on each household depends on what it buys.":
        "Prices are still rising overall. A slower rate means they are going up more gradually.");
  }
  const tax=lead.match(/^(Florida|California|Texas|Ohio|Colorado|Arizona) homeowners[’'] property taxes are (dropping|rising) after voters passed a constitutional amendment\. But local governments are cutting services(?: such as (library hours|school programs|bus routes|park maintenance)(?: and (scholarship programs|bus routes|park maintenance))?)?\.$/);
  if(tax)return fact("United States","Local government",tax[1]+" homeowners face "+(tax[2]==="dropping"?"lower":"higher")+" property taxes after a public vote",
    "Local governments are also cutting services."+(tax[3]?" The report cites "+tax[3]+(tax[4]?" and "+tax[4]:"")+".":" The impact depends on which local services residents use."));
  return null;
}
export function development(text,publisher){
  if(publisher){
    const step=completedStep(text,publisher);
    if(step)return step;
  }
  if(!publisher||blocked.test(text)||/\b(?:proposed|historical|recap|retrospective|past|previous|before|during|deny|didn't|speculation|reversed|falsely|incorrect|noted|this day|fiction|possible|threatens?|prepares?|weeks? ago|citing|attributed to)\b/i.test(text))return null;
  const lead=text.replace(/^LIVE:\s*/i,'').replace(/^(?:The |the )/,"").replaceAll("’","'");
  const alert=bulletin(lead);if(alert)return alert;
  // Distinguish an agreement to hear an appeal from a judgment. A
  // shared court alone does not establish that the cases are the same.
  const court=/^(?:(?:(?:U\.S\.|US) )?Supreme Court|SCOTUS) (?:has )?(?:(?:agrees|agreed|decides|decided) to (?:hear|review|take up)|takes up|took up)\b/i;
  const appeal=/^(?:(?:President |Donald )?Trump's (?:appeal|bid|challenge)) [^.?!]{1,110} (?:will be heard|will be reviewed) by (?:the )?(?:US |U\.S\. )?Supreme Court\b/i;
  if((court.test(lead)||appeal.test(lead))&&/\b(?:verdict|judg[e]?ment|appeal|challenge|case|bid)\b/i.test(lead)){
    const trump=/\b(?:Donald |President )?Trump(?:'s)?\b/.test(lead);
    const named=trump&&/\bE\.? Jean Carroll\b/i.test(lead)&&/\b(?:defamation|damages|civil judgment)\b/i.test(lead);
    const civil=/\b(?:civil judgment|civil verdict|defamation|damages)\b/i.test(lead);
    const explicit=/^(?:U\.S\. Supreme Court|US Supreme Court|SCOTUS)\b/.test(lead);
    const subject=["immigration","voting rights","antitrust","copyright","tariffs","privacy","free speech","abortion","climate","election law","asylum"].find(x=>new RegExp("\\b"+x+"\\b","i").test(lead));
    const who=trump?" involving Donald Trump":"";
    if(named||trump||explicit&&subject){
      const what=named?"the defamation case involving Donald Trump and E. Jean Carroll":
        (civil?"a civil case":subject?"a case about "+subject:"a case")+who;
      return fact("United States","Court review","The US Supreme Court agreed to review "+what,
        "The court accepted the case. Its decision on the merits is still pending.",named);
    }
  }
  const treaty=lead.match(pact);
  if(treaty&&actors.has(treaty[1])&&actors.has(treaty[2])&&
     !/\b(?:part|draft|claims?|ceremony|rumour|signing|pending|partly)\b/i.test(lead)){
    const parties=[actors.get(treaty[1]),actors.get(treaty[2])].sort();
    if(parties[0]!==parties[1])return fact(parties[0],"Trade",parties.join(" and ")+" signed a trade agreement",
      "The start date and the goods covered determine when importers see changes.",true);
  }
  const index=lead.match(/^(FTSE 100|Nikkei 225|DAX|CAC 40|Hang Seng|S&P 500|Dow Jones|Nasdaq) (rises|falls|climbs|slides|gains|drops)\b/i);
  if(index){
    const area=({"FTSE 100":"United Kingdom","Nikkei 225":"Japan",DAX:"Germany","CAC 40":"France","Hang Seng":"Hong Kong"})[index[1]]||
      (["S&P 500","Dow Jones","Nasdaq"].includes(index[1])?"United States":null);
    if(area)return fact(area,"Market session","The "+index[1]+" traded "+(/falls|slides|drops/i.test(index[2])?"lower":"higher"),
      "This is a reported market move. It can change before the close.");
  }
  const translatedFact=international(lead);
  if(translatedFact)return translatedFact;
  const both=lead.match(pair);
  if(both&&!/\b(?:except|partly|partial|suspend|end|broke|violat\w*|conditional|proposed|halted)\b/i.test(lead)){
    const a=actors.get(both[1]),b=actors.get(both[2]),verb=both[3];
    if(a===b)return null;
    const parties=[a,b].sort(),subject=parties.join(" and ");
    if(/^(?:exchange|exchanged|swap|swapped) (?:\d[\d,]* )?(?:prisoners|detainees)\b/i.test(verb))
      return fact(parties[0],"Prisoner exchange",subject+" exchanged detainees",
        "Further releases depend on a separate agreement or timetable.",true);
    if(/^(?:agree|agreed) (?:on |to )a (?:new )?ceasefire\b/i.test(verb))
      return fact(parties[0],"Diplomacy",subject+" agreed to a ceasefire",
        "The next question is when the ceasefire takes effect and whether both sides observe it.",true);
    if(/^(?:sign|signed) (?:a |an )?(?:new )?(?:free )?trade (?:deal|agreement|pact)\b/i.test(verb))
      return fact(parties[0],"Trade",subject+" signed a trade agreement",
        "The start date and the goods covered determine when importers see changes.",true);
    if(/^(?:resume|resumed|restart|restarted|begin|began) (?:direct )?(?:peace|trade|nuclear) talks\b/i.test(verb))
      return fact(parties[0],"Diplomacy",subject+" began a round of "+verb.match(/(peace|trade|nuclear) talks/i)[0].toLowerCase(),
        "Negotiations are underway. Any agreement would need separate confirmation.");
  }
  const solo=lead.match(action);
  if(solo){
    const area=actors.get(solo[1]),verb=solo[2];
    const trade=verb.match(/^(imposes?|imposed|lifts?|lifted) (?:new )?(?:economic )?sanctions on (.+)/i);
    if(trade){
      const target=trade[2].match(object),other=target&&actors.get(target[1]);
      if(other&&other!==area&&/^[.,!]?$/.test(trade[2].slice(target[0].length).trim()))
        return fact(area,"Trade",area+(/^lift/i.test(verb)?" lifted":" imposed")+" sanctions on "+other,
          "The measures apply to the parties named in the published sanctions order.");
    }
    if(/^(?:reopens|reopened) (?:its )?airspace(?: to (?:all )?civilian (?:flights|traffic))?[.!]?$/.test(verb))
      return fact(area,"Air travel",area+" reopened its airspace",
        "Airlines may need time to restore individual flights.");
    if(/^(?:parliament |lawmakers )(?:have )?(?:approved|passed|approve|pass) (?:the |a )?(?:new |national |annual )?budget\b/i.test(verb))
      return fact(area,"Budget","Lawmakers in "+area+" approved a budget",
        "The spending timetable depends on when the budget takes effect.");
  }
  for(const [name,area,pattern] of banks){
    if(!pattern.test(lead))continue;
    const tail=lead.replace(pattern,"");
    if(/^(?:(?:keeps?|kept|leaves?|left) (?:its )?(?:key |benchmark |policy |interest )*rates? (?:unchanged|steady|on hold)|(?:held|holds) (?:its )?(?:key |benchmark |policy |interest )*rates? (?:steady|unchanged|at \d+(?:\.\d+)?%))(?=[ .,]|$)/i.test(tail))
      return fact(area,"Rates on hold",name+" kept rates unchanged",
        "The policy rate stays at its previous level. Future decisions remain open.",true);
  }
  const market=lead.match(/^(Wall Street|Wall St|Dow Jones|Dow|Nasdaq|S&P 500|US stocks|U\.S\. stocks) (opens?|opened|closes?|closed) (higher|lower|flat|mixed)\b/i);
  if(market&&labels.has(market[1])){
    const opening=market[2].toLowerCase().startsWith("open");
    return fact("United States","Market session",labels.get(market[1])+(opening?" opened ":" closed ")+market[3].toLowerCase(),
      opening?"The opening move can change as trading continues.":"The session has ended. After-hours prices can move separately.");
  }
  return null;
}
// Narrow present or completed actions in the publisher's language.
// These facts can be shown with a link, never used to interrupt a scene.
const translated=[
  [/^(?:La |Le |L['’])?(France|Chine|Allemagne|Espagne|Russie|Ukraine|Italie|Inde|Iran|Japon|Royaume-Uni) (?:a )?(?:ferme|fermé) son espace aérien[.!]?$/iu,"Air travel","closed its airspace","Flight cancellations and diversions depend on the routes affected."],
  [/^(?:La |Le |L['’])?(France|Chine|Allemagne|Espagne|Russie|Ukraine|Italie|Inde|Iran|Japon|Royaume-Uni) (?:a )?(?:déclare|déclaré) l['’]état d['’]urgence[.!]?$/iu,"Public safety","declared a state of emergency","Local authorities set the scope and duration of emergency measures."],
  [/^(España|Francia|Rusia|Ucrania|China|Japón|India|Italia|Irán|Alemania|México|Argentina|Brasil) (?:cierra|cerró|ha cerrado) su espacio aéreo[.!]?$/iu,"Air travel","closed its airspace","Flight cancellations and diversions depend on the routes affected."],
  [/^(España|Francia|Rusia|Ucrania|China|Japón|India|Italia|Irán|Alemania|México|Argentina|Brasil) (?:declara|declaró|ha declarado) el estado de emergencia[.!]?$/iu,"Public safety","declared a state of emergency","Local authorities set the scope and duration of emergency measures."]
];
const translation={France:"France",Chine:"China",Allemagne:"Germany",Espagne:"Spain",Russie:"Russia",Ukraine:"Ukraine",Italie:"Italy",Inde:"India",Iran:"Iran",Japon:"Japan","Royaume-Uni":"United Kingdom",
  España:"Spain",Francia:"France",Rusia:"Russia",Ucrania:"Ukraine",China:"China",Japón:"Japan",India:"India",Italia:"Italy",Irán:"Iran",Alemania:"Germany",México:"Mexico",Argentina:"Argentina",Brasil:"Brazil"};
function international(lead){
  for(const [rx,topic,action,why] of translated){
    const area=translation[lead.match(rx)?.[1]];
    if(area)return fact(area,topic,area+" "+action,why);
  }
  if(/^(?:La BCE|La Banque centrale européenne|El BCE|El Banco Central Europeo) (?:maintient ses taux (?:directeurs )?inchangés|mantiene (?:sin cambios )?los tipos de interés sin cambios|mantiene sin cambios los tipos de interés)[.!]?$/iu.test(lead))
    return fact("Germany","Rates on hold","European Central Bank kept rates unchanged","The policy rate stays at its previous level. Future decisions remain open.");
  return null;
}

// Constrained event frames. Context never adds a claim about a specific outcome.
const regions=new Map(Object.entries({
  Ukraine:"Ukraine",Ucrania:"Ukraine",Gaza:"Gaza",Sudan:"Sudan",Soudan:"Sudan","Sudán":"Sudan",
  Lebanon:"Lebanon",Liban:"Lebanon","Líbano":"Lebanon",Syria:"Syria",Syrie:"Syria",Siria:"Syria",
  Israel:"Israel",Iran:"Iran",Myanmar:"Myanmar",Haiti:"Haiti",Yemen:"Yemen",Somalia:"Somalia"
}));
const civil=[
  [/^(?:Thousands of |Hundreds of )?(?:civilians|people|residents) (?:have |are )?(?:fled|flee|evacuated|displaced) (?:in|across|parts of|their homes in) ([\p{L}]+)/iu,"People have left their homes in "],
  [/^(?:Humanitarian )?[Aa]id (?:convoys?|trucks?) (?:have )?(?:arrived in|enter|entered|reach|reached) ([\p{L}]+)/u,"Aid deliveries reached "],
  [/^(?:Des )?[Cc]onvois humanitaires (?:arrivent|sont arrivés) (?:à|au|en) ([\p{L}]+)/u,"Aid deliveries reached "],
  [/^Llegan convoyes de ayuda humanitaria a ([\p{L}]+)/u,"Aid deliveries reached "],
  [/^(?:A |Un |El |Le )?(?:cease-?fire|cessez-le-feu|alto el fuego) (?:takes effect|comes into force|entre en vigueur|entra en vigor) (?:in|en|à|au) ([\p{L}]+)/iu,"A ceasefire has taken effect in "]
];
function bulletin(lead){
  if(/\b(?:tomorrow|next|scheduled|ahead of|rumored|rumoured|leak\w*|preview\w*|report:|claim\w*|ne|pas|demain|hier|pourrait|selon|ayer|según|mañana|al parecer|niega|nicht|morgen|soll|gestern)\b|[¿«»]/iu.test(lead))return null;
  for(const [pattern,label] of civil){
    const place=regions.get(lead.match(pattern)?.[1]);
    if(place && !/\b(?:at|on|by|later|midnight|tonight|starting|starts|from|will|après|desde|hoy)\b|\d{1,2}:\d\d/i.test(lead))
      return fact(place,"Civilian impact",label+place,"Conditions can vary across the region. Local access and the duration of any changes remain uncertain.");
  }
  const branded=lead.match(/^(Apple|Google|Microsoft|Samsung|Nvidia|OpenAI|Sony|Nintendo) (?:has )?(?:unveils|unveiled|announces|announced|introduces|introduced|launches|launched|releases|released) (?:its |the |new )*(iPhone \d{1,2}(?: Pro Max| Pro| Plus| Air)?|Pixel \d{1,2}(?: Pro XL| Pro|a)?|Galaxy S\d{2}(?: Ultra)?|GPT-\d(?:\.\d)?|GeForce RTX \d{4}(?: Ti)?|Surface Pro \d{1,2}|PlayStation \d(?: Pro)?|Switch \d)(?=$|[,!]|[.](?:\s|$)| (?:with|at|for|in) )/i);
  if(branded){
    const [,brand,name]=branded;
    const target={Apple:["iPhone","United States"],Google:["Pixel","United States"],Microsoft:["Surface","United States"],Samsung:["Galaxy","South Korea"],Nvidia:["GeForce","United States"],OpenAI:["GPT","United States"],Sony:["PlayStation","Japan"],Nintendo:["Switch","Japan"]}[brand];
    if(target&&name.startsWith(target[0]))return fact(target[1],"Product announcement",brand+" announced "+name,
      "The map marks the company's home country. Prices and release dates may vary by market.");
  }
  const rocket=lead.match(/^(SpaceX|Rocket Lab|Arianespace|ISRO) (?:has )?(?:launches|launched) (?:a |an |its )?(Falcon 9|Falcon Heavy|Electron|Ariane 6|PSLV|GSLV)\b(?: rocket)?(?: from| carrying| with| into|[.!]|$)/);
  if(rocket){
    const [,company,vehicle]=rocket;
    const place={"SpaceX":"United States","Rocket Lab":"United States","Arianespace":"France","ISRO":"India"}[company];
    if(({SpaceX:["Falcon 9","Falcon Heavy"],"Rocket Lab":["Electron"],Arianespace:["Ariane 6"],ISRO:["PSLV","GSLV"]})[company].includes(vehicle))
      return fact(place,"Spaceflight",company+" launched "+vehicle,"The map shows the operator's home country. Payload deployment needs separate confirmation.");
  }
  // National-level, attributed humanitarian reporting. Never emit unit,
  // position, weapon, attribution of responsibility or casualty counts.
  const incident=lead.match(/^[^.!?]{0,62}\b(?:kills?|injures?|wounds?) (?:\d+|one|two|three|four|five|several|multiple|dozens of) (UN peacekeepers?|aid workers?|civilians|journalists|medical workers)\b(?: and (?:injures?|wounds?) [\w ]{1,32})? in ([\p{L}]+)(?:,|\.|$)/iu);
  if(incident&&regions.has(incident[2])&&!/\b(?:after|since|will|warns?|fears?|attempts?|tries|threat|might|drill|risk|accused)\b/i.test(lead)){
    const place=regions.get(incident[2]);
    const group=/peacekeeper/i.test(incident[1])?"UN peacekeepers":/aid worker/i.test(incident[1])?"aid workers":incident[1].toLowerCase();
    return fact(place,"Civilian impact","Casualties reported among "+group+" in "+place,
      "This is a preliminary report. The number affected and the circumstances need independent confirmation.");
  }
  const displacement=lead.match(/^(?:Fighting|Violence|Conflict|Floods|Wildfires) (?:in ([\p{L}]+) )?(?:has |have )?(?:displaced|displaces) (?:more than |over |at least )?(?:\d[\d,]*|thousands of|hundreds of) (?:people|residents|civilians)(?: to flee)?(?: in ([\p{L}]+))?/iu);
  const displaced=regions.get(displacement?.[1]||displacement?.[2]);
  if(displaced)return fact(displaced,"Civilian impact","People have been displaced in "+displaced,
    "The number affected and the availability of shelter need further confirmation.");
  const lawsuit=lead.match(/^(?:The )?(?:US |U\.S\. )?(Justice Department|Federal Trade Commission|SEC|FTC|Department of Justice) (?:has )?(?:sues|sued|filed (?:a )?(?:lawsuit|suit) against) (Google|Apple|Amazon|Microsoft|OpenAI|Meta|Tesla|Nvidia|SpaceX|Samsung|Intel)(?:[, .!]|$)/);
  if(lawsuit)return fact("United States","Justice","The "+lawsuit[1]+" filed suit against "+lawsuit[2],
    "A lawsuit sets out allegations. The court has yet to determine liability.");
  const govt=lead.match(/^(US Senate|US House|U\.S\. Senate|U\.S\. House|European Parliament|UK Parliament|German parliament|French parliament|Bundestag) (?:has )?(?:passes|passed|approves|approved|adopts|adopted) (?:a |the |an )?(?:new )?(budget|spending|tax|energy|trade|emergency aid|climate|healthcare|immigration) (?:bill|package|plan)\b/i);
  if(govt){
    const place=/^(?:US|U\.S\.)/i.test(govt[1])?"United States":/European/i.test(govt[1])?"European Union":
      /French/i.test(govt[1])?"France":/UK/i.test(govt[1])?"United Kingdom":"Germany";
    return fact(place,"Budget","The "+govt[1]+" approved a measure on "+govt[2].toLowerCase(),
      "Further votes or formal approval may be needed before the measure can take effect.");
  }
  const legal=lead.match(/^(?:[A-Z][a-z]+|\d+) (?:US|U\.S\.) states (?:sue|sued|file suit against) .{0,55}\b(?:AI companies|AI giants|AI firms|artificial intelligence companies)\b/i);
  if(legal)return fact("United States","Justice","US states filed suit against artificial intelligence companies","The filings set out allegations. The courts have yet to determine liability.");
  const cabinet=lead.match(/^(?:Le gouvernement (français)|El Gobierno (español)|Die (Bundesregierung)) (?:a adopté|aprueba|ha aprobado|beschließt) (?:le budget|los presupuestos|den Haushalt)\b/i);
  if(cabinet){
    const place=cabinet[1]?"France":cabinet[2]?"Spain":"Germany";
    return fact(place,"Budget","The government of "+place+" approved a budget","Cabinet approval is one step. Parliamentary votes and implementation may still be pending.");
  }
  const power=lead.match(/^(?:Ukraine|Lebanon|Sudan|Gaza|Israel|Syria|Iran|Cuba|Spain|Portugal|France|Germany|India|Pakistan) (?:reports|faces|experiences|suffers) (?:a )?(?:major |widespread |nationwide )?(?:power outages?|blackouts?)\b/i);
  if(power)return fact(lead.split(" ")[0],"Power outages","Power disruptions were reported in "+lead.split(" ")[0],"The operator has the latest restoration times. A regional report does not establish a nationwide outage.");
  return null;
}
