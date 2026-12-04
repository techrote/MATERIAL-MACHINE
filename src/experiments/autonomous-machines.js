import { MAT } from '../core/materials.js';
import { SENSOR_MODE, PROBE_MODE } from '../materials/computation.js';

const at = (w,x,y) => w.material[w.index(x,y)];
const sig = (w,x,y) => w.signal[w.index(x,y)];
const place = (w,x,y,m,orientation=0,props={}) => w.setCell(x,y,m,{orientation,...props});
const token = (w,x,y) => place(w,x,y,MAT.NUTRIENT,0,{resource:0});
const source = (w,x,y,d,state=1) => place(w,x,y,MAT.SOURCE,d,{state});
const pump = (w,x,y,energy) => place(w,x,y,MAT.PUMP,1,{energy});
const common = w => {
  const e=w.energyAudit();
  return {balance:w.audit().ok,energyBalance:e.ok,stored:e.stored,converted:e.converted,
    work:e.transportWork,dissipation:e.dissipated,debit:e.transportWork+e.dissipated,
    actuations:e.committedActuations,resource:w.measure().resource,tokens:w.count(MAT.NUTRIENT)};
};
const accounting = m => m.balance&&m.energyBalance&&m.work===3*m.dissipation;
const paid = (m,actuations,debit) => m.actuations===actuations&&m.debit===debit;
function machine({id,name,description,setup,measure,success,control,zero,annotations=[],ticks=64}) {
  return Object.freeze({
    id,name,description,category:'Autonomous machinery',classification:'PROMOTE',
    width:24,height:24,seed:8101,ticks,energyMode:'finite',
    setup:w=>setup(w,{}),setupVariant:(w,options={})=>setup(w,options),
    measure:w=>({...common(w),...measure(w)}),
    success:m=>Boolean(accounting(m)&&success(m)),
    control:m=>Boolean(accounting(m)&&control(m)),
    zero:m=>Boolean(accounting(m)&&paid(m,0,0)&&zero(m)),
    annotations,actions:[],
  });
}

const conveyor=machine({
  id:'assembly-conveyor',name:'Assembly conveyor · six local stages',
  description:'Six locally commanded, powered transport surfaces deliver one conserved physical token. A missing intermediate belt stops delivery. Each successful stage debits four energy tokens.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,5,7);
    for(let x=5;x<=10;x++){
      const missing=disabled&&x===8;
      place(w,x,8,missing?MAT.WALL:MAT.CONVEYOR,1,{energy:missing||emptyBudget?0:32});
      source(w,x,9,0);
    }
  },
  measure:w=>({delivered:at(w,11,7)===MAT.NUTRIENT,buffered:at(w,8,7)===MAT.NUTRIENT}),
  success:m=>m.delivered&&m.tokens===1&&paid(m,6,24),
  control:m=>!m.delivered&&m.buffered&&m.tokens===1&&paid(m,3,12),
  zero:m=>!m.delivered&&m.tokens===1,
  annotations:[{x:2,y:3,text:'Six paid transport stages'},{x:11,y:7,text:'Delivery'}],
});

const pusher=machine({
  id:'bounded-pusher',name:'Bounded pusher · obstruction and work',
  description:'A finite-powered piston displaces one brittle structural cell. A physical obstruction prevents displacement and must not debit actuator work.',
  setup(w,{disabled=false,emptyBudget=false}){
    place(w,8,8,MAT.PISTON,1,{energy:emptyBudget?0:4});
    place(w,9,8,MAT.BRITTLE);source(w,8,7,2);
    if(disabled)place(w,10,8,MAT.WALL);
  },
  measure:w=>({delivered:at(w,10,8)===MAT.BRITTLE,retained:at(w,9,8)===MAT.BRITTLE,loads:w.count(MAT.BRITTLE)}),
  success:m=>m.delivered&&m.loads===1&&paid(m,1,4),
  control:m=>m.retained&&m.loads===1&&paid(m,0,0)&&m.stored===4,
  zero:m=>m.retained&&m.loads===1,
});

const oscillator=machine({
  id:'reciprocating-shuttle',name:'Reciprocating shuttle · finite stroke budget',
  description:'Two phase-aligned clocks, one inverted, alternate local shuttle commands. Opposed commands hold. A physical token reciprocates until its eight-stroke energy budget is exhausted. This is engineered timing, not emergent rhythm.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,7,8);place(w,8,8,MAT.SHUTTLE,1,{energy:emptyBudget?0:64});
    place(w,8,7,MAT.CLOCK,2,{state:4});place(w,8,10,MAT.CLOCK,0,{state:4});
    if(!disabled)place(w,8,9,MAT.NOT,0);
  },
  measure:w=>({atLeft:at(w,7,8)===MAT.NUTRIENT,atRight:at(w,9,8)===MAT.NUTRIENT}),
  success:m=>m.atLeft&&m.tokens===1&&paid(m,8,64)&&m.stored===0,
  control:m=>m.atRight&&m.tokens===1&&paid(m,1,8),
  zero:m=>m.atLeft&&m.tokens===1,ticks:96,
});

const cascade=machine({
  id:'serial-pump-cascade',name:'Serial pumps · two-stage transfer',
  description:'Two separately commanded and funded pumps transfer a conserved nutrient token through an intermediate buffer. Disabling the second command leaves the token buffered.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,5,8);pump(w,6,8,emptyBudget?0:8);pump(w,8,8,emptyBudget?0:8);
    source(w,6,7,2);source(w,8,7,2,disabled?0:1);
  },
  measure:w=>({delivered:at(w,9,8)===MAT.NUTRIENT,buffered:at(w,7,8)===MAT.NUTRIENT,initial:at(w,5,8)===MAT.NUTRIENT}),
  success:m=>m.delivered&&m.tokens===1&&paid(m,2,16),
  control:m=>m.buffered&&m.tokens===1&&paid(m,1,8),
  zero:m=>m.initial&&m.tokens===1,
});

const converter=machine({
  id:'fuel-coupled-pump',name:'Fuel-coupled pump · conversion and transfer',
  description:'A pump begins with no energy. An adjacent converter consumes two resource units, distributes energy locally and powers one token transfer. No fuel means no actuation.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,7,8);pump(w,8,8,0);source(w,8,7,2,disabled?0:1);
    place(w,8,9,MAT.GENERATOR,0,{resource:emptyBudget?0:2});
  },
  measure:w=>({delivered:at(w,9,8)===MAT.NUTRIENT,initial:at(w,7,8)===MAT.NUTRIENT}),
  success:m=>m.delivered&&m.tokens===1&&m.converted===32&&m.resource===0&&paid(m,1,8),
  control:m=>m.initial&&m.tokens===1&&m.converted===32&&m.resource===0&&paid(m,0,0),
  zero:m=>m.initial&&m.tokens===1&&m.converted===0&&m.resource===0,
});

const interlock=machine({
  id:'dual-key-interlock',name:'Dual-key interlock · distributed permission',
  description:'Two spatially separate commands must reach an AND cell before a powered pump moves its load. A missing key prevents work; stored energy alone is insufficient.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,9,8);pump(w,10,8,emptyBudget?0:8);place(w,10,7,MAT.AND,2);
    source(w,10,6,2);source(w,11,7,3,disabled?0:1);
  },
  measure:w=>({delivered:at(w,11,8)===MAT.NUTRIENT,initial:at(w,9,8)===MAT.NUTRIENT,gate:sig(w,10,7)}),
  success:m=>m.delivered&&m.tokens===1&&m.gate===255&&paid(m,1,8),
  control:m=>m.initial&&m.tokens===1&&m.gate===0&&paid(m,0,0)&&m.stored===8,
  zero:m=>m.initial&&m.tokens===1,
});

const feedback=machine({
  id:'contact-feedback-feeder',name:'Contact feedback feeder · self-clearing command',
  description:'A contact sensor detects a load. A routed local signal commands the pump. Moving the load clears the sensor and then the command. A severed wire prevents delivery.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,7,8);pump(w,8,8,emptyBudget?0:16);
    place(w,7,7,MAT.SENSOR,0,{program:SENSOR_MODE.CONTACT});
    place(w,7,6,MAT.WIRE,1);if(!disabled)place(w,8,6,MAT.WIRE,2);
    place(w,8,7,MAT.WIRE,2);
  },
  measure:w=>({delivered:at(w,9,8)===MAT.NUTRIENT,initial:at(w,7,8)===MAT.NUTRIENT,sensor:sig(w,7,7),command:sig(w,8,8)}),
  success:m=>m.delivered&&m.tokens===1&&m.sensor===0&&m.command===0&&paid(m,1,8),
  control:m=>m.initial&&m.tokens===1&&m.sensor===255&&m.command===0&&paid(m,0,0),
  zero:m=>m.initial&&m.tokens===1,
});

const reserveGate=machine({
  id:'reserve-permission-gate',name:'Reserve permission gate · energy-aware logic',
  description:'A local probe measures an independent reserve battery. Its threshold permits a separately funded actuator. This is energy-dependent information, not a shared electrical supply.',
  setup(w,{disabled=false,emptyBudget=false}){
    token(w,7,8);pump(w,8,8,emptyBudget?0:8);
    place(w,8,7,MAT.PROBE,2,{program:PROBE_MODE.ENERGY,state:16});
    place(w,8,6,MAT.BATTERY,0,{energy:disabled?15:16});
  },
  measure:w=>({delivered:at(w,9,8)===MAT.NUTRIENT,initial:at(w,7,8)===MAT.NUTRIENT,permission:sig(w,8,7)}),
  success:m=>m.delivered&&m.tokens===1&&m.permission===255&&paid(m,1,8),
  control:m=>m.initial&&m.tokens===1&&m.permission===0&&paid(m,0,0)&&m.stored===23,
  zero:m=>m.initial&&m.tokens===1,
});

export const AUTONOMOUS_MACHINES=Object.freeze([
  conveyor,pusher,oscillator,cascade,converter,interlock,feedback,reserveGate,
]);
