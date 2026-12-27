'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const num=v=>{const n=parseFloat(String(v).replace(',','.'));return isFinite(n)&&n>=0?n:0};
const fmt=n=>String(Math.round(n*100)/100).replace('.',',');
const mmss=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const date=t=>new Date(t).toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',year:'2-digit'});

/* ---------- Speicher (IndexedDB) ---------- */
let db, memOnly=false; const mem={kv:new Map(),videos:new Map()};
function openDB(){return new Promise(res=>{try{const r=indexedDB.open('training',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('kv');r.result.createObjectStore('videos')};
  r.onsuccess=()=>{db=r.result;res()};r.onerror=()=>{memOnly=true;res()};}catch(e){memOnly=true;res()}})}
function idb(store,mode,fn){if(memOnly){const m=mem[store];return Promise.resolve(fn({get:k=>({result:m.get(k)}),put:(v,k)=>{m.set(k,v);return{}},delete:k=>{m.delete(k);return{}}}).result)}
  return new Promise((res,rej)=>{const tx=db.transaction(store,mode),r=fn(tx.objectStore(store));tx.oncomplete=()=>res(r.result);tx.onerror=tx.onabort=()=>rej(tx.error)})}
const save=()=>idb('kv','readwrite',s=>s.put(S,'state')).catch(()=>toast('Speichern fehlgeschlagen','Der Speicher ist eventuell voll. Bitte eine Sicherung exportieren.'));

/* ---------- Datenmodell ---------- */
const ex=(name,sets,reps,weight,rest)=>({id:uid(),name,sets,reps,weight,rest,note:'',video:null,start:0,end:0});
function demo(){return{version:1,demo:true,videos:[],sessions:[],active:null,settings:{sound:true},days:[
 {id:uid(),name:'Beispiel: Oberkörper',exercises:[ex('Bankdrücken',3,'8-10',40,120),ex('Rudern am Kabel',3,'10-12',35,90),ex('Schulterdrücken',3,'10',14,90)]},
 {id:uid(),name:'Beispiel: Unterkörper',exercises:[ex('Kniebeugen',4,'6-8',60,150),ex('Beinbeuger',3,'12',30,75)]}]}}
let S, view={v:'home'};
const day=id=>S.days.find(d=>d.id===id);
const findEx=id=>{for(const d of S.days){const e=d.exercises.find(e=>e.id===id);if(e)return{d,e}}};
const lastLog=id=>{for(let i=S.sessions.length-1;i>=0;i--){const x=S.sessions[i].exercises.find(e=>e.exId===id);if(x)return{...x,date:S.sessions[i].date}}};
const setText=sets=>sets.map(s=>`${fmt(s.w)} kg × ${s.r}`).join(' · ');
function entry(e){ /* Sätze der laufenden Einheit, sonst Vorschlag aus dem letzten Training */
  const a=S.active;
  if(a&&a.entries[e.id]){const sets=a.entries[e.id].sets;while(sets.length<e.sets)sets.push({...sets[sets.length-1]||{w:e.weight,r:parseInt(e.reps)||0},done:false});return sets}
  if(view.draft&&view.draft.id===e.id)return view.draft.sets;
  const l=lastLog(e.id);
  const sets=Array.from({length:e.sets},(_,i)=>{const p=l&&(l.sets[i]||l.sets[l.sets.length-1]);return{w:e.manual?e.weight:p?p.w:e.weight,r:p?p.r:parseInt(e.reps)||0,done:false}});
  view.draft={id:e.id,sets};return sets}
function ensureSession(d){if(!S.active)S.active={dayId:d.id,started:Date.now(),entries:{}}}
const doneCount=e=>S.active?.entries[e.id]?.sets.filter(s=>s.done).length||0;

/* ---------- Dialoge ---------- */
let sheetOk=null;
function sheet(html,ok){$('#sheetbody').innerHTML=html;sheetOk=ok;$('#sheet').style.display='flex'}
const closeSheet=()=>{$('#sheet').style.display='none';sheetOk=null};
const btns=(label,cls='pri')=>`<div class="row" style="margin-top:14px"><button class="grow" data-a="sclose">Abbrechen</button><button class="grow ${cls}" data-a="sok">${label}</button></div>`;
const ask=(title,text,label,fn,cls)=>sheet(`<h2 style="margin-top:0">${esc(title)}</h2><p>${esc(text)}</p>${btns(label,cls)}`,fn);
const toast=(t,x)=>sheet(`<h2 style="margin-top:0">${esc(t)}</h2><p>${esc(x)}</p><button class="wide pri" data-a="sclose">OK</button>`);

/* ---------- Ansichten ---------- */
let videoURL=null, wantTop=false;
function go(v){view=v;wantTop=true;render()}
async function render(){
  if(videoURL){URL.revokeObjectURL(videoURL);videoURL=null}
  const app=$('#app');
  app.innerHTML=({home,day:dayView,ex:exView,history,videos,more})[view.v]();
  $('#timer').hidden=!(view.v==='ex'||timer.running||timer.paused);
  const tab={home:'home',day:'home',ex:'home'}[view.v]||view.v;
  $('#nav').innerHTML=[['home','Training'],['history','Verlauf'],['videos','Videos'],['more','Mehr']].map(([k,l])=>`<button data-a="tab" data-v="${k}" class="${tab===k?'on':''}">${l}</button>`).join('');
  if(wantTop){scrollTo(0,0);wantTop=false}
  if(view.v==='ex'){renderSets();loadVideo()}
  drawTimer();
}
function home(){
  return `<h1>Training</h1>
  ${memOnly?'<div class="card" style="color:var(--bad)">Achtung: Dieser Browser speichert nichts dauerhaft.</div>':''}
  ${S.demo?'<div class="card mu">Das ist ein Beispielplan zum Ausprobieren. Deinen Plan trägst du unter „Mehr“ ein oder importierst ihn.</div>':''}
  ${S.days.map(d=>{const last=[...S.sessions].reverse().find(s=>s.dayId===d.id),run=S.active?.dayId===d.id;
   return `<button class="item" data-a="day" data-id="${d.id}"><span class="grow"><b>${esc(d.name)}</b><span class="mu">${d.exercises.length} Übungen · ${run?'läuft gerade':last?'zuletzt '+date(last.date):'noch nie trainiert'}</span></span><span>›</span></button>`}).join('')}
  <button class="wide" data-a="newday">+ Trainingstag</button>`}
function dayView(){
  const d=day(view.id);if(!d){view={v:'home'};return home()}
  const run=S.active?.dayId===d.id, done=d.exercises.filter(e=>doneCount(e)>=e.sets).length;
  return `<button data-a="tab" data-v="home">‹ Übersicht</button><h1>${esc(d.name)}</h1>
  ${run?`<p class="mu">${done} von ${d.exercises.length} Übungen erledigt · ${d.exercises.length-done} offen</p>`:''}
  ${d.exercises.length?`<button class="wide pri" data-a="start" data-id="${d.id}">${run?'Weiter trainieren':'Training starten'}</button>`:''}
  ${d.exercises.map((e,i)=>{const n=run?doneCount(e):0,ok=run&&n>=e.sets;
   return `<button class="item" data-a="ex" data-id="${e.id}"><span class="badge ${ok?'done':''}">${ok?'✓':i+1}</span><span class="grow"><b>${esc(e.name)}</b><span class="mu">${e.sets} × ${esc(e.reps)} · ${fmt(e.weight)} kg${run&&n?` · ${n}/${e.sets} Sätze`:''}</span></span><span>›</span></button>`}).join('')}
  ${run?`<button class="wide pri" data-a="finish">Training beenden &amp; speichern</button><button class="wide bad" data-a="discard">Training verwerfen</button>`:''}
  <h2>Bearbeiten</h2><button class="wide" data-a="addex">+ Übung</button>
  <div class="row"><button class="grow" data-a="renday">Umbenennen</button><button class="grow bad" data-a="delday">Tag löschen</button></div>`}
function exView(){
  const f=findEx(view.id);if(!f){view={v:'home'};return home()}
  const {d,e}=f,i=d.exercises.indexOf(e),l=lastLog(e.id);
  return `<div class="row"><button data-a="day" data-id="${d.id}">‹</button><div class="grow mu">${esc(d.name)}<br>Übung ${i+1} von ${d.exercises.length}</div>
   <button data-a="nav" data-v="-1" ${i?'':'disabled style="opacity:.3"'} aria-label="Vorherige">←</button><button data-a="nav" data-v="1" ${i<d.exercises.length-1?'':'disabled style="opacity:.3"'} aria-label="Nächste">→</button></div>
  <h1>${esc(e.name)}</h1>
  <div id="vid"></div>
  <p class="mu">Ziel: ${e.sets} Sätze × ${esc(e.reps)} Wdh. · Pause ${mmss(e.rest)}<br>${l?`Letztes Mal (${date(l.date)}): ${esc(setText(l.sets))}`:'Noch keine Werte gespeichert'}</p>
  <div id="sets"></div>
  ${i<d.exercises.length-1?'<button class="wide" data-a="nav" data-v="1">Nächste Übung →</button>':`<button class="wide" data-a="day" data-id="${d.id}">Zur Übersicht</button>`}
  <h2>Notizen</h2><textarea id="note" data-id="${e.id}" placeholder="Ausführung, Technik, Schmerzen, Einstellungen am Gerät …">${esc(e.note)}</textarea>
  <h2>Verlauf</h2>${exHistory(e.id)}
  <h2>Bearbeiten</h2><button class="wide" data-a="editex">Sätze, Wdh., Gewicht, Pause</button><button class="wide" data-a="editvid">Video zuordnen</button>
  <div class="row"><button class="grow" data-a="move" data-v="-1">↑ Hoch</button><button class="grow" data-a="move" data-v="1">↓ Runter</button><button class="grow bad" data-a="delex">Löschen</button></div>`}
function renderSets(){
  const {e}=findEx(view.id);const sets=entry(e);
  const step=(i,k,val,delta,label)=>`<div><small>${label}</small><div class="step"><button data-a="bump" data-i="${i}" data-k="${k}" data-v="${-delta}">−</button><input inputmode="decimal" data-i="${i}" data-k="${k}" value="${val}" aria-label="${label} Satz ${i+1}"><button data-a="bump" data-i="${i}" data-k="${k}" data-v="${delta}">+</button></div></div>`;
  $('#sets').innerHTML=sets.map((s,i)=>`<div class="set ${s.done?'done':''}"><div class="cols">${step(i,'w',fmt(s.w),2.5,'kg')}${step(i,'r',s.r,1,'Wdh.')}</div>
   <button class="wide ${s.done?'':'pri'}" style="margin:8px 0 0" data-a="done" data-i="${i}">${s.done?'✓ Satz '+(i+1)+' erledigt':'Satz '+(i+1)+' abhaken'}</button></div>`).join('')}
function chart(pts){
  if(pts.length<2)return'';const ys=pts.map(p=>p.y),lo=Math.min(...ys),hi=Math.max(...ys),r=hi-lo||1;
  const xy=pts.map((p,i)=>[12+i*296/(pts.length-1),90-(p.y-lo)/r*66]);
  return `<div class="card"><div class="mu">Höchstgewicht je Training: ${fmt(lo)}–${fmt(hi)} kg</div><svg viewBox="0 0 320 104" role="img" aria-label="Gewichtsverlauf"><polyline fill="none" stroke="var(--ac)" stroke-width="3" points="${xy.join(' ')}"/>${xy.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--ac)"/>`).join('')}</svg></div>`}
function exHistory(id){
  const h=S.sessions.flatMap(s=>s.exercises.filter(x=>x.exId===id).map(x=>({date:s.date,sets:x.sets})));
  if(!h.length)return'<p class="mu">Erscheint nach dem ersten gespeicherten Training.</p>';
  return chart(h.map(x=>({y:Math.max(...x.sets.map(s=>s.w))})))+[...h].reverse().map(x=>`<div class="card"><b>${date(x.date)}</b><div class="mu">${esc(setText(x.sets))}</div></div>`).join('')}
function history(){
  return `<h1>Verlauf</h1>`+(S.sessions.length?[...S.sessions].reverse().map(s=>`<div class="card"><div class="row"><div class="grow"><b>${esc(s.dayName)}</b><div class="mu">${date(s.date)} · ${s.minutes} Min.</div></div><button class="bad" data-a="delsession" data-id="${s.id}">Löschen</button></div>
  ${s.exercises.map(x=>`<p style="margin:10px 0 0">${esc(x.name)}<br><span class="mu">${esc(setText(x.sets))}</span></p>`).join('')}</div>`).join(''):'<p class="mu">Noch kein Training gespeichert.</p>')}
function videos(){
  return `<h1>Videos</h1><p class="mu">Lade dein großes Erklärvideo einmal (oder einzelne Clips). Danach ordnest du es in jeder Übung unter „Video zuordnen“ zu und markierst Start und Ende. Die Videos bleiben nur auf diesem Gerät.</p>
  <button class="wide pri" data-a="pickvideo">+ Video hinzufügen</button><input type="file" id="vfile" accept="video/*" hidden>
  ${S.videos.map(v=>`<div class="card row"><div class="grow"><b style="overflow-wrap:anywhere">${esc(v.name)}</b><div class="mu">${fmt(Math.round(v.size/1e5)/10)} MB</div></div><button class="bad" data-a="delvideo" data-id="${v.id}">Löschen</button></div>`).join('')}`}
function more(){
  return `<h1>Mehr</h1>
  <h2>Teilen</h2><p class="mu">Plan mit Videos an eine andere Person oder ein anderes Gerät weitergeben.</p>
  <button class="wide pri" data-a="share">Mit anderen teilen</button>
  <h2>Datensicherung</h2><p class="mu">Enthält Plan, Verlauf und Notizen (ohne Videos). Speichere sie regelmäßig in „Dateien“.</p>
  <button class="wide pri" data-a="export">Sicherung exportieren</button><button class="wide" data-a="import">Sicherung, Plan oder Paket importieren</button><input type="file" id="ifile" hidden>
  <h2>Einstellungen</h2><button class="wide" data-a="sound">Signalton: ${S.settings.sound?'an':'aus'}</button><button class="wide" data-a="test">Signal testen</button>
  <h2>Zurücksetzen</h2><button class="wide bad" data-a="empty">Plan leeren (Verlauf bleibt)</button>`}

/* ---------- Video ---------- */
async function loadVideo(){
  const id=view.id,{e}=findEx(id),box=$('#vid');
  if(!e.video){box.innerHTML='<button class="wide" data-a="editvid">▶︎ Noch kein Video – zuordnen</button>';return}
  const blob=await idb('videos','readonly',s=>s.get(e.video));
  if(view.v!=='ex'||view.id!==id)return;
  if(!blob){box.innerHTML='<p class="mu">Videodatei fehlt. Bitte unter „Videos“ neu hinzufügen und zuordnen.</p>';return}
  videoURL=URL.createObjectURL(blob);
  box.innerHTML='<video controls playsinline preload="metadata"></video>';
  clip(box.firstChild,videoURL,e.start,e.end)}
function clip(v,url,start,end){ /* spielt nur den Abschnitt start–end */
  v.onloadedmetadata=()=>{v.currentTime=start||0.001}; /* Sprung zeigt auf iOS auch das erste Bild */
  v.onerror=()=>{const p=document.createElement('p');p.className='mu';p.style.color='var(--bad)';p.textContent='Video kann nicht abgespielt werden (Fehler '+(v.error?.code||'?')+').';v.after(p)};
  v.src=url;v.load();
  v.onplay=()=>{if(v.currentTime<start-.3||(end&&v.currentTime>=end-.1))v.currentTime=start};
  v.ontimeupdate=()=>{if(end&&!v.paused&&v.currentTime>=end){v.pause();v.currentTime=start}}}
let edit=null,editURL=null;
async function videoSheet(e){
  if(!S.videos.length){toast('Noch kein Video','Füge zuerst unter „Videos“ dein Video hinzu.');return}
  edit={video:e.video||S.videos[0].id,start:e.start,end:e.end};
  sheet(`<h2 style="margin-top:0">Video zuordnen</h2><select id="vsel">${S.videos.map(v=>`<option value="${v.id}" ${v.id===edit.video?'selected':''}>${esc(v.name)}</option>`).join('')}</select>
   <video id="ev" controls playsinline preload="metadata" style="margin-top:10px"></video>
   <div class="row" style="margin-top:8px"><button class="grow" data-a="mark" data-v="start">Start hier</button><button class="grow" data-a="mark" data-v="end">Ende hier</button></div>
   <div class="cols"><div><label>Start (Min:Sek)</label><input id="vs" value="${mmss(Math.floor(edit.start))}"></div><div><label>Ende (0:00 = Schluss)</label><input id="ve" value="${mmss(Math.floor(edit.end))}"></div></div>
   <button class="wide bad" data-a="unvid" style="margin-top:12px">Zuordnung entfernen</button>${btns('Speichern')}`,()=>{
    const t=s=>String(s).split(':').reduce((a,p)=>a*60+num(p),0);
    const start=t($('#vs').value),end=t($('#ve').value);
    if(end&&end<=start){alertInline('Das Ende muss nach dem Start liegen.');return false}
    Object.assign(e,{video:$('#vsel').value,start,end});save();render()});
  preview(edit.video)}
async function preview(id){const b=await idb('videos','readonly',s=>s.get(id));if(!b||!$('#ev'))return;if(editURL)URL.revokeObjectURL(editURL);editURL=URL.createObjectURL(b);const v=$('#ev');v.onloadedmetadata=()=>{v.currentTime=0.001};v.src=editURL;v.load()}
function alertInline(t){let p=$('#err');if(!p){p=document.createElement('p');p.id='err';p.style.color='var(--bad)';$('#sheetbody').append(p)}p.textContent=t}

/* ---------- Pausentimer (zeitstempelbasiert) ---------- */
const timer={dur:90,left:90,end:0,running:false,paused:false,iv:0};
let ac=null,wake=null;
function unlockAudio(){try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume()}catch(e){}}
function beep(){if(!S.settings.sound||!ac)return;[0,.35,.7].forEach(t=>{const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=880;o.connect(g);g.connect(ac.destination);g.gain.setValueAtTime(.6,ac.currentTime+t);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+t+.25);o.start(ac.currentTime+t);o.stop(ac.currentTime+t+.3)})}
async function keepAwake(){try{if((timer.running||S.active)&&!wake&&navigator.wakeLock){wake=await navigator.wakeLock.request('screen');wake.onrelease=()=>wake=null}}catch(e){}}
function startTimer(sec){unlockAudio();if(sec!=null)timer.left=timer.dur=sec;if(timer.left<=0)timer.left=timer.dur;timer.end=Date.now()+timer.left*1000;timer.running=true;timer.paused=false;clearInterval(timer.iv);timer.iv=setInterval(tick,250);$('#timer').hidden=false;keepAwake();drawTimer()}
function stopTimer(){clearInterval(timer.iv);timer.running=false}
function tick(){if(!timer.running)return;timer.left=Math.max(0,Math.ceil((timer.end-Date.now())/1000));if(!timer.left){stopTimer();timer.left=timer.dur;beep();$('#flash').style.display='grid'}drawTimer()}
function drawTimer(){$('#tval').textContent=mmss(timer.left);$('#tbtn').textContent=timer.running?'Pause':timer.paused?'Weiter':'Start';$('#bar').style.width=(timer.running||timer.paused)?(timer.left/timer.dur*100)+'%':'0'}
function exTimer(){if(view.v==='ex'&&!timer.running&&!timer.paused){timer.left=timer.dur=findEx(view.id).e.rest;drawTimer()}}

/* ---------- Formulare ---------- */
function exForm(e,done){
  const x=e||{name:'',sets:3,reps:'10',weight:0,rest:90};
  sheet(`<h2 style="margin-top:0">${e?'Übung bearbeiten':'Neue Übung'}</h2><label>Name</label><input id="fn" value="${esc(x.name)}">
  <div class="cols"><div><label>Sätze</label><input id="fs" inputmode="numeric" value="${x.sets}"></div><div><label>Wiederholungen (z. B. 8-12)</label><input id="fr" value="${esc(x.reps)}"></div>
  <div><label>Gewicht (kg)</label><input id="fw" inputmode="decimal" value="${fmt(x.weight)}"></div><div><label>Pause (Sekunden)</label><input id="fp" inputmode="numeric" value="${x.rest}"></div></div>${btns('Speichern')}`,()=>{
   const name=$('#fn').value.trim();if(!name){alertInline('Bitte einen Namen eingeben.');return false}
   done({name,sets:Math.min(20,Math.max(1,Math.round(num($('#fs').value)))),reps:$('#fr').value.trim()||'10',weight:num($('#fw').value),rest:Math.max(5,Math.round(num($('#fp').value)))})})}
const nameForm=(title,value,done)=>sheet(`<h2 style="margin-top:0">${title}</h2><input id="fn" value="${esc(value)}">${btns('Speichern')}`,()=>{const n=$('#fn').value.trim();if(!n)return false;done(n)});

/* ---------- Sicherung ---------- */
async function exportData(){
  const name='training-sicherung-'+new Date().toISOString().slice(0,10)+'.json';
  const file=new File([JSON.stringify(S,null,1)],name,{type:'application/json'});
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}}catch(e){if(e.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
/* Prüft und bereinigt importierte Daten. Nur "days" ist Pflicht (= Planimport). */
function clean(j){
  const str=v=>String(v??''),id=v=>/^[\w-]{1,40}$/.test(v)?v:uid();
  if(!j||!Array.isArray(j.days))throw 0;
  const days=j.days.map(d=>({id:id(d.id),name:str(d.name)||'Trainingstag',exercises:(d.exercises||[]).map(e=>({...ex(str(e.name)||'Übung',Math.min(20,Math.max(1,num(e.sets??3)|0)),str(e.reps??'10'),num(e.weight??0),num(e.rest??90)||90),id:id(e.id),note:str(e.note),video:e.video?id(e.video):null,start:num(e.start??0),end:num(e.end??0),manual:!!e.manual}))}));
  if(!Array.isArray(j.sessions))return{plan:days};
  const sets=a=>(a||[]).map(s=>({w:num(s.w),r:num(s.r),done:!!s.done}));
  return{full:{version:1,demo:!!j.demo,days,settings:{sound:j.settings?.sound!==false},active:null,
    videos:S.videos,
    sessions:j.sessions.map(s=>({id:id(s.id),dayId:id(s.dayId),dayName:str(s.dayName),date:num(s.date),minutes:num(s.minutes),exercises:(s.exercises||[]).map(x=>({exId:id(x.exId),name:str(x.name),sets:sets(x.sets)})).filter(x=>x.sets.length)}))}}}
async function importFile(f){
  if(await f.slice(0,8).text()===MAGIC)return importPack(f);
  let r;try{r=clean(JSON.parse(await f.text()))}catch(e){toast('Import nicht möglich','Die Datei ist keine gültige Sicherung oder Plandatei.');return}
  ask(r.full?'Sicherung einspielen?':'Plan übernehmen?',r.full?'Plan, Verlauf und Notizen werden durch die Sicherung ersetzt.':'Der aktuelle Plan wird ersetzt. Der Verlauf bleibt erhalten.','Importieren',()=>{
    if(r.full)S=r.full;else{S.days=r.plan;S.demo=false;S.active=null}
    save();go({v:'home'})})}

/* ---------- Teilen-Paket: Kennung + Kopflänge + JSON + Videodateien hintereinander ---------- */
const MAGIC='TRAINPK1';
let pack=null;
const shareSheet=()=>sheet(`<h2 style="margin-top:0">Mit anderen teilen</h2><p class="mu">Der Trainingsplan ist immer dabei.</p>
  ${[['pv','Videos und Zuordnungen',true],['ph','Mein Verlauf',false],['pn','Meine Notizen',false]].map(([id,l,on])=>`<label class="row" style="font-size:17px;color:var(--tx);min-height:48px"><input type="checkbox" id="${id}" ${on?'checked':''} style="width:26px;min-height:26px"> ${l}</label>`).join('')}
  ${btns('Paket erstellen')}`,()=>{buildPack($('#pv').checked,$('#ph').checked,$('#pn').checked);return false});
async function buildPack(withV,withH,withN){
  $('#sheetbody').innerHTML='<p>Paket wird erstellt …</p>';sheetOk=null;
  try{
    const data=JSON.parse(JSON.stringify(S));data.active=null;data.demo=false;
    if(!withH)data.sessions=[];
    data.days.forEach(d=>d.exercises.forEach(e=>{if(!withN)e.note='';if(!withV)Object.assign(e,{video:null,start:0,end:0})}));
    const list=[],blobs=[];let missing=0;
    if(withV){const used=new Set(data.days.flatMap(d=>d.exercises.map(e=>e.video)).filter(Boolean));
      for(const v of S.videos.filter(v=>used.has(v.id))){const b=await idb('videos','readonly',s=>s.get(v.id));
        if(!b){missing++;continue}list.push({id:v.id,name:v.name,size:b.size,type:b.type});blobs.push(b)}}
    const head=new Blob([JSON.stringify({data,videos:list,history:withH,notes:withN})]);
    const name='training-paket-'+new Date().toISOString().slice(0,10)+'.training';
    pack=new File([MAGIC,String(head.size).padStart(10,'0'),head,...blobs],name,{type:'application/octet-stream'});
    $('#sheetbody').innerHTML=`<h2 style="margin-top:0">Paket ist fertig</h2><p>${fmt(Math.round(pack.size/1e5)/10)} MB · ${list.length} Video(s)</p>
      ${withV&&!list.length?'<p style="color:var(--bad)">Keiner Übung ist ein Video zugeordnet, daher ist keines enthalten.</p>':''}
      ${missing?'<p style="color:var(--bad)">Mindestens eine Videodatei fehlt auf diesem Gerät.</p>':''}
      <button class="wide pri" data-a="sendpack">Teilen / Sichern</button><button class="wide" data-a="sclose">Schließen</button>`;
  }catch(e){toast('Paket nicht erstellt','Vermutlich reicht der Speicher nicht.')}}
async function sendFile(file){
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}}catch(e){if(e.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
async function importPack(f){
  let p,r;const parts=[];
  try{const len=+(await f.slice(8,18).text());let pos=18+len;
    p=JSON.parse(await f.slice(18,pos).text());r=clean(p.data).full;if(!r)throw 0;
    for(const v of p.videos){if(!/^[\w-]{1,40}$/.test(v.id)||!(v.size>0)||pos+v.size>f.size)throw 0;
      parts.push({meta:{id:v.id,name:String(v.name),size:v.size},blob:f.slice(pos,pos+v.size,String(v.type||'video/mp4'))});pos+=v.size}
  }catch(e){toast('Import nicht möglich','Das Paket ist beschädigt oder unvollständig. Bitte erneut senden lassen.');return}
  ask('Paket übernehmen?',`Dein Plan wird ersetzt. ${p.history?'Dein Verlauf wird durch den aus dem Paket ersetzt.':'Dein Verlauf bleibt erhalten.'} ${p.notes?'Die Notizen kommen aus dem Paket.':'Deine Notizen zu gleichen Übungen bleiben erhalten.'}`,'Importieren',async()=>{
    toast('Wird importiert …','Bitte die App geöffnet lassen.');
    try{for(const x of parts)await idb('videos','readwrite',s=>s.put(x.blob,x.meta.id))}
    catch(e){toast('Import abgebrochen','Der Speicher reicht für die Videos nicht. Dein Plan wurde nicht verändert.');return}
    if(!p.history)r.sessions=S.sessions;
    if(!p.notes)r.days.forEach(d=>d.exercises.forEach(e=>{e.note=findEx(e.id)?.e.note||''}));
    r.videos=[...S.videos.filter(v=>!parts.some(x=>x.meta.id===v.id)),...parts.map(x=>x.meta)];
    r.settings=S.settings;S=r;await save();closeSheet();go({v:'home'})})}

/* ---------- Aktionen ---------- */
const A={
 tab:t=>go({v:t.dataset.v}), day:t=>go({v:'day',id:t.dataset.id}),
 ex:t=>{go({v:'ex',id:t.dataset.id});exTimer()},
 start:t=>{const d=day(t.dataset.id);const begin=()=>{ensureSession(d);save();keepAwake();const e=d.exercises.find(e=>doneCount(e)<e.sets)||d.exercises[0];go({v:'ex',id:e.id});exTimer()};
   if(S.active&&S.active.dayId!==d.id)ask('Anderes Training läuft','Bitte erst speichern. Jetzt zum laufenden Training wechseln?','Wechseln',()=>go({v:'day',id:S.active.dayId}));else begin()},
 nav:t=>{const{d,e}=findEx(view.id),n=d.exercises[d.exercises.indexOf(e)+ +t.dataset.v];if(n){go({v:'ex',id:n.id});exTimer()}},
 bump:t=>{const{e}=findEx(view.id),s=entry(e),i=+t.dataset.i,k=t.dataset.k;s[i][k]=Math.max(0,s[i][k]+ +t.dataset.v);
   for(let j=i+1;j<s.length;j++)if(!s[j].done)s[j][k]=s[i][k];if(S.active?.entries[e.id])save();renderSets()},
 done:t=>{const{d,e}=findEx(view.id),sets=entry(e),s=sets[+t.dataset.i];
   if(S.active&&S.active.dayId!==d.id){toast('Anderes Training läuft','Bitte zuerst das laufende Training beenden.');return}
   unlockAudio();ensureSession(d);S.active.entries[e.id]={sets};s.done=!s.done;save();renderSets();keepAwake();
   if(s.done){$('#flash').style.display='none';startTimer(e.rest)}},
 finish:()=>{const a=S.active,d=day(a.dayId);
   const list=Object.entries(a.entries).map(([id,v])=>({f:findEx(id),id,sets:v.sets.filter(s=>s.done).map(s=>({w:s.w,r:s.r}))})).filter(x=>x.f&&x.sets.length);
   if(!list.length){toast('Nichts abgehakt','Hake mindestens einen Satz ab oder verwirf das Training.');return}
   const open=d.exercises.filter(e=>doneCount(e)<e.sets).length;
   ask('Training speichern?',open?`${open} Übung(en) sind noch offen. Gespeichert werden die abgehakten Sätze.`:'Alle Übungen erledigt.','Speichern',()=>{
     S.sessions.push({id:uid(),dayId:d.id,dayName:d.name,date:a.started,minutes:Math.max(1,Math.round((Date.now()-a.started)/6e4)),exercises:list.map(x=>({exId:x.id,name:x.f.e.name,sets:x.sets}))});
     list.forEach(x=>{x.f.e.weight=x.sets[x.sets.length-1].w;x.f.e.manual=false});
     S.active=null;stopTimer();timer.paused=false;save();wake?.release();go({v:'history'})})},
 discard:()=>ask('Training verwerfen?','Die abgehakten Sätze dieser Einheit gehen verloren.','Verwerfen',()=>{S.active=null;save();render()},'bad'),
 newday:()=>nameForm('Neuer Trainingstag','',n=>{const d={id:uid(),name:n,exercises:[]};S.days.push(d);save();go({v:'day',id:d.id})}),
 renday:()=>{const d=day(view.id);nameForm('Umbenennen',d.name,n=>{d.name=n;save();render()})},
 delday:()=>{const d=day(view.id);ask('Trainingstag löschen?','Gespeicherte Trainings bleiben im Verlauf.','Löschen',()=>{if(S.active?.dayId===d.id)S.active=null;S.days=S.days.filter(x=>x!==d);save();go({v:'home'})},'bad')},
 addex:()=>{const d=day(view.id);exForm(null,v=>{d.exercises.push({...ex(v.name,v.sets,v.reps,v.weight,v.rest)});save();render()})},
 editex:()=>{const{e}=findEx(view.id);exForm(e,v=>{if(v.weight!==e.weight){e.manual=true;S.active?.entries[e.id]?.sets.forEach(s=>{if(!s.done)s.w=v.weight})}Object.assign(e,v);
   const a=S.active?.entries[e.id];if(a)a.sets.length=Math.min(a.sets.length,v.sets);view.draft=null;save();render();exTimer()})},
 delex:()=>{const{d,e}=findEx(view.id);ask('Übung löschen?','Gespeicherte Werte bleiben im Verlauf.','Löschen',()=>{d.exercises=d.exercises.filter(x=>x!==e);if(S.active)delete S.active.entries[e.id];save();go({v:'day',id:d.id})},'bad')},
 move:t=>{const{d,e}=findEx(view.id),i=d.exercises.indexOf(e),j=i+ +t.dataset.v;if(j<0||j>=d.exercises.length)return;d.exercises.splice(i,1);d.exercises.splice(j,0,e);save();render()},
 delsession:t=>ask('Eintrag löschen?','Dieses Training wird aus dem Verlauf entfernt.','Löschen',()=>{S.sessions=S.sessions.filter(s=>s.id!==t.dataset.id);save();render()},'bad'),
 editvid:()=>videoSheet(findEx(view.id).e),
 mark:t=>{$(t.dataset.v==='start'?'#vs':'#ve').value=mmss(Math.round($('#ev').currentTime))},
 unvid:()=>{const{e}=findEx(view.id);Object.assign(e,{video:null,start:0,end:0});save();closeSheet();render()},
 pickvideo:()=>$('#vfile').click(),
 delvideo:t=>ask('Video löschen?','Auch alle Zuordnungen zu diesem Video werden entfernt.','Löschen',async()=>{const id=t.dataset.id;await idb('videos','readwrite',s=>s.delete(id));S.videos=S.videos.filter(v=>v.id!==id);S.days.forEach(d=>d.exercises.forEach(e=>{if(e.video===id)Object.assign(e,{video:null,start:0,end:0})}));save();render()},'bad'),
 share:shareSheet, sendpack:()=>sendFile(pack),
 export:exportData, import:()=>$('#ifile').click(),
 sound:()=>{S.settings.sound=!S.settings.sound;save();render()},
 test:()=>{unlockAudio();beep();$('#flash').style.display='grid'},
 empty:()=>ask('Plan leeren?','Alle Trainingstage werden entfernt. Exportiere vorher eine Sicherung.','Leeren',()=>{S.days=[];S.demo=false;S.active=null;save();go({v:'home'})},'bad'),
 ttoggle:()=>{if(timer.running){tick();stopTimer();timer.paused=true;drawTimer()}else startTimer()},
 treset:()=>{stopTimer();timer.paused=false;timer.left=timer.dur;drawTimer()},
 tadj:t=>{const d=+t.dataset.v;tick();timer.left=Math.max(5,timer.left+d);
   if(timer.running){timer.end=Date.now()+timer.left*1000;timer.dur=Math.max(timer.dur,timer.left)}
   else if(timer.paused)timer.dur=Math.max(timer.dur,timer.left);
   else{timer.dur=timer.left;if(view.v==='ex'){findEx(view.id).e.rest=timer.left;save()}}drawTimer()},
 flashoff:()=>$('#flash').style.display='none',
 sclose:closeSheet,
 sok:()=>{const f=sheetOk;if(!f){closeSheet();return}sheetOk=null;$('#sheet').style.display='none';if(f()===false){sheetOk=f;$('#sheet').style.display='flex'}}
};
document.addEventListener('click',ev=>{const t=ev.target.closest('[data-a]');if(t&&!t.disabled)A[t.dataset.a](t)});
document.addEventListener('input',ev=>{const t=ev.target;
  if(t.id==='note'){findEx(t.dataset.id).e.note=t.value;save()}
  else if(t.dataset.k){const{e}=findEx(view.id),s=entry(e);s[+t.dataset.i][t.dataset.k]=num(t.value);if(S.active?.entries[e.id])save()}});
document.addEventListener('change',async ev=>{const t=ev.target,f=t.files?.[0];
  if(t.id==='vsel'){preview(t.value);$('#vs').value=$('#ve').value='0:00'}
  if(t.id==='ifile'&&f)importFile(f);
  if(t.id==='vfile'&&f){const id=uid();toast('Video wird gespeichert …','Bitte die App geöffnet lassen.');
    try{await idb('videos','readwrite',s=>s.put(f,id));S.videos.push({id,name:f.name,size:f.size});await save();closeSheet();render()}
    catch(e){toast('Video nicht gespeichert','Vermutlich reicht der Speicher nicht. Versuche eine kleinere Datei (z. B. 720p).')}}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();keepAwake()}});

(async()=>{
  await openDB();
  S=await idb('kv','readonly',s=>s.get('state')).catch(()=>null);
  if(!S){S=demo();save()}
  render();
  navigator.storage?.persist?.().catch(()=>{});
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
