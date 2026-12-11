'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const root=__dirname,html=fs.readFileSync(path.join(root,'future-engine.html'),'utf8'),source=html.match(/<script>\n([\s\S]+?)<\/script>/)[1];
// Execute the actual inline prototype code with a minimal DOM double. Not a layout/browser test.
let active=null;
class Element{
 constructor(tag='div',id=''){this.tag=tag;this.id=id;this.children=[];this.attrs={};this.dataset={};this.style={setProperty:(k,v)=>{this.style[k]=v}};this.value='';this.className='';this._text='';this.parent=null;}
 set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}
 append(...c){for(const n of c){n.parent=this;this.children.push(n)}}replaceChildren(...c){this.children=[];this._text='';this.append(...c)}
 setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}
 querySelectorAll(s){if(s==='button')return this.children.filter(c=>c.tag==='button');return []}
 querySelector(s){const m=/^\[data-(theme|graph)="([^"]+)"\]$/.exec(s);return m?this.children.find(x=>x.dataset[m[1]]===m[2]):null}
 focus(){active=this}scrollIntoView(){}addEventListener(){}
}
const ids=[...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]),els=Object.fromEntries(ids.map(id=>[id,new Element('div',id)])),$=id=>els[id];
Object.assign($('state'),{value:'demo'});$('theme-filter').value='selected';$('stage-filter').value='all';$('horizon').value='all';$('load').value='1000';$('fraction').value='40';
const context=vm.createContext({document:{getElementById:$,createElement:tag=>new Element(tag),querySelectorAll:()=>[]},Date,Number,Math,String,Array,console});
vm.runInContext(source,context,{filename:'actual-future-engine-inline.js'});
const checks=[];function check(name,f){f();checks.push(name);console.log('PASS '+name)}
const txt=id=>$(id).textContent;const trigger=(id,value)=>{$(id).value=value;$(id).onchange()};const choose=id=>$('radar-map').querySelector('[data-theme="'+id+'"]').onclick();
check('actual inline script mounts all five themes',()=>assert.equal($('radar-map').children.length,5));
check('initial drawer has selected demand and counter-evidence',()=>{assert.match(txt('evidence'),/Data-centre power/);assert.match(txt('evidence'),/No signed connection/);assert.match(txt('evidence'),/2027-02-15/)});
check('theme selection changes drawer and retains focus',()=>{choose('grid');assert.match(txt('evidence'),/Transformers/);assert.equal(active.dataset.theme,'grid');assert.equal(active.getAttribute('aria-pressed'),'true')});
check('theme selection updates timeline and graph',()=>{assert.match(txt('events'),/Tender target/);assert.equal($('events').children.length,2);assert.match(txt('graph-nodes'),/Transformers/)});
for(const [i,expected] of ['Data-centre power','Transformers','Industrial capacity','Railway systems','Data-centre power','Transformers'].entries())check('rule query '+(i+1),()=>{$('prompts').children[i].onclick();assert.match(txt('answer'),new RegExp(expected));assert.match(txt('answer'),/synthetic/)});
check('unsupported query does not invent an answer',()=>{$('query').value='unrelated question';$('query-form').onsubmit({preventDefault(){}});assert.match(txt('answer'),/Unsupported query/)});
check('all-theme cancellation filter',()=>{trigger('theme-filter','all');trigger('stage-filter','Cancelled');assert.equal($('events').children.length,1);assert.match(txt('events'),/Competition cancelled/)});
check('next 90 days excludes later planned dates',()=>{trigger('stage-filter','Planned');trigger('horizon','90');assert.equal($('events').children.length,2);assert.match(txt('events'),/2027-02-15/);assert.doesNotMatch(txt('events'),/2027-05-01/)});
check('empty filtered timeline is explicit',()=>{trigger('horizon','past');assert.match(txt('events'),/No matching/)});
check('ten dated events with stages and vintage',()=>{trigger('stage-filter','all');trigger('horizon','all');assert.equal($('events').children.length,10);for(const row of $('events').children)assert.match(row.textContent,/synthetic vintage 2026-12-11/)});
check('click timeline item selects linked theme',()=>{const row=$('events').children.find(x=>x.textContent.includes('Competition cancelled'));row.children[2].onclick();assert.match(txt('evidence'),/Railway systems/)});
check('graph nodes distinguish context and missing issuer',()=>{assert.equal($('graph-nodes').children.length,5);$('graph-nodes').children[3].onclick();assert.match(txt('graph-detail'),/Missing edge/);assert.match(txt('graph-detail'),/No legal-entity award/);assert.equal(active.dataset.graph,'3')});
check('graph financial missing stage not zero',()=>{$('graph-nodes').children[4].onclick();assert.match(txt('graph-detail'),/No replacement competition/)});
check('scenario default, formula and sensitivity',()=>{assert.equal(txt('result'),'400 MW');assert.match(txt('formula'),/1,000 MW × 40% = 400 MW/);assert.match(txt('sensitivity'),/30%.*300 MW.*40%.*400 MW.*50%.*500 MW/)});
check('scenario edits calculate exact units',()=>{$('load').value='1500';$('fraction').value='80';$('fraction').oninput();assert.equal(txt('result'),'1,200 MW');assert.equal($('meter').style.width,'80%')});
check('sensitivity clips at boundaries',()=>{for(const p of ['0','100']){$('fraction').value=p;$('fraction').oninput();assert.equal($('sensitivity').children.filter(x=>x.textContent.startsWith(p+'%')).length,2)}});
check('scenario reset restores input and output',()=>{$('reset').onclick();assert.equal($('load').value,'1000');assert.equal($('fraction').value,'40');assert.equal(txt('result'),'400 MW')});
check('stale state labels drawer and search',()=>{trigger('state','stale');$('prompts').children[0].onclick();assert.match(txt('snapshot'),/Stale simulation/);assert.match(txt('answer'),/Stale simulation/)});
check('unavailable state clears data without inventing zeros',()=>{trigger('state','empty');assert.match(txt('evidence'),/Unknown is not zero/);assert.match(txt('answer'),/No snapshot/);assert.match(txt('events'),/No events/);assert.equal($('graph-nodes').children.length,0);assert.match(txt('graph-detail'),/No graph evidence/)});
check('restored demo state returns actual fixture content',()=>{trigger('state','demo');assert.match(txt('evidence'),/Railway systems/);assert.equal($('graph-nodes').children.length,5)});
check('fixture provenance anchors resolve for all five themes',()=>{assert.equal($('fixture-list').children.length,5);for(const li of $('fixture-list').children)assert.ok(li.id.startsWith('fixture-')&&li.textContent.includes('2026'))});
check('offline CSP, no fetch or other network APIs in script',()=>{assert.match(html,/connect-src 'none'/);assert.match(html,/noindex,nofollow/);assert.doesNotMatch(source,/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/);assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+href=/i)});
check('bounded inline source and accessible control labels',()=>{assert.ok(Buffer.byteLength(html)<40000);for(const id of ['query','load','fraction'])assert.match(html,new RegExp('for="'+id+'"'));assert.match(html,/prefers-reduced-motion/);assert.match(html,/:focus-visible/)});
const hash=(kind,b)=>crypto.createHash(kind).update(b).digest('hex'),raw=Buffer.from(html);const receipt={node:process.version,passed:checks.length,checks,sourceBytes:raw.length,sourceSha256:hash('sha256',raw),sourceGitBlob:hash('sha1',Buffer.concat([Buffer.from('blob '+raw.length+'\0'),raw])),scope:'Native Node VM actual inline JS with DOM double; no browser or visual claim',browser:{attempted:true,passed:0,error:'Page.goto: net::ERR_BLOCKED_BY_ADMINISTRATOR at file:///mnt/data/a03-15/future-engine.html',attemptedBeforeFinalSourceEdit:true,screenshots:0},publicationAuthorized:false};
fs.writeFileSync(path.join(root,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
