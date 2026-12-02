/** Authored selections. Stamping is accounted editing, never growth. */
import { MAT, isMaterial } from '../core/materials.js';
import { validatePrograms, setPrograms } from '../materials/computation.js';
import { checkImportBytes } from './world-format.js';
export const BLUEPRINT_LIMITS=Object.freeze({cells:65536,side:256});
const FIELDS=['material','temperature','signal','state','resource','orientation','program','energy'];
const RANGES=[[0,255],[-32768,32767],[0,255],[0,65535],[0,65535],[0,3],[0,255],[0,65535]];
const clone=v=>JSON.parse(JSON.stringify(v));
function integer(n,min,max,label){if(!Number.isSafeInteger(n)||n<min||n>max)throw new Error(`${label} must be an integer in ${min}..${max}`);return n;}
export function validateBlueprint(input){
 if(typeof input==='string'){checkImportBytes(input,'Selection blueprint');input=JSON.parse(input);}
 if(!input||input.schema!=='material-machine/selection'||input.version!==1)throw new Error('Unsupported selection blueprint');
 const width=integer(input.width,1,256,'Selection width'),height=integer(input.height,1,256,'Selection height');
 if(width*height>BLUEPRINT_LIMITS.cells)throw new Error('Selection is too large');
 if(!['ideal','finite'].includes(input.energyMode))throw new Error('Unknown selection energy mode');
 if(typeof input.name!=='string'||input.name.length>160)throw new Error('Invalid selection name');
 const programs=validatePrograms(input.programs);
 if(!Array.isArray(input.cells)||input.cells.length!==width*height)throw new Error('Selection cell count does not match its rectangle');
 for(const cell of input.cells){
  if(!Array.isArray(cell)||cell.length!==FIELDS.length)throw new Error('Selection cells require eight integers');
  cell.forEach((n,j)=>integer(n,...RANGES[j],FIELDS[j]));
  if(!isMaterial(cell[0]))throw new Error('Unknown blueprint material');
  if(cell[0]===MAT.PROGRAM&&cell[6]>=programs.length)throw new Error('Blueprint references a missing programme');
  if(input.energyMode==='ideal'&&cell[7]!==0)throw new Error('Ideal blueprints cannot contain finite energy');
  if(cell[2]!==0||([MAT.LATCH,MAT.PROGRAM].includes(cell[0])&&cell[3]!==0))throw new Error('Authored blueprints must reset signal and computational memory');
 }
 return {schema:'material-machine/selection',version:1,name:input.name,width,height,energyMode:input.energyMode,programs:clone(programs),cells:input.cells.map(c=>[...c])};
}
export function captureBlueprint(world,{x,y,width,height},{name='Selected machine'}={}){
 integer(x,0,world.width-1,'Selection x');integer(y,0,world.height-1,'Selection y');integer(width,1,256,'Selection width');integer(height,1,256,'Selection height');
 if(x+width>world.width||y+height>world.height)throw new Error('Selection extends outside the world');
 const cells=[];
 for(let yy=y;yy<y+height;yy++)for(let xx=x;xx<x+width;xx++){
  const i=world.index(xx,yy),c=FIELDS.map(k=>world[k]?.[i]??0);c[2]=0;if(c[0]===MAT.LATCH||c[0]===MAT.PROGRAM)c[3]=0;cells.push(c);
 }
 return validateBlueprint({schema:'material-machine/selection',version:1,name:String(name).slice(0,160),width,height,energyMode:world.energyMode??'ideal',programs:world.programs,cells});
}
/** Quarter turns preserve local ports. Gravity remains world-down. */
export function rotateBlueprint(input,quarterTurns=1){
 integer(quarterTurns,-4,4,'Quarter turns');let doc=validateBlueprint(input),turns=((quarterTurns%4)+4)%4;
 while(turns--){const cells=Array(doc.cells.length);for(let y=0;y<doc.height;y++)for(let x=0;x<doc.width;x++){
  const c=[...doc.cells[y*doc.width+x]];c[5]=(c[5]+1)%4;if(c[0]===MAT.SCAFFOLD)c[6]=(c[6]+1)%4;if(c[0]===MAT.VESSEL&&c[6])c[6]=((c[6]<<1)&15)|((c[6]>>3)&1);const nx=doc.height-1-y,ny=x;cells[ny*doc.height+nx]=c;
 }doc={...doc,width:doc.height,height:doc.width,cells};}
 return doc;
}
export function planBlueprintStamp(world,input,x,y,{policy='empty',includeEmpty=false}={}){
 const doc=validateBlueprint(input);integer(x,0,world.width-1,'Stamp x');integer(y,0,world.height-1,'Stamp y');
 if(x+doc.width>world.width||y+doc.height>world.height)throw new Error('Blueprint extends outside the world');
 if(!['empty','replace'].includes(policy)||typeof includeEmpty!=='boolean')throw new Error('Unknown blueprint placement policy');
 if(doc.energyMode==='finite'&&(world.energyMode??'ideal')!=='finite')throw new Error('A finite-energy blueprint needs a finite-energy world');
 const programs=clone(world.programs),programMap=new Map(),used=[...new Set(doc.cells.filter(c=>c[0]===MAT.PROGRAM).map(c=>c[6]))];
 for(const index of used){const signature=JSON.stringify(doc.programs[index]);let target=programs.findIndex(p=>JSON.stringify(p)===signature);if(target<0){target=programs.length;programs.push(doc.programs[index]);}programMap.set(index,target);}
 const validatedPrograms=validatePrograms(programs),placements=[];
 for(let yy=0;yy<doc.height;yy++)for(let xx=0;xx<doc.width;xx++){
  const c=doc.cells[yy*doc.width+xx],i=world.index(x+xx,y+yy);
  if(!includeEmpty&&c[0]===MAT.EMPTY&&c[1]===20&&c[4]===0&&c[7]===0)continue;
  if(policy==='empty'&&(world.material[i]!==MAT.EMPTY||world.resource[i]!==0||(world.energy?.[i]??0)!==0))throw new Error(`Blueprint collision at ${x+xx}, ${y+yy}; choose Replace to author over existing matter`);
  const props=Object.fromEntries(FIELDS.slice(1,7).map((key,f)=>[key,c[f+1]]));
  if(c[0]===MAT.PROGRAM)props.program=programMap.get(c[6]);if(world.energyMode==='finite')props.energy=c[7];
  placements.push({x:x+xx,y:y+yy,material:c[0],props});
 }
 return {blueprint:doc,programs:validatedPrograms,placements};
}
/** Bounds, IDs, program remaps and collisions are checked before mutation. */
export function stampBlueprint(world,input,x,y,options={}){
 const plan=planBlueprintStamp(world,input,x,y,options);setPrograms(world,plan.programs);
 for(const p of plan.placements)world.setCell(p.x,p.y,p.material,p.props);world.wakeAll();
 return {cells:plan.placements.length,width:plan.blueprint.width,height:plan.blueprint.height};
}
