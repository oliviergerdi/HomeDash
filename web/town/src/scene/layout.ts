import {CatmullRomCurve3,Vector3} from 'three';
import type {Category,Island,LayoutInputs,LayoutV1,Lot,Road,TownState} from '../types';
const TAU=Math.PI*2;
export const categoryNames:Record<Category,string>={media:'Media',work:'Workloads',data:'Data & network',tools:'Tools',unassigned:'Unassigned',topology:'Network',storage:'Storage'};
export function randomStream(seed:string){ // FNV-1a seed, Mulberry32 stream; fixed by island-v1.
 let h=2166136261;for(const c of seed){h^=c.codePointAt(0)!;h=Math.imul(h,16777619);}
 return ()=>{h=(h+0x6D2B79F5)|0;let t=Math.imul(h^(h>>>15),1|h);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};
}
export function radiusAt(island:Island,a:number){return 1+.065*Math.sin(a*3+island.phase)+.035*Math.cos(a*5-island.phase);}
export function landFraction(island:Island,x:number,z:number){const dx=(x-island.x)/island.radiusX,dz=(z-island.z)/island.radiusZ,a=Math.atan2(dz,dx);return Math.hypot(dx,dz)/radiusAt(island,a);}
export function islandHeight(island:Island,x:number,z:number){
 const f=landFraction(island,x,z),t=Math.max(0,Math.min(1,(f-.76)/.26)),fade=1-t*t*(3-2*t);
 const dx=x-island.x-island.radiusX*.15,dz=z-island.z+island.radiusZ*.45;
 return -.18+fade*(.8+island.hillHeight*Math.exp(-(dx*dx+dz*dz)/(island.radiusX*island.radiusZ*.13)));
}
export function terrainHeight(layout:LayoutV1,x:number,z:number){return Math.max(-.18,...layout.terrain.islands.map(i=>islandHeight(i,x,z)));}
function coastal(island:Island,a:number,f=.69):[number,number]{const r=radiusAt(island,a)*f;return [island.x+Math.cos(a)*island.radiusX*r,island.z+Math.sin(a)*island.radiusZ*r];}
function smooth(points:[number,number][],closed=false,count=48):[number,number][]{return new CatmullRomCurve3(points.map(([x,z])=>new Vector3(x,0,z)),closed,'centripetal').getPoints(count).map(p=>[p.x,p.z]);}
function ring(island:Island,id:string,f=.69):Road{return {id,closed:true,islandId:island.id,points:Array.from({length:81},(_,i)=>coastal(island,i/80*TAU,f))};}
function roadDistance(layout:LayoutV1,x:number,z:number){let d=Infinity;for(const r of layout.roads)for(const [px,pz] of r.points)d=Math.min(d,Math.hypot(x-px,z-pz));return d;}
function separated(layout:LayoutV1,lot:Lot){return layout.lots.every(p=>Math.hypot(p.x-lot.x,p.z-lot.z)>=(p.width+lot.width)*.72+.15);}
function addIsland(layout:LayoutV1,island:Island,parent:Island){
 layout.terrain.islands.push(island);layout.roads.push(ring(island,island.id+':coast'));
 const a=Math.atan2(island.z-parent.z,island.x-parent.x),start=coastal(parent,a),end=coastal(island,a+Math.PI);
 layout.roads.push({id:island.id+':bridge',closed:false,points:smooth([start,[(start[0]+end[0])/2+2,(start[1]+end[1])/2-2],end],false,48)});
}
function addLot(layout:LayoutV1,lot:Lot){if(separated(layout,lot)){layout.lots.push(lot);return true;}return false;}
function reserveMain(layout:LayoutV1,category:Category,angle:number){
 const island=layout.terrain.islands[0],rand=randomStream(layout.seed+':lots:'+category);
 let count=0;
 for(let n=0;n<1800&&count<28;n++){
  const a=angle+(rand()-.5)*1.32,f=.29+rand()*.57,[x,z]=coastal(island,a,f);
  const width=2.45+rand()*.45,lot:Lot={id:'main:'+category+':'+count,category,x,z,width,rotation:-a-Math.PI/2,islandId:island.id};
  const d=roadDistance(layout,x,z);
  if(d<width*.65+1.25||d>7||landFraction(island,x,z)>.87)continue;
  if(addLot(layout,lot))count++;
 }
}
function overflow(layout:LayoutV1,category:Category){
 const index=layout.terrain.islands.filter(i=>i.kind==='overflow').length,rand=randomStream(layout.seed+':overflow:'+index);
 const parent=layout.terrain.islands[0],a=(index*2.39996+2.2)%TAU;
 let distance=Math.max(parent.radiusX,parent.radiusZ)+20;
 let x=0,z=0;
 for(let n=0;n<40;n++){
  x=Math.cos(a)*distance;z=Math.sin(a)*distance;
  if(layout.terrain.islands.every(i=>Math.hypot(x-i.x,z-i.z)>Math.max(i.radiusX,i.radiusZ)+14))break;
  distance+=8;
 }
 if(Math.abs(x)>450||Math.abs(z)>450)throw new Error('This layout has reached its world bounds. Choose a new seed to regenerate.');
 const island:Island={id:'overflow-'+index,x,z,radiusX:12+rand()*2,radiusZ:12+rand()*2,phase:rand()*TAU,hillHeight:1+rand()*2,kind:'overflow'};
 addIsland(layout,island,parent);
 let count=0;
 for(let n=0;n<600&&count<18;n++){
  const angle=rand()*TAU,[px,pz]=coastal(island,angle,.3+rand()*.6),width=category==='topology'?2:2.6;
  const lot:Lot={id:island.id+':lot:'+count,category,x:px,z:pz,width,rotation:-angle,islandId:island.id,purpose:category==='topology'?'peer':undefined};
  if(roadDistance(layout,px,pz)<width*.6+1.15)continue;
  if(addLot(layout,lot))count++;
 }
 if(!count)throw new Error('No valid building plots could be generated. Try another seed.');
 layout.districts.push({id:island.id,category,name:categoryNames[category],x:island.x,z:island.z});
}
function allocate(layout:LayoutV1,entity:LayoutInputs['entities'][number]){
 const fixed:Record<string,string>={internet:'node:internet',gateway:'node:gateway',unraid:'node:unraid',tailnet:'node:tailnet'};
 const fixedLot=fixed[entity.id];
 if(fixedLot){layout.placements[entity.id]=fixedLot;return;}
 const category=entity.category==='unassigned'?'tools':entity.category;
 const used=new Set([...Object.values(layout.placements),...Object.values(layout.reservations??{})]);
 const reserved=layout.reservations?.[entity.id];
 if(reserved&&layout.lots.find(l=>l.id===reserved)?.category===category){layout.placements[entity.id]=reserved;delete layout.reservations![entity.id];return;}
 let lot=layout.lots.find(l=>l.category===category&&(!l.purpose||l.purpose==='peer')&&!used.has(l.id));
 if(!lot){overflow(layout,category);lot=layout.lots.find(l=>l.category===category&&!used.has(l.id));}
 if(!lot)throw new Error('No available plot');layout.placements[entity.id]=lot.id;
}
export function generateLayout(seed:string,inputs:LayoutInputs):LayoutV1{
 if(!seed.trim()||[...seed].length>64)throw new Error('Use a seed of 1–64 characters.');
 const random=randomStream(seed+':terrain'),radius=27+Math.ceil(Math.sqrt(inputs.entities.length))*1.1;
 const main:Island={id:'main',x:0,z:0,radiusX:radius*(1.02+random()*.10),radiusZ:radius*(.85+random()*.12),phase:random()*TAU,hillHeight:5+random()*4,kind:'main'};
 const l:LayoutV1={schema_version:1,generator_version:'island-v1',seed,terrain:{islands:[main]},roads:[],districts:[],lots:[],placements:{},reservations:{}};
 l.roads.push(ring(main,'coast'));
 const circle:Island={...main,radiusX:4.2,radiusZ:4.2,phase:0};l.roads.push(ring(circle,'roundabout',1));
 const dr=randomStream(seed+':districts'),rotation=(dr()-.5)*.5;
 const cats:Category[]=['media','data','tools','work'];
 for(let i=0;i<4;i++){
  const a=-Math.PI*.75+i*Math.PI/2+rotation,end=coastal(main,a),start=coastal(circle,a,1);
  l.roads.push({id:'lane:'+cats[i],islandId:'main',closed:false,points:smooth([start,[end[0]*.48+Math.sin(a)*2,end[1]*.48-Math.cos(a)*2],end])});
  const [x,z]=coastal(main,a,.9);l.districts.push({id:cats[i],category:cats[i],name:categoryNames[cats[i]],x,z});
 }
 l.lots.push({id:'node:gateway',category:'topology',purpose:'gateway',x:0,z:0,width:2.3,rotation:0,islandId:'main'},
  {id:'node:unraid',category:'topology',purpose:'host',x:main.radiusX*.15,z:-main.radiusZ*.45,width:2.4,rotation:.3,islandId:'main'});
 const internet:Island={id:'internet-island',x:-main.radiusX-12,z:-5,radiusX:7,radiusZ:6,phase:random()*TAU,hillHeight:0,kind:'remote'};
 addIsland(l,internet,main);l.lots.push({id:'node:internet',category:'topology',purpose:'internet',x:internet.x,z:internet.z,width:2.5,rotation:0,islandId:internet.id});
 const remote:Island={id:'tailnet-island',x:main.radiusX+15,z:-5,radiusX:12,radiusZ:11,phase:random()*TAU,hillHeight:1.5,kind:'remote'};
 addIsland(l,remote,main);l.lots.push({id:'node:tailnet',category:'topology',purpose:'tailnet',x:remote.x,z:remote.z,width:2.3,rotation:0,islandId:remote.id});
 for(let i=0;i<10;i++){const a=i/10*TAU,[x,z]=coastal(remote,a,.43);addLot(l,{id:'peer:'+i,category:'topology',x,z,width:1.9,rotation:-a,islandId:remote.id});}
 cats.forEach((cat,i)=>reserveMain(l,cat,-Math.PI*.75+i*Math.PI/2+rotation));
 const sr=randomStream(seed+':storage');
 for(let i=0;i<12;i++){
  const a=Math.PI*.3+i*.10,[x,z]=coastal(main,a,.94);
  addLot(l,{id:'storage:'+i,category:'storage',x,z,width:2.2,rotation:-a+sr()*.1,islandId:'main'});
 }
 for(const e of [...inputs.entities].sort((a,b)=>a.id.localeCompare(b.id)))allocate(l,e);
 return l;
}
export function reconcileLayout(saved:LayoutV1,inputs:LayoutInputs):LayoutV1{
 const result=structuredClone(saved),byId=new Map(result.lots.map(l=>[l.id,l]));result.reservations??={};
 const entities=new Map(inputs.entities.map(e=>[e.id,e]));
 for(const [id,lid] of Object.entries(result.placements)){
  const e=entities.get(id),category=e?.category==='unassigned'?'tools':e?.category;
  if(!e||byId.get(lid)?.category!==category){result.reservations[id]=lid;delete result.placements[id];}
 }
 for(const e of [...inputs.entities].sort((a,b)=>a.id.localeCompare(b.id)))if(!result.placements[e.id])allocate(result,e);
 return result;
}
export function layoutInputs(state:TownState):LayoutInputs{return {entities:[...state.containers.map(c=>({id:c.id,category:c.category,kind:'container',name:c.name})),...state.nodes.map(n=>({id:n.id,category:'topology' as const,kind:n.kind,name:n.name})),...state.volumes.map(v=>({id:v.id,category:'storage' as const,kind:'volume',name:v.name}))],links:state.links};}
export function validateLayout(layout:LayoutV1):string[]{
 const problems:string[]=[],used=new Set<string>(),lots=new Map(layout.lots.map(l=>[l.id,l])),occupied:Lot[]=[];
 for(const id of Object.values(layout.placements)){const lot=lots.get(id);if(!lot||used.has(id))problems.push('Invalid or duplicate lot');else occupied.push(lot);used.add(id);}
 for(let i=0;i<occupied.length;i++)for(const b of occupied.slice(i+1)){const a=occupied[i];if(Math.hypot(a.x-b.x,a.z-b.z)<(a.width+b.width)*.70)problems.push('Overlapping footprints');}
 const reached=new Set([0]);let changed=true;
 while(changed){changed=false;layout.roads.forEach((road,i)=>{if(reached.has(i))return;for(const j of reached){if(road.points.some(a=>layout.roads[j].points.some(b=>Math.hypot(a[0]-b[0],a[1]-b[1])<=3.6))){reached.add(i);changed=true;break;}}});}
 if(reached.size!==layout.roads.length)problems.push('Disconnected roads');
 if(occupied.some(l=>![l.x,l.z,l.rotation,l.width].every(Number.isFinite)))problems.push('Nonfinite geometry');
 return problems;
}
