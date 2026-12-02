import { createWorld, MAT, MATERIALS } from '../src/engine.js';
import { encodeWorld, decodeWorld } from '../src/io/world-format.js';
import { captureBlueprint, rotateBlueprint, stampBlueprint, validateBlueprint } from '../src/io/blueprints.js';
import { runDiscovery, DISCOVERY_DOMAINS, REPAIR_DAMAGE, validateDiscoveryCheckpoint, discoveryElites, candidateBlueprint, mutateGenome, measureGenomeWorld } from '../src/discovery/index.js';
import { candidatePage, materialAxes, readArchiveFile } from './archive-view.js';
import { createRepairScenario, observeRepairScenario } from '../src/experiments/repair-scenarios.js';

const $=id=>document.getElementById(id);
const colors=MATERIALS.map(m=>[1,3,5].map(p=>parseInt(m.color.slice(p,p+2),16)));
const clone=v=>JSON.parse(JSON.stringify(v));
function drawMini(canvas,world){
 canvas.width=world.width;canvas.height=world.height;const c=canvas.getContext('2d'),pixels=c.createImageData(world.width,world.height);
 for(let i=0;i<world.size;i++){const base=colors[world.material[i]]??[255,0,255],signal=world.signal[i]/255;for(let j=0;j<3;j++)pixels.data[i*4+j]=base[j]+(235-base[j])*signal*.6;pixels.data[i*4+3]=255;}c.putImageData(pixels,0,0);
}
function markup(){
 document.querySelector('.brush-panel').insertAdjacentHTML('beforeend','<label id="material-mode-label" class="small-copy" hidden>Material mode<select id="material-mode"></select></label><p id="material-mode-help" class="small-copy" hidden></p>');
 document.querySelector('.brush-panel').insertAdjacentHTML('afterend',`<section class="panel workshop-panel"><div class="section-label"><span>ASSEMBLY WORKSHOP</span><span id="energy-mode-badge">IDEAL</span></div>
 <label class="small-copy">Tool<select id="workshop-tool"><option value="paint">Paint material</option><option value="select">Select rectangle</option><option value="stamp">Place blueprint</option><option value="charge">Set energy endowment</option></select></label>
 <div class="two-fields"><label>X<input id="selection-x" type="number" min="0" value="0"></label><label>Y<input id="selection-y" type="number" min="0" value="0"></label></div>
 <div class="two-fields"><label>Width<input id="selection-w" type="number" min="1" max="256" value="8"></label><label>Height<input id="selection-h" type="number" min="1" max="256" value="8"></label></div>
 <div class="scene-actions"><button id="copy-selection" class="quiet">Copy selection</button><button id="copy-machine" class="quiet">Copy world</button><button id="rotate-blueprint" class="quiet" disabled>Rotate 90°</button><button id="undo-edit" class="quiet" disabled>Undo edit</button></div>
 <canvas id="blueprint-preview" aria-label="Authored blueprint preview" hidden></canvas><p id="blueprint-summary" class="small-copy">Drag with Select, then copy. Blueprints reset signal and computational memory.</p>
 <label class="small-copy">Placement<select id="stamp-policy"><option value="empty">Empty cells only</option><option value="replace">Replace existing matter</option></select></label>
 <div class="scene-actions"><button id="save-selection" class="quiet" disabled>Save selection</button><button id="load-selection" class="quiet">Load selection</button></div><input id="selection-file" type="file" accept=".json" hidden>
 <label class="small-copy">Energy tokens<input id="brush-energy" type="number" min="0" max="65535" value="128"></label><p class="small-copy">Energy is a finite abstract budget. Copying and charging are recorded editor inputs. Rotating machinery keeps its ports; gravity stays down.</p></section>`);
 document.querySelector('.transport-bar').insertAdjacentHTML('beforeend','<button id="blank-workshop" class="quiet">Blank world</button><button id="open-repair-lab" class="quiet">Repair lab</button><button id="open-material-discovery" class="quiet">Discover</button>');
 document.querySelector('.observations').insertAdjacentHTML('beforebegin',`<section id="repair-observer" class="panel" hidden><div class="section-label"><span>BENT-PATH REPAIR</span><span id="repair-condition"></span></div><p id="repair-phase" class="small-copy"></p><div class="repair-actions"><button id="repair-advance" class="quiet">Advance to damage</button><button id="repair-apply" class="primary" disabled>Apply damage</button><button id="repair-save" class="quiet">Save protocol replay</button></div><p id="repair-evidence" class="small-copy"></p></section>`);
 document.querySelector('.right-rail').insertAdjacentHTML('afterbegin',`<section class="panel comparison-workshop"><div class="section-label"><span>PAIRED EXPERIMENT</span><button id="pin-machine" class="quiet small">Fork baseline</button></div><div id="machine-comparison" hidden><canvas id="machine-comparison-canvas" aria-label="Independent baseline world"></canvas><label class="check-label"><input id="sync-machine" type="checkbox" checked>Advance baseline in step</label><p id="machine-delta" class="small-copy"></p><button id="close-machine-comparison" class="quiet small">Close comparison</button></div><p class="small-copy">Fork, then damage or modify the current world. The baseline continues independently.</p></section>`);
 $('overlay').add(new Option('Finite energy','energy'));
 document.body.insertAdjacentHTML('beforeend',`<dialog id="repair-dialog"><form id="repair-form"><div class="dialog-heading"><div><div class="eyebrow">STRUCTURE · SIGNAL · PHYSICAL WORK</div><h2>Test what repair restores.</h2></div><button type="button" data-workshop-close="repair-dialog" class="quiet">✕</button></div><p>Choose a directed path and a causal control. The three stages use explicit recorded edits. Local material rules perform the reconstruction after resource is supplied.</p><div class="two-fields"><label>Path geometry<select id="repair-shape"><option value="meander">Meander</option><option value="stair">Stair</option><option value="elbow">Elbow</option></select></label><label>Condition<select id="repair-control"><option value="funded">Funded templates + power</option><option value="starved">No repair resource</option><option value="underfunded">Insufficient local resource</option><option value="template-loss">Destroyed structural memory</option><option value="misoriented">Wrong output orientations</option><option value="unpowered">No actuation energy</option></select></label></div><div class="two-fields"><label>Lesions<select id="repair-geometry"><option value="corners">Corners first</option><option value="scattered">Scattered sites</option><option value="contiguous">Contiguous gap</option></select></label><label>Removed channel cells<input id="repair-count" type="number" min="1" max="12" value="8" required></label></div><div class="dialog-footer"><p class="small-copy">Every replacement needs a surviving adjacent template and 8 resource units. A physical output additionally needs 8 finite energy tokens.</p><button type="submit" class="primary">Build repair experiment</button></div></form></dialog>
 <dialog id="blank-dialog"><form id="blank-form"><div class="dialog-heading"><div><div class="eyebrow">NEW MATERIAL WORKSHOP</div><h2>Give the machine room.</h2></div><button type="button" data-workshop-close="blank-dialog" class="quiet">✕</button></div><div class="two-fields"><label>Width<input id="blank-width" type="number" min="16" max="512" value="96" required></label><label>Height<input id="blank-height" type="number" min="16" max="512" value="64" required></label></div><div class="two-fields"><label>Power model<select id="blank-energy"><option value="finite">Finite energy tokens</option><option value="ideal">Historical ideal power</option></select></label><label>Seed<input id="blank-seed" type="number" min="0" max="4294967295" value="17" required></label></div><div class="dialog-footer"><p class="small-copy">Start empty, place a blueprint or paint a machine. Supply resources and energy explicitly.</p><button class="primary" type="submit">Create workshop</button></div></form></dialog>
 <dialog id="material-discovery-dialog"><div class="dialog-heading"><div><div class="eyebrow">FUNCTIONAL BLUEPRINT EVOLUTION</div><h2>Search for matter that works.</h2></div><button data-workshop-close="material-discovery-dialog" class="quiet">✕</button></div>
 <p class="small-copy">Bounded local programmes and physical arrangements compete within separate behavioural niches. Every candidate is evaluated with causal controls and a fixed resource budget.</p>
 <form id="material-discovery-form"><div class="discovery-options"><label>Domain<select id="material-discovery-domain"><option value="all">All domains</option><option value="lift">Finite water lift</option><option value="tissue">Resource-built contact</option></select></label><label>Candidates<select id="material-discovery-count"><option>8</option><option selected>16</option><option>32</option><option>64</option></select></label><label>Ticks<select id="material-discovery-ticks"><option>80</option><option selected>160</option><option>320</option></select></label><label>Seed<input id="material-discovery-seed" type="number" min="0" max="4294967295" value="20261202"></label></div><div class="scene-actions"><button id="run-material-discovery" class="primary" type="submit">Explore</button><button id="stop-material-discovery" type="button" class="quiet" disabled>Stop & retain</button><button id="resume-material-discovery" type="button" class="quiet" disabled>Resume</button><button id="save-material-discovery" type="button" class="quiet" disabled>Save archive</button><button id="load-material-discovery" type="button" class="quiet">Load archive</button></div></form><input id="material-discovery-file" type="file" accept=".json,.gz" hidden><progress id="material-discovery-progress" value="0" max="1"></progress><p id="material-discovery-status" class="small-copy">Ready. Candidate evolution yields to the interface in bounded batches.</p>
 <div id="material-archive-controls" hidden><div class="archive-toolbar"><label>Archive domain<select id="material-archive-domain"><option value="all">All domains</option></select></label><button id="material-archive-previous" class="quiet">Previous</button><span id="material-archive-page" class="small-copy"></span><button id="material-archive-next" class="quiet">Next</button><button id="material-archive-clear" class="quiet" hidden>Clear niche selection</button></div><div class="archive-map-row"><canvas id="material-archive-map" width="320" height="220" aria-label="Material behavioural niche map" hidden></canvas><p id="material-archive-map-label" class="small-copy">Each domain has its own descriptor space. All domains alternates their leaders without comparing unrelated quality scores.</p></div></div>
 <div id="material-discovery-results" class="discovery-cards"></div></dialog>`);
}

export function createWorkshop(context){
 markup();
 const domains=$('material-discovery-domain');domains.replaceChildren(new Option('All domains','all'),...DISCOVERY_DOMAINS.map(d=>new Option(d.replaceAll('-',' '),d)));
 const state={tool:'paint',selection:null,start:null,blueprint:null,ghost:null,undo:null,comparison:null,campaign:null,busy:false,stop:false,archiveDomain:'all',archivePage:0,archiveSelected:null,repair:null};
 const guard=fn=>(...args)=>{try{const result=fn(...args);result?.catch?.(e=>context.toast(e.message,true));return result;}catch(e){context.toast(e.message,true);}};
 const changed=()=>context.changed();
 function materialChanged(id){
  const modes=id===MAT.SENSOR?[[0,'Contact behind'],[1,'Temperature ≥ threshold'],[2,'Water behind'],[3,'Resource ≥ threshold'],[4,'Temperature ≤ threshold']]
   :id===MAT.PROBE?[[0,'Finite energy ≥ threshold'],[1,'Local water count ≥ threshold']]
   :id===MAT.GROWTH_APEX?[[0,'Straight filament'],[1,'Resource-paid branches'],[2,'Local nutrient cue']]
   :id===MAT.SCAFFOLD?[[0,'Rebuild facing north'],[1,'Rebuild facing east'],[2,'Rebuild facing south'],[3,'Rebuild facing west']]
   :id===MAT.SORTER?MATERIALS.filter(m=>m.motion!=='static'||m.id===MAT.NUTRIENT).map(m=>[m.id,m.name+' goes forward']):null;
  const tips={
   [MAT.SENSOR]:'Samples the cell behind; emits forward. State sets the threshold. Zero uses defaults: hot 60, cold 40, resource 1.',
   [MAT.PROBE]:'Samples behind; emits forward. State is the minimum energy tokens or local water count (1–4). Zero means one. Energy needs finite mode.',
   [MAT.GROWTH_APEX]:'Consumes 12 resource units per new cell. Facing guides growth; local nutrient sensing looks one neighbourhood ahead. Branches require enough local reserve.',
   [MAT.SCAFFOLD]:`Facing points to the repair target. State is the rebuilt material ID: wire ${MAT.WIRE}, tissue ${MAT.TISSUE} or splitter ${MAT.SPLITTER}. Programme chooses its output direction. Each repair consumes 8 local resource units.`,
   [MAT.VESSEL]:'Programme 0 uses the facing port. Values 1–15 are port sums: north 1, east 2, south 4, west 8. Resource and signal follow those ports.',
   [MAT.SORTER]:'Reads matter behind. Matching material goes forward; other movable matter goes right. State 0 runs continuously; state 1 requires an incoming signal. Successful transport consumes 8 energy tokens in finite mode.',
   [MAT.CLOCK]:'State sets the half-period in ticks. Zero defaults to 8. This is an explicit electronic timing rule; material clocks in the collection use moving matter.',
   [MAT.SHUTTLE]:'A left-side signal transports a token forward; a right-side signal transports it backward. Equal requests cancel. Successful transfer consumes 8 energy tokens in finite mode.',
   [MAT.PROGRAM]:'Programme selects a local code bank entry. Every tick is capped at 16 validated instructions with no jumps, recursion or dynamic code.'
  };
  $('material-mode-label').hidden=!modes;$('material-mode-help').hidden=!tips[id];$('material-mode-help').textContent=tips[id]??'';
  if(modes){$('material-mode').replaceChildren(...modes.map(([value,label])=>new Option(label,String(value))));$('material-mode').value=$('brush-program').value;}
 }
 function selectionFields(){if(!state.selection)return;for(const [key,id]of [['x','selection-x'],['y','selection-y'],['width','selection-w'],['height','selection-h']])$(id).value=state.selection[key];}
 function setTool(tool){state.tool=tool;$('workshop-tool').value=tool;state.ghost=null;changed();}
 function remember(){state.undo={snapshot:encodeWorld(context.world()),experiment:context.experiment(),activeStats:{...context.world().activeStats},repairNext:state.repair?.next??0};$('undo-edit').disabled=false;}
 function showBlueprint(){
  const b=state.blueprint;$('save-selection').disabled=!b;$('rotate-blueprint').disabled=!b;$('blueprint-preview').hidden=!b;if(!b)return;
  const c=$('blueprint-preview');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d'),image=ctx.createImageData(b.width,b.height);
  b.cells.forEach((cell,i)=>{const color=colors[cell[0]];for(let j=0;j<3;j++)image.data[i*4+j]=color[j];image.data[i*4+3]=255;});ctx.putImageData(image,0,0);
  $('blueprint-summary').textContent=`${b.name} · ${b.width} × ${b.height} · ${b.energyMode} power · ${b.cells.filter(c=>c[0]!==MAT.EMPTY).length} material cells`;
 }
 function capture(rect=state.selection){if(!rect)throw new Error('Select a rectangle first');state.blueprint=captureBlueprint(context.world(),rect,{name:context.experiment().name+' selection'});showBlueprint();setTool('stamp');return state.blueprint;}
 function rotate(){if(!state.blueprint)throw new Error('Copy a selection first');state.blueprint=rotateBlueprint(state.blueprint);showBlueprint();changed();return state.blueprint;}
 function stamp(x,y){if(!state.blueprint)throw new Error('Copy or load a selection first');remember();context.record({op:'stamp',x,y,blueprint:state.blueprint,options:{policy:$('stamp-policy').value}});changed();context.toast('Blueprint placed as an accounted editor operation.');}
 function worldChanged({repairNext=0}={}){state.selection=null;state.start=null;state.ghost=null;state.undo=null;state.comparison=null;$('undo-edit').disabled=true;$('machine-comparison').hidden=true;const finite=context.world().energyMode==='finite';$('energy-mode-badge').textContent=finite?'FINITE ENERGY':'IDEAL POWER';$('brush-energy').disabled=!finite;state.repair=context.experiment().repairScenario?{scenario:context.experiment().repairScenario,next:repairNext,advancing:false}:null;updateRepair();}
 function updateRepair(){
  const repair=state.repair;$('repair-observer').hidden=!repair;if(!repair)return;
  const {scenario,next}=repair,group=scenario.groups[next],world=context.world(),m=observeRepairScenario(world,scenario),target=group?.tick??scenario.replay.endTick;
  $('repair-condition').textContent=scenario.options.condition;
  $('repair-phase').textContent=group?`${group.description} Target tick ${group.tick}; current tick ${world.tickCount}.`:'Observe the reconstructed path and the output payload. Geometry, signal and work are measured independently.';
  $('repair-advance').textContent=repair.advancing?'Advancing…':group?.advanceLabel??'Observe recovery';$('repair-advance').disabled=repair.advancing||world.tickCount>=target;
  $('repair-apply').textContent=group?.label??'Protocol applied';$('repair-apply').disabled=repair.advancing||!group||world.tickCount<group.tick;
  $('repair-evidence').textContent=`Missing channel sites ${m.missingSites} · correct orientations ${m.correctlyOrientedSites}/${scenario.lesionIndices.length} · downstream signal ${m.outputSignal}/255 · physical payload delivered ${m.physicalOutput?'yes':'no'} · repair resource remaining ${m.remainingResource}. ${scenario.expected.boundary}`;
 }
 async function advanceRepair(){
  const repair=state.repair;if(!repair||repair.advancing)return;const original=context.world(),target=repair.scenario.groups[repair.next]?.tick??repair.scenario.replay.endTick;context.setRunning(false);repair.advancing=true;updateRepair();
  try{while(context.world()===original&&state.repair===repair&&original.tickCount<target){context.advance(Math.min(8,target-original.tickCount));await new Promise(resolve=>setTimeout(resolve,0));}}
  finally{repair.advancing=false;updateRepair();}
 }
 function applyRepairGroup(){
  const repair=state.repair,group=repair?.scenario.groups[repair.next];if(!group)return;
  if(context.world().tickCount<group.tick)throw new Error('Advance through the observation interval before applying this intervention.');
  remember();context.setRunning(false);for(const event of group.events){const {tick,...edit}=event;context.record(edit);}repair.next++;changed();updateRepair();context.toast(group.label+' recorded at tick '+context.world().tickCount+'.');
 }
 function pin(){const world=context.world(),baseline=decodeWorld(encodeWorld(world)).world;Object.assign(baseline.activeStats,world.activeStats);if(baseline.energy)Object.assign(baseline.energyStats,world.energyStats);state.comparison={world:baseline,experiment:context.experiment(),error:null};$('machine-comparison').hidden=false;$('sync-machine').checked=true;update();return baseline;}
 function afterStep(count){if(state.comparison&&$('sync-machine').checked&&!state.comparison.error){try{state.comparison.world.step(count);}catch(e){state.comparison.error=e.message;$('sync-machine').checked=false;}}}
 function update(){
  updateRepair();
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
  const targets=state.campaign.config.damageTargets??REPAIR_DAMAGE;
  const repair=genome.domain==='repair';
  context.install(decodeWorld(doc).world,(mutate?'Mutation · ':'Discovery · ')+candidate.id,{measure:w=>measureGenomeWorld(w,genome,{damage:targets}),description:repair?`Search-derived repair geometry. Establish the signal for ${state.campaign.config.damageTick??40} ticks, then apply the recorded lesion. Surviving local templates and finite resources must restore the path.`:'Search-derived initial conditions. Run and inspect the physical mechanism; the archive records its measured parent and negative controls.',
   actions:repair?[{id:'discovery-damage',label:'Apply recorded channel lesion',kind:'erase',cells:targets.map(x=>({x,y:14}))}]:[]});
  if(parent){state.comparison={world:parent,experiment:{measure:w=>measureGenomeWorld(w,candidate.genome)},error:null};$('machine-comparison').hidden=false;$('sync-machine').checked=true;}
  $('material-discovery-dialog').close();changed();
 }
 function canResume(archive){return archive&&archive.status!=='complete'&&archive.config.candidates<=64&&archive.config.ticks<=320&&archive.config.batchTicks<=8;}
 function showArchiveMap(archive){
  const domain=state.archiveDomain,canvas=$('material-archive-map');canvas.hidden=domain==='all';
  if(domain==='all'){$('material-archive-map-label').textContent='All domains alternates leaders within each domain. Quality scores describe different functions and are not ranked against one another.';return;}
  const axes=materialAxes(domain),ctx=canvas.getContext('2d'),bins=archive.config.bins,origin={x:38,y:12,width:270,height:170};
  ctx.fillStyle='#0b151c';ctx.fillRect(0,0,320,220);ctx.font='10px ui-monospace';
  for(let y=0;y<bins;y++)for(let x=0;x<bins;x++){
   const index=archive.archive[`${domain}:${x}:${y}`],candidate=Number.isInteger(index)?archive.results[index]:null;
   ctx.fillStyle=candidate?`hsl(${candidate.functional?156:39} 44% ${24+38*candidate.quality}%)`:'#182a33';
   const px=origin.x+x*origin.width/bins,py=origin.y+(bins-1-y)*origin.height/bins;
   ctx.fillRect(px+1,py+1,origin.width/bins-2,origin.height/bins-2);
   if(candidate?.id===state.archiveSelected){ctx.strokeStyle='#f5e4b5';ctx.lineWidth=2;ctx.strokeRect(px+1,py+1,origin.width/bins-2,origin.height/bins-2);}
  }
  ctx.fillStyle='#a6c9c5';ctx.fillText(axes[0]+'  →',origin.x,206);ctx.save();ctx.translate(15,170);ctx.rotate(-Math.PI/2);ctx.fillText(axes[1]+'  →',0,0);ctx.restore();
  $('material-archive-map-label').textContent=`${domain} · ${axes.join(' × ')}. Click an occupied niche to inspect its retained candidate. Green indicates functional output under this campaign’s causal controls; amber retains an incomplete mechanism.`;
 }
 function showCampaign(){
  const archive=state.campaign;if(!archive)return;
  $('save-material-discovery').disabled=false;$('resume-material-discovery').disabled=!canResume(archive);
  $('material-discovery-progress').max=archive.config.candidates;$('material-discovery-progress').value=archive.nextIndex;
  $('material-discovery-status').textContent=`${archive.nextIndex} evaluated · ${archive.summary?.functional??0} functional · ${archive.summary?.failed??0} failed · ${Object.keys(archive.archive).length} occupied niches · ${archive.status}${archive.status!=='complete'&&!canResume(archive)?' · Inspect here; resume this larger campaign with the headless discovery tool.':''}`;
  $('material-archive-controls').hidden=false;
  const domains=['all',...archive.config.domains];if(!domains.includes(state.archiveDomain))state.archiveDomain='all';
  $('material-archive-domain').replaceChildren(...domains.map(d=>new Option(d==='all'?'All domains':d,d)));$('material-archive-domain').value=state.archiveDomain;
  const page=candidatePage(discoveryElites(archive),{domain:state.archiveDomain,page:state.archivePage,selected:state.archiveSelected});state.archivePage=page.page;
  $('material-archive-page').textContent=`${page.page+1} / ${page.pages} · ${page.total} retained`;
  $('material-archive-previous').disabled=page.page===0;$('material-archive-next').disabled=page.page+1>=page.pages;$('material-archive-clear').hidden=!state.archiveSelected;showArchiveMap(archive);
  const root=$('material-discovery-results');root.replaceChildren();
  for(const candidate of page.candidates){
   const card=document.createElement('article');card.className='discovery-card';
   const title=document.createElement('h3');title.textContent=candidate.genome.domain+' · '+candidate.id;
   const info=document.createElement('p');info.className='small-copy';info.textContent=`Quality ${Number(candidate.quality).toFixed(3)} · ${candidate.functional?'functional':'bounded candidate'} · parent ${candidate.parent??'founder'}`;
   const preview=document.createElement('canvas');preview.className='candidate-preview';preview.setAttribute('aria-label','Initial material arrangement');drawMini(preview,decodeWorld(candidateBlueprint(candidate.genome,{energyMode:archive.config.energyMode})).world);
   const caption=document.createElement('p');caption.className='small-copy';caption.textContent='Initial blueprint · measurements below are from the completed evaluation.';
   const details=document.createElement('details'),summary=document.createElement('summary'),raw=document.createElement('pre');summary.textContent='Measurements, lineage and causal controls';raw.textContent=JSON.stringify({parent:candidate.parent,operations:candidate.operations,measurements:candidate.controls?.intact,causal:candidate.causal,controls:candidate.controls,descriptors:candidate.descriptors},null,2);details.append(summary,raw);
   const load=document.createElement('button');load.className='quiet';load.textContent='Build this candidate';load.onclick=guard(()=>inspectCandidate(candidate));
   const mutate=document.createElement('button');mutate.className='quiet';mutate.textContent='Mutate & compare';mutate.onclick=guard(()=>inspectCandidate(candidate,true));
   card.append(preview,title,info,caption,details,load,mutate);root.append(card);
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
   }});state.archivePage=0;state.archiveSelected=null;showCampaign();
  }finally{state.busy=false;$('run-material-discovery').disabled=false;$('stop-material-discovery').disabled=true;$('resume-material-discovery').disabled=!canResume(state.campaign);}
 }
 $('workshop-tool').onchange=()=>setTool($('workshop-tool').value);
 $('material-mode').onchange=()=>{$('brush-program').value=$('material-mode').value;};
 $('brush-program').addEventListener('input',()=>{$('material-mode').value=$('brush-program').value;});
 for(const id of ['selection-x','selection-y','selection-w','selection-h'])$(id).onchange=guard(()=>{state.selection={x:Number($('selection-x').value),y:Number($('selection-y').value),width:Number($('selection-w').value),height:Number($('selection-h').value)};changed();});
 $('copy-selection').onclick=guard(()=>capture(state.selection??{x:Number($('selection-x').value),y:Number($('selection-y').value),width:Number($('selection-w').value),height:Number($('selection-h').value)}));
 $('copy-machine').onclick=guard(()=>capture({x:0,y:0,width:context.world().width,height:context.world().height}));
 $('rotate-blueprint').onclick=guard(rotate);
 $('undo-edit').onclick=guard(()=>{if(!state.undo)return;const saved=state.undo;context.install(decodeWorld(saved.snapshot).world,saved.experiment.name,saved.experiment);if(state.repair)state.repair.next=saved.repairNext;Object.assign(context.world().activeStats,saved.activeStats);changed();updateRepair();context.toast('Restored the state before the edit; started a fresh recording.');});
 $('save-selection').onclick=guard(()=>context.download('material-machine-selection.json',state.blueprint));
 $('load-selection').onclick=()=>$('selection-file').click();
 $('selection-file').onchange=guard(async()=>{const f=$('selection-file').files[0];$('selection-file').value='';if(!f)return;if(f.size>32*1024*1024)throw new Error('Selection exceeds 32 MiB');state.blueprint=validateBlueprint(await f.text());showBlueprint();setTool('stamp');});
 $('blank-workshop').onclick=()=>{context.setRunning(false);$('blank-dialog').showModal();};
 $('blank-form').onsubmit=guard(event=>{event.preventDefault();const next=createWorld({width:Number($('blank-width').value),height:Number($('blank-height').value),seed:Number($('blank-seed').value),energyMode:$('blank-energy').value});context.install(next,'Blank '+next.energyMode+' workshop');$('blank-dialog').close();setTool('paint');});
 $('open-repair-lab').onclick=()=>{context.setRunning(false);$('repair-dialog').showModal();};
 $('repair-form').onsubmit=guard(event=>{event.preventDefault();const scenario=createRepairScenario({shape:$('repair-shape').value,condition:$('repair-control').value,geometry:$('repair-geometry').value,count:Number($('repair-count').value),seed:17});context.install(decodeWorld(scenario.replay.initial).world,scenario.name,{description:scenario.description,repairScenario:scenario,measure:w=>observeRepairScenario(w,scenario)});$('repair-dialog').close();setTool('paint');});
 $('repair-advance').onclick=guard(advanceRepair);$('repair-apply').onclick=guard(applyRepairGroup);$('repair-save').onclick=guard(()=>context.download(state.repair.scenario.id+'.json',state.repair.scenario.replay));
 for(const button of document.querySelectorAll('[data-workshop-close]'))button.onclick=()=>$(button.dataset.workshopClose).close();
 $('pin-machine').onclick=guard(pin);$('close-machine-comparison').onclick=()=>{state.comparison=null;$('machine-comparison').hidden=true;};
 $('open-material-discovery').onclick=()=>{context.setRunning(false);$('material-discovery-dialog').showModal();};
 $('material-discovery-form').onsubmit=guard(event=>{event.preventDefault();const domain=$('material-discovery-domain').value,seed=Number($('material-discovery-seed').value);return search({id:`browser-material-${seed}`,seed,domains:domain==='all'?DISCOVERY_DOMAINS:[domain],energyMode:'finite',candidates:Number($('material-discovery-count').value),ticks:Number($('material-discovery-ticks').value),batchTicks:4});});
 $('stop-material-discovery').onclick=()=>{state.stop=true;$('material-discovery-status').textContent='Stopping after the current bounded batch…';};
 $('resume-material-discovery').onclick=guard(()=>search(state.campaign));
 $('save-material-discovery').onclick=guard(()=>context.download('material-machine-discovery.json',state.campaign));
 $('load-material-discovery').onclick=()=>$('material-discovery-file').click();
 $('material-discovery-file').onchange=guard(async()=>{const file=$('material-discovery-file').files[0];$('material-discovery-file').value='';if(!file)return;if(state.busy)throw new Error('Stop the current discovery before loading another archive.');const next=validateDiscoveryCheckpoint(await readArchiveFile(file));state.campaign=next;state.archivePage=0;state.archiveSelected=null;state.archiveDomain='all';showCampaign();});
 $('material-archive-domain').onchange=()=>{state.archiveDomain=$('material-archive-domain').value;state.archivePage=0;state.archiveSelected=null;showCampaign();};
 $('material-archive-previous').onclick=()=>{state.archivePage--;showCampaign();};$('material-archive-next').onclick=()=>{state.archivePage++;showCampaign();};
 $('material-archive-clear').onclick=()=>{state.archiveSelected=null;state.archivePage=0;showCampaign();};
 $('material-archive-map').onclick=event=>{const rect=event.currentTarget.getBoundingClientRect(),x=(event.clientX-rect.left)*320/rect.width,y=(event.clientY-rect.top)*220/rect.height,bins=state.campaign.config.bins;
  if(x<38||x>=308||y<12||y>=182)return;const bx=Math.floor((x-38)/270*bins),by=bins-1-Math.floor((y-12)/170*bins),index=state.campaign.archive[`${state.archiveDomain}:${bx}:${by}`];if(!Number.isInteger(index))return;state.archiveSelected=state.campaign.results[index].id;state.archivePage=0;showCampaign();};
 return {
  worldChanged,update,afterStep,beforePaint:remember,capture,rotate,stamp,pin,materialChanged,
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
