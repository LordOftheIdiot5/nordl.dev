/* Editorial snapshot. No agency/player requests. Coordinates represent regions only. */
(() => {
  "use strict";
  const missions = [
    {name:"MetOp-SG-B1", provider:"Arianespace", vehicle:"Ariane 6", region:"Kourou, French Guiana", at:[5.2,-52.8],
      scheduled:"2026-12-18T00:36:00Z", reviewed:"2026-12-16", source:"Arianespace",
      summary:"A new weather satellite for Europe",
      detail:"MetOp-SG-B1 will measure winds and precipitation to help improve weather forecasts. ESA plans coverage from 00:10 UTC on 18 December. Liftoff time may change.",
      url:"https://newsroom.arianespace.com/arianespace-to-launch-europes-metop-sgb1-weather-satellite-aboard-ariane-6-on-17-december-2026/",
      watch:"https://www.esa.int/et/articles/about-us/directorates/earth-observation-programmes/meteorological-missions/metop-second-generation/watch-live-metop-sg-b1-launch-on-ariane-6"},
    {name:"MUSE", provider:"SpaceX", vehicle:"Falcon 9", region:"Vandenberg, California", at:[34.7,-120.6],
      target:"No earlier than late 2027", reviewed:"2026-12-16", reviewBy:"2027-01-15T00:00:00Z",
      summary:"A new view of the Sun", detail:"NASA plans to study how the Sun’s outer atmosphere heats up. MUSE’s instruments have been assembled. The launch date can still change.",
      url:"https://science.nasa.gov/blogs/muse/2026/12/15/nasas-muse-targets-late-2027-launch-assembles-key-instruments/"},
    {name:"Crew-9", provider:"SpaceX", vehicle:"Falcon 9", region:"Cape Canaveral, Florida", at:[28.5,-80.6],
      launched:"2024-09-28T17:17:00Z", summary:"A new departure point for crews",
      detail:"Two people launched toward the International Space Station. It was the first crewed flight from Cape Canaveral’s Space Launch Complex 40.",
      url:"https://www.nasa.gov/news-release/liftoff-nasas-spacex-crew-9-launches-to-international-space-station/"},
    {name:"Peregrine", provider:"ULA", vehicle:"Vulcan", region:"Cape Canaveral, Florida", at:[28.5,-80.6],
      launched:"2024-01-08T07:18:00Z", summary:"Vulcan’s first flight",
      detail:"The first Vulcan rocket carried a robotic lunar lander. This record covers liftoff only. Peregrine did not reach the lunar surface.",
      url:"https://www.nasa.gov/news-release/nasa-science-heads-to-moon-on-first-us-private-robotic-artemis-flight/"},
    {name:"CAPSTONE", provider:"Rocket Lab", vehicle:"Electron", region:"Māhia, New Zealand", at:[-39.2,177.9],
      launched:"2022-06-28T09:55:00Z", summary:"Testing a route around the Moon",
      detail:"A small spacecraft left New Zealand to test a lunar orbit proposed for Gateway, a space station designed for missions to the Moon.",
      url:"https://www.nasa.gov/news-release/capstone-launches-to-test-new-orbit-for-nasas-artemis-moon-missions/"},
    {name:"Webb", provider:"Arianespace", vehicle:"Ariane 5", region:"Kourou, French Guiana", at:[5.2,-52.8],
      launched:"2021-12-25T12:20:00Z", summary:"An infrared observatory lifts off",
      detail:"The James Webb Space Telescope began its journey from French Guiana. Its infrared instruments help astronomers see some of the earliest galaxies.",
      url:"https://science.nasa.gov/mission/webb/launch/"}
  ];
  const $ = id => document.getElementById(id);
  const archiveDate = m => m.launched.slice(0,10);
  const current = m => m.dynamic ?
    (Date.now()-Date.parse(m.dynamic)<12*3600000 && +m.target.match(/\b20\d\d\b/)[0]>=new Date().getUTCFullYear()) :
    !!m.launched || (Date.now() >= Date.parse(m.reviewed) && Date.now() < Date.parse(m.scheduled || m.reviewBy));
  const timing = m => m.target || (m.launched || m.scheduled).slice(0,16).replace("T"," · ") + " UTC";
  const source = m => m.source || "NASA";
  let selected, choose, cursor = 0, available;
  const sortByTarget = (a,b) => {
    const rank = m => m.scheduled ? Date.parse(m.scheduled) : m.source==="SpaceX" ? Date.parse(m.reviewBy) : m.target ? Number.MAX_SAFE_INTEGER : Infinity;
    return rank(a) - rank(b);
  };
  missions.sort(sortByTarget);
  // NASA Live, checked 20 Dec. This clock is for the programme, never a launch.
  const cast={id:"R19FrlmQu7I",label:"Crew-13 · Port relocation",start:Date.parse("2026-12-21T11:00:00Z")};
  function coverage(now=Date.now()){
    return web&&now>=Date.parse("2026-12-20T00:00:00Z")&&now<cast.start+2*3600000?cast:null;
  }
  function clock(ms){
    return Math.floor(ms/3600000)+"h "+String(Math.floor(ms/60000)%60).padStart(2,"0")+"m "+String(Math.floor(ms/1000)%60).padStart(2,"0")+"s";
  }
  function countdown() {
    if(web){
      const b=$("orbitalCast");
      b.hidden=!coverage();
      if(!b.hidden){
        const diff=cast.start-Date.now();
        b.textContent="▶ "+cast.label+" · NASA coverage "+(diff>0?"in "+clock(diff):"scheduled 11:00 UTC");
      }
    }
    const el = $("launchCountdown");
    const ms = Date.parse(selected?.scheduled) - Date.now();
    el.hidden = !(ms > 0);
    if (el.hidden) { el.textContent = ""; return; }
    const minutes = Math.floor(ms / 60000);
    const time = minutes ? Math.floor(minutes / 60) + "h " + String(minutes % 60).padStart(2,"0") + "m" : "Under 1 min";
    const text = web?"T− "+clock(ms)+" · Target only, subject to change":time + " to scheduled time · Unconfirmed";
    if (text !== el.textContent) el.textContent = text;
  }
  function select(m) {
    selected = m;
    countdown();
    available = missions.filter(current).length;
    if (web) {
      $("missionHint").hidden=false;
      $("missionHint").textContent=available+" missions · Scroll to explore plans and past launches";
    }
    if(web){
      $("spaceVideo").textContent=m.launched?"▶ Space cameras":m.provider==="SpaceX"?"▶ SpaceX links & cameras":"▶ Coverage & cameras";
    }
    $("launchType").textContent = m.launched ? "Archive  /  Liftoff" : m.scheduled ? "Scheduled  /  Subject to change" : "Planned  /  Date uncertain";
    $("launchName").textContent = m.name;
    $("launchTime").textContent = timing(m);
    $("launchStory").textContent = m.summary;
    $("launchDetail").textContent = m.detail;
    $("launchRegion").textContent = (m.lunar?"Destination · ":"")+m.region;
    $("launchVehicle").textContent = m.provider + "  /  " + m.vehicle;
    $("launchSource").textContent = m.launched ? "NASA launch record ↗" : source(m) + " · checked " + m.reviewed + " ↗";
    $("launchSource").href = m.url;
    $("launchWatch").hidden=m.source==="SpaceX";
    $("launchWatch").textContent = m.watch ? "ESA live coverage ↗" : "NASA live schedule ↗";
    $("launchWatch").href = m.watch || "https://www.nasa.gov/live/";
    $("launchTag").textContent = m.region.split(",")[0];
    [...$("launchList").children].forEach((button,i) => {
      button.hidden = !current(missions[i]);
      button.setAttribute("aria-pressed", String(missions[i] === m));
      if (web && missions[i] === m && !$("launchList").hidden) {
        const list=$("launchList");
        const y=button.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if (y<0 || y+button.offsetHeight>list.clientHeight) list.scrollTop+=y;
      }
    });
  }
  // Web programme only. Match reviewed mission, location and rocket together.
  const profiles = {
    "COSI":["Cape Canaveral Space Force Station, FL",[28.5,-80.6],"Where elements form","A gamma-ray telescope will look for the signatures of elements created by stars."],
    "JPSS-4":["Vandenberg Space Force Base, CA",[34.7,-120.6],"Weather from pole to pole","Global observations from polar orbit will help forecasters track developing weather."],
    "NEO Surveyor":["Cape Canaveral Space Force Station, FL",[28.5,-80.6],"Searching for near-Earth objects","An infrared telescope will search for asteroids and comets passing near Earth."]
  };
  const web = document.body.dataset.layout==="fluid";
  if (web) missions.push({
    name:"NISAR", provider:"ISRO", vehicle:"GSLV", region:"Sriharikota, India", at:[13.7,80.2],
    launched:"2025-07-30T12:10:00Z", summary:"Measuring changes on Earth",
    detail:"India and the United States launched a radar observatory to measure how land and ice move over time.",
    url:"https://www.nasa.gov/news-release/nasa-isro-satellite-lifts-off-to-track-earths-changing-surfaces/"
  });
  if (web) missions.push({
    name:"Starlink",provider:"SpaceX",vehicle:"Falcon 9",region:"Vandenberg, California",at:[34.7,-120.6],
    target:"18 December 2026 · Date only",reviewed:"2026-12-16",reviewBy:"2026-12-18T00:00:00Z",
    source:"SpaceX",summary:"More satellites for the Starlink network",
    detail:"SpaceX lists a California launch from SLC-4E. Check the operator for timing and changes.",
    url:"https://www.spacex.com/launches/"
  });
  const moreFlights=[
    ["artemis-iv","Artemis IV","NASA","SLS · Orion","Kennedy Space Center",[28.6,-80.6],
      "A planned lunar landing","NASA plans to send four astronauts toward the Moon. The launch year is a target, not a confirmed date."],
    ["nasas-boeing-starliner-1","Starliner-1","ULA","Atlas V","Cape Canaveral",[28.5,-80.6],
      "A cargo flight to the space station","Boeing plans an uncrewed mission to test Starliner and deliver supplies to the station."],
    ["artemis-iii-launch","Artemis III","NASA","SLS · Orion","Kennedy Space Center",[28.6,-80.6],
      "Testing the next step toward the Moon","Four astronauts are scheduled to test operations in Earth orbit ahead of future lunar landings."],
    ["clps-flight-blue-origins-blue-moon-mark-1","Blue Moon MK1","Blue Origin","New Glenn","Cape Canaveral",[28.5,-80.6],
      "A delivery near the lunar south pole","Blue Origin plans to land science instruments and demonstrate technology for later crewed missions."]
  ];
  // Destination-only profiles do not imply a launch pad, route or telemetry.
  const lunar=[
    ["clps-flight-astrobotics-griffin-mission-one","Griffin-1","Voyager","Nobile Crater","Testing lunar mobility","The FLIP rover will test how vehicles can travel near the Moon’s south pole."],
    ["clps-flight-intuitive-machines-im-3","IM-3","Intuitive Machines","Lunar surface","Lunar Vertex","The Nova-C lander will carry the Lunar Vertex investigation and experiments from international partners."],
    ["clps-flight-intuitive-machines-im-4-2","IM-4","Intuitive Machines","Mons Mouton","Science near the south pole","The lander will take scientific instruments and technology to a mountain near the Moon’s south pole."],
    ["clps-flight-firefly-aerospaces-blue-ghost-mission-2","Blue Ghost 2","Firefly Aerospace","Lunar far side","Beyond Earth’s view","The mission will deliver science and technology to the side of the Moon that faces away from Earth."]
  ];
  function updatePlans(plans, calendar) {
    if (!web) return;
    const next = missions.filter(m=>!m.dynamic);
    if (plans) for (const r of plans.data.items) {
      const profile = Object.hasOwn(profiles,r.title) && profiles[r.title];
      if (!profile || profile[0]!==r.site || r.vehicle!=="SpaceX Falcon 9") continue;
      next.push({name:r.title, provider:"SpaceX", vehicle:"Falcon 9", region:r.site, at:profile[1],
        target:r.window, summary:profile[2], detail:profile[3], url:r.url,
        dynamic:plans.retrievedAt, reviewed:plans.retrievedAt.slice(0,10)});
    }
    const cargo=calendar?.data.items.find(m=>m.url==="https://www.nasa.gov/event/jaxa-htv-x2/");
    if (cargo) next.push({name:"HTV-X2",provider:"JAXA",vehicle:"Station cargo",region:"Tanegashima, Japan",at:[30.4,131],
      target:cargo.window, summary:"Cargo for the space station",
      detail:"Japan plans to deliver scientific experiments and supplies to the crew in orbit.",
      url:cargo.url, dynamic:calendar.retrievedAt, reviewed:calendar.retrievedAt.slice(0,10)});
    for(const [slug,name,provider,vehicle,site,at,summary,detail] of moreFlights){
      const entry=calendar?.data.items.find(m=>m.url==="https://www.nasa.gov/event/"+slug+"/");
      if(entry) next.push({name,provider,vehicle,region:site+", Florida",at,summary,detail,
        url:entry.url,target:entry.window,dynamic:calendar.retrievedAt,reviewed:calendar.retrievedAt.slice(0,10)});
    }
    for(const [slug,name,provider,region,summary,detail] of lunar){
      const entry=calendar?.data.items.find(m=>m.url==="https://www.nasa.gov/event/"+slug+"/");
      if(entry)next.push({lunar:true,name,provider,vehicle:"Lunar lander",region,summary,detail,
        url:entry.url,target:entry.window,dynamic:calendar.retrievedAt,reviewed:calendar.retrievedAt.slice(0,10)});
    }
    missions.splice(0,missions.length,...next.sort(sortByTarget));
    buttons();
    if (selected) select(missions.find(m=>m.name===selected.name && current(m)) || missions.find(current));
  }
  function buttons() {
    $("launchList").replaceChildren();
    missions.forEach(m => {
      const b = document.createElement("button");
      b.type = "button";
      [m.name, m.provider, m.launched ? "Archive · " + m.launched.slice(0,4) : m.scheduled ? m.scheduled.slice(0,10) : m.source==="SpaceX" ? "18 Dec 2026" : "Planned"].forEach(value => {
        const t = document.createElement("span"); t.textContent = value; b.append(t);
      });
      b.onclick = () => { if (current(m)) { select(m); choose(); } };
      $("launchList").append(b);
    });
  }
  buttons();
  window.NordlLaunches = {
    updatePlans,coverage,
    enter(onChoose, rotate) {
      choose = onChoose;
      const choices = missions.filter(current);
      select(choices[rotate ? cursor % choices.length : 0]);
      if (rotate) cursor++;
    },
    sites(){return [...new Map(missions.filter(m=>current(m)&&m.at).map(m=>[m.region,{region:m.region,at:m.at}])).values()];},
    get mission() { return selected; },
    expire() {
      countdown();
      if (!selected || (current(selected) && available === missions.filter(current).length)) return false;
      select(current(selected) ? selected : missions.find(current));
      return true;
    },
    ticker() { return missions.filter(current).map(m => [m.name, m.provider + " · " + m.vehicle,
      source(m) + (m.launched ? " archive · " : " target · ") + timing(m)]); },
    lead() {
      const m = selected;
      return (m.launched ? "Archive · " + archiveDate(m) : source(m) + " target · " + timing(m)) + " · " + m.summary;
    }
  };
})();
