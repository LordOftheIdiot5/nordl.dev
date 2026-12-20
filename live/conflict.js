/* A filtered view over the existing public World projections. No new fetches.
   "Reports" are source entries, never a count of distinct attacks or wars. */
(() => {
  "use strict";
  const themes={
    conflict:["Conflict","A report of violence alone does not establish who was responsible or a final toll."],
    people:["Civilians","The scale of disruption and the number of people needing help can change."],
    shipping:["Shipping","A vessel incident alone does not establish a closure of the wider shipping lane."],
    services:["Energy & travel","Check the operator for service restrictions and restoration times."],
    policy:["Diplomacy","An announced plan or decision does not establish implementation."]
  };
  const armed="Armed conflicts and attacks";
  const diplomacy=/\b(?:cease[- ]?fire|truce|peace talks|peace agreement|peacekeep\w*|prisoner exchange|sanctions?|arms embargo|withdrawal (?:of|from)|humanitarian pause|hostage release)\b/i;
  const ships=/\b(?:merchant ships?|cargo ships?|tankers?|commercial vessels?|vessels?|shipping lanes?|merchant vessels?|freighters?|piracy|ports?)\b/i;
  const utilities=/\b(?:power stations?|power plants?|power grid|electricity|substations?|blackouts?|power outages?|power cuts?|airspace|passenger flights?|gas supplies|oil terminals?)\b/i;
  const civilian=/\b(?:civilians?|people (?:are |were )?(?:killed|injured)|protesters?|hospitals?|displaced|refugees?|evacuat\w+|humanitarian aid|drinking water|aid convoys?|aid trucks?|schools?)\b/i;
  const movements=/\b(?:deploy\w*|troop (?:movements?|withdrawals?)|reinforcements?|warships?|military exercises?|troops?|manoeuvres?|maneuvers?|army units?|battalions?|peacekeeping missions?|submarines?|naval fleets?|regiments?|brigades?|combat aircraft|fighter jets?|soldiers?|military convoy\w*)\b/i;
  const seaNames=["Red Sea","Gulf of Aden","Black Sea","Gulf of Guinea","Arabian Sea","Persian Gulf","Strait of Hormuz","Strait of Malacca","Suez Canal","Panama Canal","Baltic Sea","Mediterranean","South China Sea","Indian Ocean"];
  // Military policy is drawn only from dated reporting. Keep the public
  // decision, never the original operational detail in the monitor.
  function policyBrief(t){
    if(/[?"“”]|\b(?:unconfirmed|denies|not|never|could|may|reportedly|allegedly|proposed|if|unless|false|correction|retracts|cancels|reverses|previously|but|however)\b/i.test(t))return;
    if(/^The United Nations Security Council (?:approves|adopts) (?:a plan|a resolution) for (?:the )?(?:gradual )?withdrawal of (?:the )?United Nations /i.test(t))
      return /withdrawal of the United Nations Interim Force in Lebanon\b/i.test(t)?
        "The UN Security Council approved a plan for UN peacekeepers to withdraw from Lebanon.":
        "The UN Security Council approved a withdrawal plan for a UN mission.";
    const m=t.match(/^(?:The )?(United States|United Kingdom|United Nations|France|Germany|Japan|India|Australia|Canada|Poland|Norway|Sweden|Finland|Ukraine|Russia|China|Israel|Iran|NATO) (announces|approves|authorizes) (?:the |a |an )?(?:planned |phased |gradual )?(withdrawal of troops|troop withdrawal|troop deployment|deployment of troops|joint military exercise|military exercise|peacekeeping mission)(?:[ .,]|$)/);
    if(!m)return;
    const actor=/^United /.test(m[1])?"The "+m[1]:m[1];
    const action=m[2]==="announces"?"announced":m[2]==="approves"?"approved":"authorized";
    const what=m[3].includes("withdrawal")?"troop withdrawal":m[3].includes("deployment")?"troop deployment":m[3];
    return actor+" "+action+" a "+what+".";
  }
  function classify(r,now){
    const t=r.title,topic=r.topic;
    if(!t||!r.citations?.length)return;
    const age=now-Date.parse(r.desk?r.indexed:r.day);
    if(!(age>=0&&age<(r.desk?1800000:72*3600000)))return;
    const tags=new Set();
    const policy=diplomacy.test(t);
    const military=movements.test(t)||/\b(?:military|forces?|contingent)\b/i.test(t)&&/\b(?:withdrawal|moves?|relocat\w*|station\w*|advance\w*)\b/i.test(t);
    // Calendar dates carry no hour. Leave at least one full day after
    // the end of the reporting date before showing military policy context.
    const policyTitle=military&&!r.desk&&age>=48*3600000?policyBrief(t):null;
    if(military&&!policyTitle)return;
    if(policy||military)tags.add("policy");
    if(topic===armed&&!military&&!policy)tags.add("conflict");
    if(!military){
      if(topic==="Maritime"||ships.test(t)&&(topic===armed||/\b(?:attacked|hijacked|piracy|seized)\b/i.test(t)))tags.add("shipping");
      if(topic==="Civilian impact"||civilian.test(t)&&(topic===armed||policy||/\b(?:war|conflict|displacement|fighting)\b/i.test(t)))tags.add("people");
      if(["Power outages","Air travel","Transport disruption"].includes(topic)||utilities.test(t)&&(topic===armed||/\b(?:attacks?|closures?|closed|suspended|outage)\b/i.test(t)))tags.add("services");
    }
    if(!tags.size)return;
    const theme=["policy","shipping","services","people","conflict"].find(k=>tags.has(k));
    const subject=themes[theme][0];
    const caution=r.meaning||(theme==="services"&&/power stations?|substations?/i.test(t)?
      "An attack on a power station does not establish how many customers lost electricity.":themes[theme][1]);
    // Service disruptions and unassigned explosions may have non-conflict causes.
    const unlinked=topic!==armed&&!policy;
    return {theme,tags:[...tags],subject,caution,unlinked:unlinked&&!military,military,policyTitle};
  }
  function prepare(news,regions,now=Date.now()){
    const out=[],seen=new Set();
    for(const r of news){
      const meta=classify(r,now);
      if(!meta)continue;
      const key=r.citations[0].url;
      if(seen.has(key))continue;
      seen.add(key);
      const seas=seaNames.filter(n=>r.title.includes(n));
      let place=r.place;
      if(!r.desk){
        const names=Object.keys(regions).filter(n=>new RegExp("\\b"+n+"\\b").test(r.title));
        // A government or an actor named in a report need not be the location.
        const loc=names.filter(n=>new RegExp("\\b(?:in|across|near|off|over|outside|through) (?:the )?(?:[^,.;]{1,48}, )?"+n+"\\b","i").test(r.title));
        // Country after a chain of administrative districts, or an
        // unambiguous geographic expression. Never assign by nationality.
        const tail=names.filter(n=>r.title.endsWith(", "+n+".")&&/\b(?:in|across|near) [^.;]{1,125}, (?:[^,.;]+ )?(?:District|Province|County), [^,.;]+\.$/.test(r.title));
        const mapped=/\bin Khan Younis\b/i.test(r.title)?"Gaza":/\bin Yemeni waters\b/i.test(r.title)?"Yemen":null;
        const possible=new Set([...loc,...tail,...(mapped?[mapped]:[])]);
        place=meta.theme==="shipping"&&seas.length===1&&new RegExp("\\b(?:in|near|across) (?:the )?"+seas[0]+"\\b","i").test(r.title)?
          seas[0]:possible.size===1?[...possible][0]:null;
      }
      if(meta.military||meta.theme==='policy')place=null;
      out.push({...r,title:meta.policyTitle||r.title,place,at:regions[place],monitor:meta});
    }
    return out.sort((a,b)=>Number(!!a.old)-Number(!!b.old)||Number(!!b.desk)-Number(!!a.desk)||
      (b.indexed||b.day).localeCompare(a.indexed||a.day));
  }
  if(typeof module!=="undefined")module.exports={prepare,classify};
  else window.NordlConflict={prepare,themes};
})();