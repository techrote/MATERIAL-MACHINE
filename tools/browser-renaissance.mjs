/** Offline owner workflows and integer Node/browser parity. Playwright is test-only. */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {EXPERIMENTS,instantiateExperiment} from '../src/experiments/index.js';
import {MAT,MATERIALS} from '../src/engine.js';
import {runReplay} from '../src/io/replay.js';
import {validateDiscoveryCheckpoint,runDiscovery} from '../src/discovery/index.js';
const root=resolve(import.meta.dirname,'..'),name=process.argv.includes('--firefox')?'firefox':'chromium';
const out=resolve(process.env.MM_RENAISSANCE_OUTPUT||`.browser-renaissance/${name}`);await mkdir(out,{recursive:true});
const driver=process.env.MM_PLAYWRIGHT_MODULE||'playwright',playwright=await import(driver.startsWith('/')?pathToFileURL(driver):driver);
const artifact=resolve(process.env.MM_ARTIFACT||'dist/MATERIAL-MACHINE.html'),bytes=await readFile(artifact);
const report={schema:'material-machine/browser-renaissance',version:1,browser:name,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),artifactSHA256:createHash('sha256').update(bytes).digest('hex'),checks:[],errors:[],network:[],status:'running'};
let browser,page;const check=(name,data={})=>report.checks.push({name,...data});
try{
 const executablePath=process.env[name==='chromium'?'MM_CHROMIUM_PATH':'MM_FIREFOX_PATH'];
 browser=await playwright[name].launch({headless:true,...(executablePath?{executablePath}:{}),args:name==='chromium'?['--no-sandbox','--disable-dev-shm-usage']:[]});report.browserVersion=browser.version();
 const context=await browser.newContext({viewport:{width:1600,height:1050},offline:true,acceptDownloads:true});page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))report.network.push(r.url());});
 await page.goto(pathToFileURL(artifact).href);await page.waitForFunction(()=>!!window.materialLab);check('standalone-launch');assert.equal(await page.locator('.material-button').count(),MATERIALS.length);check('all-registered-materials-authorable',{materials:MATERIALS.length});
 for(const experiment of EXPERIMENTS){
  const {world}=instantiateExperiment(experiment.id);world.step(experiment.ticks);const expected=world.hash();
  const actual=await page.evaluate(({id,ticks})=>{materialLab.loadScene(id);materialLab.step(ticks);return {hash:materialLab.hash(),audit:materialLab.audit(),energy:materialLab.world.energyAudit()};},{id:experiment.id,ticks:experiment.ticks});
  assert.equal(actual.hash,expected,experiment.id+' exact browser/headless identity');assert.equal(actual.audit.ok,true);assert.equal(actual.energy.ok,true);check('full-experiment-browser-parity',{id:experiment.id,ticks:experiment.ticks,hash:expected});
 }
 await page.click('#blank-workshop');await page.fill('#blank-width','32');await page.fill('#blank-height','24');await page.selectOption('#blank-energy','finite');await page.click('#blank-form button[type="submit"]');
 await page.click(`[data-material="${MAT.BATTERY}"]`);await page.fill('#brush-energy','128');
 const paintAt=async(x,y)=>{const canvas=page.locator('#world');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();await canvas.click({position:{x:(x+.5)/32*box.width,y:(y+.5)/24*box.height}});};await paintAt(2,2);
 assert.equal(await page.evaluate(()=>materialLab.world.energy[materialLab.world.index(2,2)]),128);
 for(const [id,value]of [['selection-x','2'],['selection-y','2'],['selection-w','1'],['selection-h','1']])await page.fill('#'+id,value);
 await page.locator('#selection-h').dispatchEvent('change');await page.click('#copy-selection');await page.click('#rotate-blueprint');
 await paintAt(6,5);assert.equal(await page.evaluate(()=>materialLab.world.energy[materialLab.world.index(6,5)]),128);
 await page.selectOption('#workshop-tool','charge');await page.fill('#brush-energy','64');await paintAt(6,5);assert.equal(await page.evaluate(()=>materialLab.world.energy[materialLab.world.index(6,5)]),64);
 const dl=page.waitForEvent('download');await page.click('#save-replay');const replayPath=resolve(out,'authored-input-replay.json');await(await dl).saveAs(replayPath);
 const replayDoc=JSON.parse(await readFile(replayPath,'utf8'));assert.equal(runReplay(replayDoc).hash,replayDoc.finalHash);check('real-paint-copy-rotate-stamp-charge-and-replay',{events:replayDoc.events.length});
 await page.click('#undo-edit');assert.equal(await page.evaluate(()=>materialLab.world.energy[materialLab.world.index(6,5)]),128);check('edit-undo');
 await page.click('#pin-machine');await page.selectOption('#workshop-tool','paint');await page.click(`[data-material="${MAT.WALL}"]`);await paintAt(10,10);await page.click('#step-many');
 assert.match(await page.locator('#machine-delta').textContent(),/changed sites/);check('independent-synchronized-baseline');await page.screenshot({path:resolve(out,'workshop.png'),fullPage:true});
 await page.click(`[data-material="${MAT.PROBE}"]`);await page.selectOption('#material-mode','1');assert.equal(await page.locator('#brush-program').inputValue(),'1');assert.match(await page.locator('#material-mode-help').textContent(),/water count/);check('guided-material-mode-authoring');
 await page.click('#open-material-discovery');await page.selectOption('#material-discovery-domain','lift');await page.selectOption('#material-discovery-count','8');await page.click('#run-material-discovery');
 await page.waitForFunction(()=>/candidate tick [1-9]/.test(document.querySelector('#material-discovery-status').textContent));await page.click('#stop-material-discovery');
 await page.waitForFunction(()=>materialLab.workshop.state.campaign?.status==='paused');assert.equal(await page.locator('#resume-material-discovery').isEnabled(),true);await page.click('#resume-material-discovery');
 await page.waitForFunction(()=>document.querySelector('#material-discovery-status').textContent.includes('complete'),null,{timeout:120000});
 const archiveDL=page.waitForEvent('download');await page.click('#save-material-discovery');await(await archiveDL).saveAs(resolve(out,'discovery-archive.json'));
 const archive=validateDiscoveryCheckpoint(JSON.parse(await readFile(resolve(out,'discovery-archive.json'),'utf8')));assert.equal(archive.status,'complete');assert.equal(archive.results.length,8);
 const headlessArchive=await runDiscovery(archive.config);assert.deepEqual(archive.results.map(r=>r.controls),headlessArchive.results.map(r=>r.controls));check('actual-functional-discovery-stop-resume-and-headless-agreement',{candidates:archive.results.length,archiveCells:Object.keys(archive.archive).length});
 await page.setInputFiles('#material-discovery-file',{name:'qualified-campaign.json.gz',mimeType:'application/gzip',buffer:gzipSync(JSON.stringify(archive))});await page.waitForFunction(()=>document.querySelector('#material-archive-controls').hidden===false);
 await page.selectOption('#material-archive-domain','lift');assert.equal(await page.locator('#material-archive-map').isVisible(),true);
 const [cell,index]=Object.entries(archive.archive).find(([key])=>key.startsWith('lift:'));const [,cx,cy]=cell.split(':').map((v,i)=>i?Number(v):v);const map=page.locator('#material-archive-map');await map.scrollIntoViewIfNeeded();const mapBox=await map.boundingBox();
 await map.click({position:{x:(38+(cx+.5)*270/archive.config.bins)*mapBox.width/320,y:(12+(archive.config.bins-1-cy+.5)*170/archive.config.bins)*mapBox.height/220}});
 assert.equal(await page.locator('#material-discovery-results .discovery-card').count(),1);assert.match(await page.locator('#material-discovery-results h3').textContent(),new RegExp(archive.results[index].id));await page.click('#material-archive-clear');check('gzip-archive-domain-map-and-niche-inspection');
 await page.screenshot({path:resolve(out,'discovery.png'),fullPage:true});await page.locator('#material-discovery-results .discovery-card button').first().click();
 await page.click('#step-many');check('searched-candidate-built-in-workshop');await page.screenshot({path:resolve(out,'discovered-machine.png'),fullPage:true});
 for(const condition of ['funded','misoriented']){
  await page.click('#open-repair-lab');await page.selectOption('#repair-control',condition);await page.click('#repair-form button[type="submit"]');
  const repairAdvance=async()=>{await page.click('#repair-advance');await page.waitForFunction(()=>!materialLab.workshop.state.repair.advancing);};
  await repairAdvance();assert.equal(await page.evaluate(()=>materialLab.measure().signalRecovered),true);
  await page.click('#repair-apply');assert.equal(await page.evaluate(()=>materialLab.measure().missingSites),8);
  await repairAdvance();assert.equal(await page.evaluate(()=>materialLab.measure().outputSignal),0);if(condition==='funded')await page.click('#checkpoint');
  await page.click('#repair-apply');await repairAdvance();const measured=await page.evaluate(()=>materialLab.measure());
  assert.equal(measured.missingSites,0);assert.equal(measured.signalRecovered,condition==='funded');assert.equal(measured.physicalOutput,condition==='funded');
  await page.screenshot({path:resolve(out,`repair-${condition}.png`),fullPage:true});
  const replayDL=page.waitForEvent('download');await page.click('#save-replay');const path=resolve(out,`repair-${condition}-actual-replay.json`);await(await replayDL).saveAs(path);const saved=JSON.parse(await readFile(path,'utf8'));assert.equal(runReplay(saved).hash,saved.finalHash);
  if(condition==='funded'){const expected=await page.evaluate(()=>materialLab.hash());await page.click('#rewind');assert.equal(await page.evaluate(()=>materialLab.workshop.state.repair.next),1);await page.click('#repair-apply');await repairAdvance();assert.equal(await page.evaluate(()=>materialLab.hash()),expected);}
  check('staged-local-repair-and-exact-authored-replay',{condition,measurements:measured});
 }
 await page.setViewportSize({width:900,height:900});await page.screenshot({path:resolve(out,'compact-layout.png'),fullPage:true});
 assert.equal(report.network.length,0);assert.equal(report.errors.length,0);check('offline-zero-network-and-no-page-errors');report.status='passed';
}catch(error){report.status='failed';report.failure={message:error.message,stack:error.stack};if(page)try{await page.screenshot({path:resolve(out,'failure.png'),fullPage:true});await writeFile(resolve(out,'failure-dom.html'),await page.content());}catch{}throw error;}
finally{await browser?.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,browser:name,checks:report.checks.length,output:out}));}
