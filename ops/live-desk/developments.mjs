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
export function development(text,publisher){
  if(!publisher||blocked.test(text)||/\b(?:proposed|historical|recap|retrospective|past|previous|before|during|deny|didn't|speculation|reversed|falsely|incorrect|noted|this day|fiction|possible|threatens?|prepares?|weeks? ago|citing|attributed to)\b/i.test(text))return null;
  const lead=text.replace(/^LIVE:\s*/i,'').replace(/^(?:The |the )/,"").replaceAll("’","'");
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
