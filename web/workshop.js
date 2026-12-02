import { createWorld, MAT, MATERIALS } from '../src/engine.js';
import { encodeWorld, decodeWorld } from '../src/io/world-format.js';
import { captureBlueprint, rotateBlueprint, stampBlueprint, validateBlueprint } from '../src/io/blueprints.js';
import { runDiscovery, DISCOVERY_DOMAINS, validateDiscoveryCheckpoint, discoveryElites, candidateBlueprint, mutateGenome, measureGenomeWorld } from '../src/discovery/index.js';

const $=id=>document.getElementById(id);
const colors=MATERIALS.map(m=>[1,3,5].map(p=>parseInt(m.color.slice(p,p+2),16)));
const clone=v=>JSON.parse(JSON.stringify(v));
function drawMini(canvas,world){
 canvas.width=world.width;canvas.height=world.height;const c=canvas.getContext('2d'),pixels=c.createImageData(world.width,world.height);
 for(let i=0;i<world.size;i++){const base=colors[world.material[i]]??[255,0,255],signal=world.signal[i]/255;for(let j=0;j<3;j++)pixels.data[i*4+j]=base[j]+(235-base[j])*signal*.6;pixels.data[i*4+3]=255;}c.putImageData(pixels,0,0);
}
function markup(){
 document.querySelector('.brush-panel').insertAdjacentHTML('beforebegin',`<section class="panel workshop-panel"><div class="section-label"><span>ASSEMBLY WORKSHOP</span><span id="energy-mode-badge">IDEAL</span></div>
 <label class="small-copy">Tool<select id="workshop-tool"><option value="paint">Paint material</option><option value="select">Select rectangle</option><option value="stamp">Place blueprint</option><option value="charge">Set energy endowment</option></select></label>
 <div class="two-fields"><label>X<input id="selection-x" type="number" min="0" value="0"></label><label>Y<input id="selection-y" type="number" min="0" value="0"></label></div>
 <div class="two-fields"><label>Width<input id="selection-w" type="number" min="1" max="256" value="8"></label><label>Height<input id="selection-h" type="number" min="1" max="256" value="8"></label></div>
 <div class="scene-actions"><button id="copy-selection" class="quiet">Copy selection</button><button id="copy-machine" class="quiet">Copy world</button><button id="rotate-blueprint" class="quiet" disabled>Rotate 90°</button><button id="undo-edit" class="quiet" disabled>Undo edit</button></div>
 <canvas id="blueprint-preview" aria-label="Authored blueprint preview" hidden></canvas><p id="blueprint-summary" class="small-copy">Drag with Select, then copy. Blueprints reset signal and computational memory.</p>
 <label class="small-copy">Placement<select id="stamp-policy"><option value="empty">Empty cells only</option><option value="replace">Replace existing matter</option></select></label>
 <div class="scene-actions"><button id="save-selection" class="quiet" disabled>Save selection</button><button id="load-selection" class="quiet">Load selection</button></div><input id="selection-file" type="file" accept=".json" hidden>
 <label class="small-copy">Energy tokens<input id="brush-energy" type="number" min="0" max="65535" value="128"></label><p class="small-copy">Energy is a finite abstract budget. Copying and charging are recorded editor inputs. Rotating machinery keeps its ports; gravity stays down.</p></section>`);
 document.querySelector('.transport-bar').insertAdjacentHTML('beforeend','<button id="blank-workshop" class="quiet">Blank world</button><button id="open-material-discovery" class="quiet">Discover</button>');
 document.querySelector('.right-rail').insertAdjacentHTML('afterbegin',`<section class="panel comparison-workshop"><div class="section-label"><span>PAIRED EXPERIMENT</span><button id="pin-machine" class="quiet small">Fork baseline</button></div><div id="machine-comparison" hidden><canvas id="machine-comparison-canvas" aria-label="Independent baseline world"></canvas><label class="check-label"><input id="sync-machine" type="checkbox" checked>Advance baseline in step</label><p id="machine-delta" class="small-copy"></p><button id="close-machine-comparison" class="quiet small">Close comparison</button></div><p class="small-copy">Fork, then damage or modify the current world. The baseline continues independently.</p></section>`);
 $('overlay').add(new Option('Finite energy','energy'));
 document.body.insertAdjacentHTML('beforeend',`<dialog id="blank-dialog"><form id="blank-form"><div class="dialog-heading"><div><div class="eyebrow">NEW MATERIAL WORKSHOP</div><h2>Give the machine room.</h2></div><button type="button" data-workshop-close="blank-dialog" class="quiet">✕</button></div><div class="two-fields"><label>Width<input id="blank-width" type="number" min="16" max="512" value="96" required></label><label>Height<input id="blank-height" type="number" min="16" max="512" value="64" required></label></div><div class="two-fields"><label>Power model<select id="blank-energy"><option value="finite">Finite energy tokens</option><option value="ideal">Historical ideal power</option></select></label><label>Seed<input id="blank-seed" type="number" min="0" max="4294967295" value="17" required></label></div><div class="dialog-footer"><p class="small-copy">Start empty, place a blueprint or paint a machine. Supply resources and energy explicitly.</p><button class="primary" type="submit">Create workshop</button></div></form></dialog>
 <dialog id="material-discovery-dialog"><div class="dialog-heading"><div><div class="eyebrow">FUNCTIONAL BLUEPRINT EVOLUTION</div><h2>Search for matter that works.</h2></div><button data-workshop-close="material-discovery-dialog" class="quiet">✕</button></div>
 <p class="small-copy">Bounded local programmes and physical arrangements compete within separate behavioural niches. Every candidate is evaluated with causal controls and a fixed resource budget.</p>
 <form id="material-discovery-form"><div class="discovery-options"><label>Domain<select id="material-discovery-domain"><option value="all">All domains</option><option value="lift">Finite water lift</option><option value="tissue">Resource-built contact</option></select></label><label>Candidates<select id="material-discovery-count"><option>8</option><option selected>16</option><option>32</option><option>64</option></select></label><label>Ticks<select id="material-discovery-ticks"><option>80</option><option selected>160</option><option>320</option></select></label><label>Seed<input id="material-discovery-seed" type="number" min="0" max="4294967295" value="20261202"></label></div><div class="scene-actions"><button id="run-material-discovery" class="primary" type="submit">Explore</button><button id="stop-material-discovery" type="button" class="quiet" disabled>Stop & retain</button><button id="resume-material-discovery" type="button" class="quiet" disabled>Resume</button><button id="save-material-discovery" type="button" class="quiet" disabled>Save archive</button><button id="load-material-discovery" type="button" class="quiet">Load archive</button></div></form><input id="material-discovery-file" type="file" accept=".json" hidden><progress id="material-discovery-progress" value="0" max="1"></progress><p id="material-discovery-status" class="small-copy">Ready. Candidate evolution yields to the interface in bounded batches.</p><div id="material-discovery-results" class="discovery-cards"></div></dialog>`);
}

export function createWorkshop(context){
 markup();
 const domains=$('material-discovery-domain');domains.replaceChildren(new Option('All domains','all'),...DISCOVERY_DOMAINS.map(d=>new Option(d.replaceAll('-',' '),d)));
 const state={tool:'paint',selection:null,start:null,blueprint:null,ghost:null,undo:null,comparison:null,campaign:null,busy:false,stop:false};
 const guard=fn=>(...args)=>{try{const result=fn(...args);result?.catch?.(e=>context.toast(e.message,true));return result;}catch(e){context.toast(e.message,true);}};
 const changed=()=>context.changed();
 function selectionFields(){if(!state.selection)return;for(const [key,id]of [['x','selection-x'],['y','selection-y'],['width','selection-w'],['height','selection-h']])$(id).value=state.selection[key];}
 function setTool(tool){state.tool=tool;$('workshop-tool').value=tool;state.ghost=null;changed();}
 function remember(){state.undo={snapshot:encodeWorld(context.world()),experiment:context.experiment(),activeStats:{...context.world().activeStats}};$('undo-edit').disabled=false;}
 function showBlueprint(){
  const b=state.blueprint;$('save-selection').disabled=!b;$('rotate-blueprint').disabled=!b;$('blueprint-preview').hidden=!b;if(!b)return;
  const c=$('blueprint-preview');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d'),image=ctx.createImageData(b.width,b.height);
  b.cells.forEach((cell,i)=>{const color=colors[cell[0]];for(let j=0;j<3;j++)image.data[i*4+j]=color[j];image.data[i*4+3]=255;});ctx.putImageData(image,0,0);
  $('blueprint-summary').textContent=`${b.name} · ${b.width} × ${b.height} · ${b.energyMode} power · ${b.cells.filter(c=>c[0]!==MAT.EMPTY).length} material cells`;
 }
 function capture(rect=state.selection){if(!rect)throw new Error('Select a rectangle first');state.blueprint=captureBlueprint(context.world(),rect,{name:context.experiment().name+' selection'});showBlueprint();setTool('stamp');return state.blueprint;}
 function rotate(){if(!state.blueprint)throw new Error('Copy a selection first');state.blueprint=rotateBlueprint(state.blueprint);showBlueprint();changed();return state.blueprint;}
 function stamp(x,y){if(!state.blueprint)throw new Error('Copy or load a selection first');remember();context.record({op:'stamp',x,y,blueprint:state.blueprint,options:{policy:$('stamp-policy').value}});changed();context.toast('Blueprint placed as an accounted editor operation.');}
 function worldChanged(){state.selection=null;state.start=null;state.ghost=null;state.undo=null;state.comparison=null;$('undo-edit').disabled=true;$('machine-comparison').hidden=true;const finite=context.world().energyMode==='finite';$('energy-mode-badge').textContent=finite?'FINITE ENERGY':'IDEAL POWER';$('brush-energy').disabled=!finite;}
 function pin(){const world=context.world(),baseline=decodeWorld(encodeWorld(world)).world;Object.assign(baseline.activeStats,world.activeStats);if(baseline.energy)Object.assign(baseline.energyStats,world.energyStats);state.comparison={world:baseline,experiment:context.experiment(),error:null};$('machine-comparison').hidden=false;$('sync-machine').checked=true;update();return baseline;}
 function afterStep(count){if(state.comparison&&$('sync-machine').checked&&!state.comparison.error){try{state.comparison.world.step(count);}catch(e){state.comparison.error=e.message;$('sync-machine').checked=false;}}}
 function update(){
  if(!state.comparison)return;const a=context.world(),b=state.comparison.world;drawMini($('machine-comparison-canvas'),b);
  if(a.width!==b.width||a.height!==b.height){$('machine-delta').textContent='Different world dimensions';return;}
  const fields=['material','temperature','signal','state','resource','orientation','program'];let sites=0;for(let i=0;i<a.size;i++)if(fields.some(k=>a[k][i]!==b[k][i])||(a.energy?.[i]??0)!==(b.energy?.[i]??0))sites++;
  const am=context.experiment().measure(a),bm=state.comparison.experiment.measure(b),pairs=[];
  for(const [key,value]of Object.entries(am))if(typeof value==='number'&&typeof bm[key]==='number'&&pairs.length<4)pairs.push(`${key}: ${value.toFixed(1)} / ${bm[key].toFixed(1)}`);
  $('machine-delta').textContent=`Current / baseline · ticks ${a.tickCount} / ${b.tickCount} · ${sites} changed sites. ${pairs.join(' · ')}${state.comparison.error?' · Baseline halted: '+state.comparison.error:''}`;
 }
 function inspectCandidate(candidate,mutate=false){
  let genome=candidate.genome,parent=null;
  if(mutate){parent=decodeWorld(candidateBlueprint(genome,{energyMode:state.campaign.config.energyMode})).world;genome=mutateGenome(genome,crypto.getRandomValues(new Uint32Array(1))[0]).genome;}
  const doc=candidateBlueprint(genome,{energyMode:state.campaign.config.energyMode});
  context.install(decodeWorld(doc).world,(mutate?'Mutation · ':'Discovery · ')+candidate.id,{measure:w=>measureGenomeWorld(w,genome),description:'Search-derived initial conditions. Run and inspect the physical mechanism; the archive records its measured parent and negative controls.'});
  if(parent){state.comparison={world:parent,experiment:{measure:w=>measureGenomeWorld(w,candidate.genome)},error:null};$('machine-comparison').hidden=false;$('sync-machine').checked=true;}
  $('material-discovery-dialog').close();changed();
 }
 function canResume(archive){return archive&&archive.status!=='complete'&&archive.config.candidates<=64&&archive.config.ticks<=320&&archive.config.batchTicks<=8;}
 function showCampaign(){
  const archive=state.campaign;if(!archive)return;
  $('save-material-discovery').disabled=false;$('resume-material-discovery').disabled=!canResume(archive);
  $('material-discovery-progress').max=archive.config.candidates;$('material-discovery-progress').value=archive.nextIndex;
  $('material-discovery-status').textContent=`${archive.nextIndex} evaluated · ${archive.summary?.functional??0} functional · ${archive.summary?.failed??0} failed · ${Object.keys(archive.archive).length} occupied niches · ${archive.status}${archive.status!=='complete'&&!canResume(archive)?' · Inspect here; resume this larger campaign with the headless discovery tool.':''}`;
  const root=$('material-discovery-results');root.replaceChildren();
  for(const candidate of discoveryElites(archive).sort((a,b)=>b.quality-a.quality).slice(0,16)){
   const card=document.createElement('article');card.className='discovery-card';
   const title=document.createElement('h3');title.textContent=candidate.genome.domain+' · '+candidate.id;
   const info=document.createElement('p');info.className='small-copy';info.textContent=`Quality ${Number(candidate.quality).toFixed(3)} · ${candidate.functional?'functional':'bounded candidate'} · parent ${candidate.parent??'founder'}`;
   const details=document.createElement('pre');details.textContent=JSON.stringify({measurements:candidate.controls?.intact,causal:candidate.causal,controls:candidate.controls,descriptors:candidate.descriptors},null,2).slice(0,1800);
   const load=document.createElement('button');load.className='quiet';load.textContent='Build this candidate';load.onclick=guard(()=>inspectCandidate(candidate));
   const mutate=document.createElement('button');mutate.className='quiet';mutate.textContent='Mutate & compare';mutate.onclick=guard(()=>inspectCandidate(candidate,true));
   card.append(title,info,details,load,mutate);root.append(card);
  }
  if(!root.children.length){const p=document.createElement('p');p.textContent='No functional niche retained. Failed and rejected candidates remain in the archive.';root.append(p);}
 }
 async function search(input){
  const config=input?.config??input;if(!config||config.candidates>64||config.ticks>320||(config.batchTicks??8)>8)throw new Error('Browser search supports at most 64 candidates, 320 ticks and batches of eight. Larger archives remain inspectable; resume them with the headless tool.');
  if(state.busy)return;state.busy=true;state.stop=false;context.setRunning(false);
  $('run-material-discovery').disabled=true;$('stop-material-discovery').disabled=false;$('resume-material-discovery').disabled=true;
  try{
   state.campaign=await runDiscovery(input,{shouldStop:()=>state.stop,onProgress:p=>{
    $('material-discovery-progress').max=p.total;$('material-discovery-progress').value=p.completed;
    $('material-discovery-status').textContent=`${p.completed} / ${p.total} evaluated · candidate tick ${p.pendingTick??0} · ${p.archiveCells??0} niches`;
   }});showCampaign();
  }finally{state.busy=false;$('run-material-discovery').disabled=false;$('stop-material-discovery').disabled=true;$('resume-material-discovery').disabled=!canResume(state.campaign);}
 }
 $('workshop-tool').onchange=()=>setTool($('workshop-tool').value);
 for(const id of ['selection-x','selection-y','selection-w','selection-h'])$(id).onchange=guard(()=>{state.selection={x:Number($('selection-x').value),y:Number($('selection-y').value),width:Number($('selection-w').value),height:Number($('selection-h').value)};changed();});
 $('copy-selection').onclick=guard(()=>capture(state.selection??{x:Number($('selection-x').value),y:Number($('selection-y').value),width:Number($('selection-w').value),height:Number($('selection-h').value)}));
 $('copy-machine').onclick=guard(()=>capture({x:0,y:0,width:context.world().width,height:context.world().height}));
 $('rotate-blueprint').onclick=guard(rotate);
 $('undo-edit').onclick=guard(()=>{if(!state.undo)return;const saved=state.undo;context.install(decodeWorld(saved.snapshot).world,saved.experiment.name,saved.experiment);Object.assign(context.world().activeStats,saved.activeStats);changed();context.toast('Restored the state before the edit; started a fresh recording.');});
 $('save-selection').onclick=guard(()=>context.download('material-machine-selection.json',state.blueprint));
 $('load-selection').onclick=()=>$('selection-file').click();
 $('selection-file').onchange=guard(async()=>{const f=$('selection-file').files[0];$('selection-file').value='';if(!f)return;if(f.size>32*1024*1024)throw new Error('Selection exceeds 32 MiB');state.blueprint=validateBlueprint(await f.text());showBlueprint();setTool('stamp');});
 $('blank-workshop').onclick=()=>{context.setRunning(false);$('blank-dialog').showModal();};
 $('blank-form').onsubmit=guard(event=>{event.preventDefault();const next=createWorld({width:Number($('blank-width').value),height:Number($('blank-height').value),seed:Number($('blank-seed').value),energyMode:$('blank-energy').value});context.install(next,'Blank '+next.energyMode+' workshop');$('blank-dialog').close();setTool('paint');});
 for(const button of document.querySelectorAll('[data-workshop-close]'))button.onclick=()=>$(button.dataset.workshopClose).close();
 $('pin-machine').onclick=guard(pin);$('close-machine-comparison').onclick=()=>{state.comparison=null;$('machine-comparison').hidden=true;};
 $('open-material-discovery').onclick=()=>{context.setRunning(false);$('material-discovery-dialog').showModal();};
 $('material-discovery-form').onsubmit=guard(event=>{event.preventDefault();const domain=$('material-discovery-domain').value,seed=Number($('material-discovery-seed').value);return search({id:`browser-material-${seed}`,seed,domains:domain==='all'?DISCOVERY_DOMAINS:[domain],energyMode:'finite',candidates:Number($('material-discovery-count').value),ticks:Number($('material-discovery-ticks').value),batchTicks:4});});
 $('stop-material-discovery').onclick=()=>{state.stop=true;$('material-discovery-status').textContent='Stopping after the current bounded batch…';};
 $('resume-material-discovery').onclick=guard(()=>search(state.campaign));
 $('save-material-discovery').onclick=guard(()=>context.download('material-machine-discovery.json',state.campaign));
 $('load-material-discovery').onclick=()=>$('material-discovery-file').click();
 $('material-discovery-file').onchange=guard(async()=>{const file=$('material-discovery-file').files[0];$('material-discovery-file').value='';if(!file)return;if(file.size>32*1024*1024)throw new Error('Archive exceeds 32 MiB');state.campaign=validateDiscoveryCheckpoint(JSON.parse(await file.text()));showCampaign();});
 return {
  worldChanged,update,afterStep,beforePaint:remember,capture,rotate,stamp,pin,
  get state(){return state;},get overlay(){return {selection:state.selection,stamp:state.tool==='stamp'&&state.blueprint&&state.ghost?{...state.ghost,blueprint:state.blueprint}:null};},
  pointerDown(event,point){
   if(state.tool==='select'){context.setRunning(false);state.start=point;state.selection={x:point.x,y:point.y,width:1,height:1};selectionFields();changed();return true;}
   if(state.tool==='stamp'){if(event.button===0)stamp(point.x,point.y);return true;}
   if(state.tool==='charge'){remember();context.record({op:'charge',x:point.x,y:point.y,energy:Number($('brush-energy').value)});changed();return true;}
   return false;
  },
  pointerMove(point){
   const w=context.world();point={x:Math.max(0,Math.min(w.width-1,point.x)),y:Math.max(0,Math.min(w.height-1,point.y))};
   state.ghost=point;
   if(state.start){const x=Math.min(state.start.x,point.x),y=Math.min(state.start.y,point.y);state.selection={x,y,width:Math.min(256,Math.abs(point.x-state.start.x)+1),height:Math.min(256,Math.abs(point.y-state.start.y)+1)};selectionFields();}changed();
  },
  pointerUp(){state.start=null;},
  rotateKey(){if(state.tool==='stamp'&&state.blueprint){rotate();return true;}return false;},
  importSelection(doc){state.blueprint=validateBlueprint(doc);showBlueprint();setTool('stamp');},
 };
}
