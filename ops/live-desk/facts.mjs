// Convert an explicit action and place to Nordl text. A local incident
// may be reported, but a shared country alone never identifies that incident.
const aliases={
 "US":"United States","U.S.":"United States","UK":"United Kingdom",
 "Minnesota":"United States","Florida":"United States","California":"United States",
 "Texas":"United States","New York":"United States","Washington DC":"United States",
 "London":"United Kingdom","Tokyo":"Japan","Toronto":"Canada","Paris":"France",
 "Berlin":"Germany","Sydney":"Australia","Hong Kong":"China","Kyiv":"Ukraine",
 "Gaza City":"Gaza","Beirut":"Lebanon","Tehran":"Iran","Taipei":"Taiwan",
 "Brisbane":"Australia","Melbourne":"Australia","Vancouver":"Canada","Ottawa":"Canada",
 "Dublin":"Ireland","Madrid":"Spain","Brussels":"Belgium","Rome":"Italy","Lisbon":"Portugal",
 "Delhi":"India","Mumbai":"India","Chennai":"India","Kolkata":"India","Jakarta":"Indonesia",
 "Chicago":"United States","Los Angeles":"United States","Seattle":"United States","Atlanta":"United States",
 "Manila":"Philippines","Shanghai":"China","Beijing":"China","Bangkok":"Thailand",
 "Hamburg":"Germany","Rotterdam":"Netherlands","Barcelona":"Spain","Manchester":"United Kingdom",
 "Boston":"United States","Houston":"United States","San Francisco":"United States","Miami":"United States",
 "Montreal":"Canada","Osaka":"Japan","Bengaluru":"India","Karachi":"Pakistan",
 "Balochistan":"Pakistan","Oslo":"Norway","Seoul":"South Korea"
};
const local=[
  ["Mine accident",/\b(?:coal |gold |copper )?mine\b/i,/\b(?:mine (?:explosion|blast)|(?:explosion|blast) (?:inside|at|in) (?:an? |the )?(?:underground )?(?:coal |gold |copper )?mine|mine (?:in [^,;]{1,32} )?(?:after|following) (?:a |an )?(?:massive )?(?:explosion|blast))\b/i,"An explosion was reported at a mine in "],
  ["Mine accident",/\b(?:coal |gold |copper )?mine\b/i,/\b(?:collapse|collapsed|caves in)\b/i,"A mine collapse was reported in "],
  ["Public safety",/\b(?:assailants|attackers|gunmen|militants|separatists)\b/i,/\battack(?:ed)? (?:a |the )?(?:highway|road)\b/i,"An attack was reported on a road in "],
  ["Transport disruption",/\b(?:railway|railroad|passenger train|train)\b/i,/\b(?:derailed|derails|derailment)\b/i,"A train derailment was reported in "],
  ["Transport disruption",/\b(?:bridge)\b/i,/\bbridge (?:has )?collapse[ds]\b/i,"A bridge collapsed in "],
  ["Air travel",/\bairport\b/i,/\b(?:flights (?:have been |were |are )?(?:halted|suspended)|halts flights|suspends flights)\b/i,"An airport suspended flights in "],
  ["Public safety",/\b(?:police|authorities|officials)\b/i,/\b(?:investigating|investigate|investigation into) (?:a |the )?(?:deadly |fatal |mass )?shooting\b/i,"Authorities are investigating a shooting in "],
  ["Power outages",/\b(?:power|electricity)\b/i,/\b(?:outage|blackout) (?:leaves|hits|affects)|without (?:power|electricity)\b/i,"A power outage was reported in "],
  ["Flooding",/\bflood(?:s|ing)?\b/i,/\b(?:prompt|trigger|force)[ds]? (?:mass )?evacuations\b/i,"Flooding prompted evacuations in "],
  ["Wildfires",/\b(?:wildfires?|bushfires?)\b/i,/\b(?:prompt|trigger|force)[ds]? (?:mass )?evacuations\b/i,"Wildfire evacuations were reported in "],
  ["Industrial fire",/\b(?:refinery|factory|warehouse)\b/i,/\b(?:catches fire|caught fire|fire (?:breaks out |broke out )?at)\b/i,"A fire was reported at an industrial site in "],
  ["Public safety",/\b(?:school|campus)\b/i,/\b(?:investigating|investigate) (?:a |the )?(?:deadly |fatal )?attack at\b/i,"An attack at a school is under investigation in "]
];
export function extractor(countries){
  const names=[...new Set([...countries,...Object.keys(aliases)])].sort((a,b)=>b.length-a.length);
  const region=new RegExp("\\b("+names.map(n=>n.replaceAll(".","\\.")).join("|")+")(?=\\s|[.,’':;]|$)","g");
  return function fact(text){
    if(/\b(?:never|didn['’]t|hasn['’]t|wasn['’]t|isn['’]t|weren['’]t|haven['’]t|not|no|denied|denies|averted|despite|planned|threatens?|fears?|could|expected|reportedly|potential|alleged|allegedly|threat|awaits?|claims?|false|hoax|drill|simulation|if|after reports|last|yesterday|ago|months?|years?|anniversary|revisits?|previously|before|during the trial|trial over|202\d)\b|[?"“”]/i.test(text))return null;
    const clause=text.split(/(?:[.!?] (?=[A-Z])|; | — |\shttps?:\/\/)/)[0].replace(/^the /i,"");
    const matches=[...clause.matchAll(region)].map(m=>m[1]);
    const areas=new Set(matches.map(n=>aliases[n]||n));
    const one=(area,topic,decision)=>({area,topic,decision,reportOnly:true});
    if(/^(?:US |U\.S\. )?FDA (?:declines to approve|rejects|turns down) [^.;]{1,70}\b(?:medicine|drug|treatment)\b/i.test(clause))
      return one("United States","Public health","US regulators declined a drug approval request");
    if(areas.size!==1)return null;
    const area=[...areas][0],place=matches.find(n=>aliases[n]&&n.length>4)||area;
    const lead=matches[0],rest=clause.slice(lead.length).replace(/^[’']s /," ").trim();
    if(clause.startsWith(lead)){
      if(/^(?:government |authorities )?(?:has |have )?(?:closed|shut|shut down) (?:its |the |all )?airspace\b/i.test(rest)&&!/\b(?:to|part|some|portion|except|only)\b/i.test(rest)&&!aliases[lead])
        return {area,topic:"Air travel",decision:"Airspace closure reported in "+area};
      if(/^(?:government )?(?:has )?declared (?:a )?(?:national )?state of emergency\b/i.test(rest)&&!aliases[lead])
        return {area,topic:"Public safety",decision:"State of emergency declared in "+area};
      if(/^(?:federal |state )?prosecutors (?:have )?charged (?:an? |the )?(?:US |U\.S\. )?border patrol agent\b/i.test(rest))
        return one(area,"Justice","Prosecutors in "+place+" filed charges against a Border Patrol agent");
      if(/^(?:district |supreme |high |appeals )?court (?:has )?acquitted\b/i.test(rest))
        return one(area,"Justice","A court in "+place+" issued an acquittal");
      if(/^(?:government )?(?:has )?(?:announced|announces) (?:a |an )?(?:national |nationwide )?(?:prisoner )?amnesty\b/i.test(rest))
        return one(area,"Justice","An amnesty was announced in "+place);
      if(/^(?:government )?(?:has )?(?:lifted|lifts) (?:a |its |the )?(?:national |nationwide )?state of emergency\b/i.test(rest))
        return one(area,"Public safety","The state of emergency was lifted in "+place);
    }
    if(/\b(?:prevents?|denounced|memorial|remember|honou?rs?|fled|lawsuit|suspect|charges|thwarted|accused|death toll from last|concerns?|blames?|condemns?)\b/i.test(clause))return null;
    if(!clause.startsWith(lead)&&!matches.some(n=>clause.includes("in "+n)||clause.includes("in the "+n)||clause.includes("in eastern "+n)||clause.includes("in western "+n)||clause.includes("in northern "+n)||clause.includes("in southern "+n)))return null;
    // Named built infrastructure and explicit actions qualify for the
    // developing strip only. Never corroborate a local outage by country.
    if(!/\b(?:may|might|would|should|risk|warning|warns?|possible|planned|set to|will|due to start|unlikely|staged|test|lifted|averted|prevented|avoided|reopened|ends?|restored|unverified|unconfirmed|disputed|accused|denied|refutes?|amid|fear|despite|near|denies|after|about|as if)\b/i.test(clause)){
      const actions=[
        ["Elections",/\b(?:prime minister|president) (?:has )?(?:called|calls) (?:a |an )?(?:snap|early) (?:general )?election\b/i,"An early election was called in "],
        ["Maritime",/\b(?:container ship|cargo ship|oil tanker|passenger ferry) (?:has )?(?:sunk|sank|sinks|capsized|capsizes)\b/i,"A ship sank or capsized in "],
        ["Severe weather",/\b(?:tornado|typhoon|hurricane|cyclone) (?:[A-Za-z-]+ )?(?:has )?(?:hit|hits|struck|strikes)\b/i,"Severe weather struck in "],
        ["Public safety",/\b(?:authorities|officials) (?:have )?(?:issued|issue) (?:a |an )?(?:mandatory )?evacuation order\b/i,"Authorities issued an evacuation order in "],
        ["Transport disruption",/\b(?:bridge|tunnel|railway line) (?:has been |was |is )closed to (?:all )?traffic\b/i,"A transport link closed to traffic in "],
        ["Power outages",/\b(?:power outage|blackout|power cuts?) (?:has |have )?(?:left|leaves) [^,.;]{1,34} without (?:electricity|power)\b/i,"A power outage affected customers in "],
        ["Industrial fire",/\b(?:explosion|blast) (?:has )?(?:hit|hits|rocked|rocks) (?:a |an |the )?(?:refinery|oil refinery|gas terminal|power plant|chemical plant)\b/i,"An explosion was reported at an industrial site in "],
        ["Maritime",/\b(?:cargo ship|container ship|tanker|passenger ferry) (?:has )?(?:run aground|ran aground|runs aground)\b/i,"A vessel ran aground in "],
        ["Maritime",/\b(?:cargo ship|container ship|tanker|passenger ferry) (?:has )?(?:collided|collides) with (?:a |an |another )(?:ship|vessel|ferry|tanker|cargo ship)\b/i,"Two vessels collided in "],
        ["Severe weather",/\b(?:typhoon|hurricane|cyclone) (?:[A-Za-z-]+ )?(?:has )?(?:made|makes) landfall\b/i,"A tropical storm system made landfall in "],
        ["Severe weather",/\b(?:tornado|tornadoes) (?:have |has )?(?:touched down|tore through|struck)\b/i,"Tornado activity was reported in "],
        ["Transport disruption",/\b(?:landslide|landslip) (?:has )?(?:blocked|blocks|closed|closes) (?:the |a )?(?:highway|railway|motorway|main road)\b/i,"A landslide disrupted transport in "],
        ["Air travel",/\b(?:air traffic|flight operations) (?:has been |have been |were |was )suspended at (?:the |an )?(?:[\w-]+ ){0,3}airport\b/i,"Airport operations were suspended in "],
        ["Public safety",/\b(?:authorities|officials) (?:have )?ordered (?:the )?evacuation(?:s)? (?:of|in)\b/i,"Authorities ordered evacuations in "],
        ["Power outages",/\b(?:storm|typhoon|hurricane|snowstorm) (?:[a-z-]+ )?(?:has )?(?:knocked out|knocks out|cut|cuts) (?:electricity|power) to\b/i,"A storm disrupted power in "],
        ["Transport disruption",/\b(?:port|harbou?r) (?:was |is |has been )closed to (?:all )?(?:shipping|vessel traffic)\b/i,"A port closed to shipping in "],
        ["Transport disruption",/\b(?:rail|railway|railroad|train) (?:traffic|services?) (?:was |is |has been |have been |were |are )halted\b/i,"Rail traffic was halted in "],
        ["Industrial fire",/\bfire (?:broke|breaks) out (?:at|inside) (?:a |an |the )?(?:gas terminal|oil depot|battery plant|power plant|substation)\b/i,"A fire was reported at an energy facility in "],
        ["Power outages",/\b(?:grid failure|grid outage) (?:has )?(?:left|leaves|cut off) [^,.;]{1,30} without (?:electricity|power)\b/i,"A grid failure disrupted power in "],
        ["Flooding",/\b(?:floods?|flooding) (?:have |has )?(?:forced|prompted) (?:the )?closure of (?:a |the )?(?:roads?|railways?|airports?)\b/i,"Flooding disrupted transport in "],
        ["Power outages",/\b(?:power cut|blackout|power outage|electricity outage) (?:has )?(?:hit|hits|disrupted|disrupts|struck|affected|affects)\b/i,"Electricity disruption reported in "],
        ["Industrial fire",/\b(?:power (?:plant|station)|electrical substation|oil refinery) (?:has )?(?:caught|catches) fire\b/i,"A fire was reported at an energy facility in "],
        ["Transport disruption",/\b(?:port|harbou?r) (?:has |temporarily )?(?:suspended|suspends|halted|halts) (?:all )?(?:shipping|operations|vessel traffic)\b/i,"A port suspended operations in "],
        ["Transport disruption",/\b(?:ferry|rail|train) services (?:were |are |have been )suspended\b/i,"Transport services were suspended in "],
        ["Air travel",/\b(?:airport (?:has )?(?:cancelled|canceled|cancels|suspended) (?:all )?flights|flights (?:have been |are |were )grounded at (?:the )?(?:[\w-]+ ){0,3}airport)\b/i,"Flight disruption was reported in "],
        ["Flooding",/\b(?:flash floods?|flooding) (?:have |has )?(?:hit|hits|struck|inundated)\b/i,"Flooding was reported in "]
      ];
      for(const [topic,rx,what] of actions)if(rx.test(clause))return one(area,topic,what+place);
    }
    for(const [topic,subject,verb,what] of local){
      if(subject.test(clause)&&verb.test(clause))return one(area,topic,what+place);
    }
    return null;
  };
}
