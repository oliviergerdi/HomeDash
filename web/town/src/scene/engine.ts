import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {LayoutV1,Lot,TownState} from '../types';
import {randomStream,terrainHeight,landFraction} from './layout';
import {createTerrain,drawRoad,roadCurve,roadHeight} from './terrain';
import {containerVisual,capacityVisual} from './signals';
import {TownTraffic} from './traffic';
import {BuildingFire} from './incidents';
export interface TownScene{setLayout(layout:LayoutV1):void;setState(state:TownState):void;focusEntity(id:string):void;resetView():void;setMotion(enabled:boolean):void;setLight(mode:'day'|'dusk'|'night'):void;setNames(enabled:boolean):void;zoom(factor:number):void;dispose():void}
interface Entity{root:THREE.Group;lot:Lot;height:number;label:HTMLButtonElement;materials:THREE.MeshStandardMaterial[];crates?:THREE.Object3D[]}
export function createTownScene(canvas:HTMLCanvasElement,callbacks:{onSelect(id:string):void;onError?(message:string):void}):TownScene{
 const host=canvas.parentElement!,overlay=document.createElement('div');overlay.className='map-labels';host.append(overlay);
 const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-50,50,35,-35,.1,1200),controls=new OrbitControls(camera,canvas);
 const offset=new THREE.Vector3(120,116,150);camera.position.copy(offset);controls.target.set(0,1,0);controls.enableRotate=false;controls.enableDamping=true;controls.screenSpacePanning=true;controls.minZoom=.5;controls.maxZoom=6;
 controls.mouseButtons={LEFT:THREE.MOUSE.PAN,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.PAN};controls.touches={ONE:THREE.TOUCH.PAN,TWO:THREE.TOUCH.DOLLY_PAN};controls.update();
 const hemi=new THREE.HemisphereLight('#d4e9ed','#617b50',1.85),sun=new THREE.DirectionalLight('#ffc38e',2.6);sun.position.set(-50,85,40);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-170,right:170,top:170,bottom:-170,near:1,far:350});sun.shadow.normalBias=.045;scene.add(hemi,sun);
 let layout:LayoutV1|null=null,state:TownState|null=null,ready=false,disposed=false,group=new THREE.Group(),traffic:TownTraffic|null=null,water:THREE.Mesh|null=null,showNames=false,moving=!matchMedia('(prefers-reduced-motion: reduce)').matches,light:'day'|'dusk'|'night'='dusk';
 let frame=0,last=performance.now(),time=0,extent=35,flight:{start:number;from:THREE.Vector3;to:THREE.Vector3;zoomFrom:number;zoomTo:number}|null=null;
 const assets=new Map<string,THREE.Group>(),entities=new Map<string,Entity>(),fires=new Map<string,BuildingFire>(),lamps:THREE.PointLight[]=[],districtLabels:{el:HTMLButtonElement;position:THREE.Vector3}[]=[];
 scene.add(group);
 const loader=new GLTFLoader();
 const sourceMeshes=(object:THREE.Object3D)=>{object.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.userData.asset=true;for(const m of Array.isArray(o.material)?o.material:[o.material])m.userData.asset=true;}});};
 const fitted=(name:string,width:number)=>{const model=assets.get(name)!.clone(true),box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),factor=width/Math.max(size.x,size.z);model.scale.multiplyScalar(factor);model.position.set(-center.x*factor,-box.min.y*factor,-center.z*factor);model.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true;}});return model;};
 function place(name:string,x:number,z:number,width:number,rotation=0,y?:number){const root=new THREE.Group();root.add(fitted(name,width));root.position.set(x,y??terrainHeight(layout!,x,z)+.12,z);root.rotation.y=rotation;group.add(root);return root;}
 function release(object:THREE.Object3D,all=false){
  const seen=new Set<unknown>();object.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();if(o instanceof THREE.Mesh||o instanceof THREE.Line){if((all||!o.geometry.userData.asset)&&!seen.has(o.geometry)){o.geometry.dispose();seen.add(o.geometry);}for(const m of Array.isArray(o.material)?o.material:[o.material]){if((all||!m.userData.asset||m.userData.owned)&&!seen.has(m)){m.dispose();seen.add(m);}if(all){for(const value of Object.values(m))if(value instanceof THREE.Texture&&!seen.has(value)){value.dispose();seen.add(value);}}}}});
 }
 function marker(id:string,text:string){const el=document.createElement('button');el.className='building-label';el.textContent=text;el.addEventListener('click',()=>callbacks.onSelect(id));overlay.append(el);return el;}
 function box(w:number,h:number,d:number,x:number,y:number,z:number,color:string){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:1}));mesh.position.set(x,y,z);mesh.receiveShadow=true;group.add(mesh);return mesh;}
 function lightMode(){
  const p={day:{sun:3.4,hemi:2.5,color:'#fff0d8',water:'#82b5bc',lamps:0},dusk:{sun:2.6,hemi:1.85,color:'#ffc38e',water:'#6c9fa9',lamps:5},night:{sun:.5,hemi:.8,color:'#9ebbea',water:'#284953',lamps:14}}[light];sun.intensity=p.sun;sun.color.set(p.color);hemi.intensity=p.hemi;renderer.toneMappingExposure=1.1;if(water)(water.material as THREE.MeshStandardMaterial).color.set(p.water);lamps.forEach(l=>l.intensity=p.lamps);
 }
 function fitView(){
  flight=null;if(!layout)return;const islands=layout.terrain.islands,minX=Math.min(...islands.map(i=>i.x-i.radiusX*1.15)),maxX=Math.max(...islands.map(i=>i.x+i.radiusX*1.15)),minZ=Math.min(...islands.map(i=>i.z-i.radiusZ*1.15)),maxZ=Math.max(...islands.map(i=>i.z+i.radiusZ*1.15));
  const target=new THREE.Vector3((minX+maxX)/2,1.5,(minZ+maxZ)/2);controls.target.copy(target);camera.position.copy(target).add(offset);camera.zoom=1;camera.lookAt(target);camera.updateMatrixWorld();
  const points:THREE.Vector3[]=[];for(const island of islands)for(let i=0;i<24;i++){const a=i/24*Math.PI*2;for(const y of [0,island.hillHeight+7])points.push(new THREE.Vector3(island.x+Math.cos(a)*island.radiusX*1.1,y,island.z+Math.sin(a)*island.radiusZ*1.1).applyMatrix4(camera.matrixWorldInverse));}
  const midX=(Math.max(...points.map(p=>p.x))+Math.min(...points.map(p=>p.x)))/2,midY=(Math.max(...points.map(p=>p.y))+Math.min(...points.map(p=>p.y)))/2;
  const shift=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(midX).add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(midY));controls.target.add(shift);camera.position.add(shift);
  const w=Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),h=Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y)),aspect=host.clientWidth/Math.max(host.clientHeight,1);extent=Math.max(h*.57,w/aspect*.57);resize();controls.update();
 }
 function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.left=-extent*w/h;camera.right=extent*w/h;camera.top=extent;camera.bottom=-extent;camera.updateProjectionMatrix();}
 const observer=new ResizeObserver(resize);observer.observe(host);resize();
 function rebuild(keepView=false){
  if(!ready||!layout||disposed)return;release(group);scene.remove(group);group=new THREE.Group();scene.add(group);overlay.replaceChildren();entities.clear();fires.clear();lamps.splice(0);districtLabels.splice(0);water=createTerrain(group,layout);
  const routes:Record<string,THREE.CatmullRomCurve3>={};for(const road of layout.roads){const path=roadCurve(road);routes[road.id]=path;drawRoad(group,layout,road,path);}
  const lots=new Map(layout.lots.map(l=>[l.id,l])),containers=new Map(state?.containers.map(c=>[c.id,c])??[]),nodes=new Map(state?.nodes.map(n=>[n.id,n])??[]),volumes=new Map(state?.volumes.map(v=>[v.id,v])??[]);
  for(const [id,lid] of Object.entries(layout.placements)){
   const lot=lots.get(lid);if(!lot)continue;const container=containers.get(id),node=nodes.get(id),volume=volumes.get(id);if(!container&&!node&&!volume)continue;
   const base=terrainHeight(layout,lot.x,lot.z)+.16;let root:THREE.Group,crates:THREE.Object3D[]|undefined;
   if(container){
    const a=lot.width*.43,heights=[[-a,-a],[a,-a],[-a,a],[a,a]].map(([x,z])=>terrainHeight(layout!,lot.x+x,lot.z+z)),top=Math.max(...heights)+.1,low=Math.min(...heights);const pad=box(lot.width,.12+top-low,lot.width,lot.x,(top+low)/2,lot.z,'#b5aa8c');pad.rotation.y=lot.rotation;
    const random=randomStream(layout.seed+':model:'+id);root=place('building_'+'ABCDEFGH'[Math.floor(random()*8)],lot.x,lot.z,lot.width*.9,lot.rotation,top+.06);
   }else if(volume){
    root=new THREE.Group();root.position.set(lot.x,Math.max(.2,base),lot.z);root.rotation.y=lot.rotation;group.add(root);crates=[];
    for(let i=0;i<20;i++){const crate=new THREE.Group();crate.add(fitted(i%2?'box_A':'box_B',.44));crate.position.set((i%5-2)*.49,Math.floor(i/10)*.5,Math.floor(i/5)%2*.58);root.add(crate);crates.push(crate);}
    const pad=box(lot.width,.15,lot.width*.75,lot.x,root.position.y-.06,lot.z,'#b39b73');pad.rotation.y=lot.rotation;
   }else if(node?.kind==='host'){root=place('watertower',lot.x,lot.z,lot.width,lot.rotation,base);}
   else if(node?.kind==='peer'){root=place('building_H',lot.x,lot.z,lot.width*.8,lot.rotation,base);}
   else{
    root=new THREE.Group();root.position.set(lot.x,base,lot.z);group.add(root);
    const ball=new THREE.Mesh(node?.kind==='internet'?new THREE.SphereGeometry(1.1,20,12):new THREE.CylinderGeometry(.9,1,.6,8),new THREE.MeshStandardMaterial({color:node?.kind==='internet'?'#79b3cb':'#b5cbae',roughness:.6,metalness:.2}));ball.position.y=node?.kind==='internet'?1.35:.4;root.add(ball);
    if(node?.kind==='internet'){const globe=new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(1.12,12,6)),new THREE.LineBasicMaterial({color:'#d4e7d9',transparent:true,opacity:.45}));globe.position.y=1.35;root.add(globe);}
    place('bush',lot.x+1.3,lot.z+1,.6);
   }
   const materials:THREE.MeshStandardMaterial[]=[];root.traverse(o=>{o.userData.entityId=id;if(o instanceof THREE.Mesh){const values=(Array.isArray(o.material)?o.material:[o.material]).map(m=>{const copy=m.clone();copy.userData.owned=true;if(copy instanceof THREE.MeshStandardMaterial){copy.userData.original=copy.color.clone();materials.push(copy);}return copy;});o.material=Array.isArray(o.material)?values:values[0];}});
   const height=new THREE.Box3().setFromObject(root).max.y,el=marker(id,container?.name??node?.name??volume?.name??id);entities.set(id,{root,lot,height,label:el,materials,crates});
  }
  for(const district of layout.districts){const el=document.createElement('button');el.className='district-label';el.textContent=district.name;el.addEventListener('click',()=>focus(district.x,district.z,2));overlay.append(el);districtLabels.push({el,position:new THREE.Vector3(district.x,terrainHeight(layout,district.x,district.z)+1,district.z)});}
  const rng=randomStream(layout.seed+':vegetation');for(const island of layout.terrain.islands){const count=island.kind==='main'?130:18;let placed=0;for(let attempt=0;attempt<800&&placed<count;attempt++){const a=rng()*Math.PI*2,r=Math.sqrt(rng())*.9,x=island.x+Math.cos(a)*island.radiusX*r,z=island.z+Math.sin(a)*island.radiusZ*r;if(landFraction(island,x,z)>.88||[...entities.values()].some(e=>Math.hypot(e.lot.x-x,e.lot.z-z)<e.lot.width*.8+1)||Object.values(routes).some(route=>route.getPoints(32).some(p=>Math.hypot(p.x-x,p.z-z)<2.5)))continue;place('bush',x,z,.7+rng()*1.1,rng()*6);placed++;}}
  for(const road of layout.roads.filter(r=>!r.id.includes('bridge'))){const path=routes[road.id];for(const t of [.2,.65]){const p=path.getPointAt(t),d=path.getTangentAt(t),x=p.x-d.z*1.6,z=p.z+d.x*1.6;place('streetlight',x,z,.45);const lamp=new THREE.PointLight('#ffd08c',5,6,2);lamp.position.set(x,terrainHeight(layout,x,z)+2.4,z);group.add(lamp);lamps.push(lamp);}}
  traffic=new TownTraffic(group,['car_sedan','car_hatchback','car_stationwagon'].map(name=>fitted(name,.65)),routes,(x,z)=>roadHeight(layout!,x,z));lightMode();applyState();if(!keepView)fitView();
 }
 function applyState(){
  if(!ready||!state||!layout)return;
  for(const container of state.containers){const e=entities.get(container.id);if(!e)continue;const visual=containerVisual(container.state);for(const m of e.materials){m.color.copy(m.userData.original as THREE.Color);if(container.state!=='running')m.color.lerp(new THREE.Color(visual.color),container.state==='down'?.45:.65);m.emissive.set(visual.fire?'#ef6d38':'#ffbe64');m.emissiveIntensity=visual.fire?.15:Math.min((container.cpu_percent??0)/150,.35)*(light==='night'?1.6:.6);}
   e.label.className='building-label '+container.state;e.label.textContent=container.name+(container.state==='down'?' · DOWN':container.state==='unknown'?' · NO DATA':container.state==='unhealthy'?' · HEALTH':container.state==='stopped'?' · STOPPED':'');
   if(visual.fire&&!fires.has(container.id))fires.set(container.id,new BuildingFire(group,e.height-e.root.position.y,e.lot.x,e.root.position.y,e.lot.z,e.lot.width));
   const fire=fires.get(container.id);if(fire)fire.root.visible=visual.fire;
  }
  for(const v of state.volumes){const e=entities.get(v.id);if(!e)continue;const visual=capacityVisual(v.percent);e.crates?.forEach((c,i)=>c.visible=visual.known&&i<Math.round(visual.fraction*20));e.label.className='building-label '+(visual.warning?'capacity':'');e.label.textContent=(v.mount||v.name)+' · '+(v.percent===null?'unknown':Math.round(v.percent)+'%');}
  for(const node of state.nodes){const e=entities.get(node.id);if(!e)continue;e.label.textContent=node.name+(node.status==='unknown'?' · unknown':node.status==='offline'?' · offline':'');e.label.className='building-label node '+node.status;for(const m of e.materials){m.color.copy(m.userData.original as THREE.Color);if(node.status!=='online')m.color.lerp(new THREE.Color('#8d9c9f'),.55);}}
  traffic?.setLoad(state.host.cpu_percent);
 }
 function focus(x:number,z:number,zoom:number){flight={start:performance.now(),from:controls.target.clone(),to:new THREE.Vector3(x,terrainHeight(layout!,x,z)+1,z),zoomFrom:camera.zoom,zoomTo:zoom};}
 controls.addEventListener('start',()=>flight=null);
 const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let down:[number,number]|null=null;
 const pointerDown=(event:PointerEvent)=>down=[event.clientX,event.clientY];
 const pointerUp=(event:PointerEvent)=>{if(!down||Math.hypot(event.clientX-down[0],event.clientY-down[1])>8)return;const r=canvas.getBoundingClientRect();pointer.set((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);const hit=ray.intersectObjects([...entities.values()].map(e=>e.root),true)[0];if(hit)callbacks.onSelect(hit.object.userData.entityId);};
 canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointerup',pointerUp);
 const projected=new THREE.Vector3();
 function render(now:number){
  if(disposed)return;const dt=Math.min((now-last)/1000,.05);last=now;if(moving&&!document.hidden)time+=dt;
  if(flight){const t=Math.min((now-flight.start)/650,1),eased=1-(1-t)**3,target=new THREE.Vector3().lerpVectors(flight.from,flight.to,eased);camera.position.add(new THREE.Vector3().subVectors(target,controls.target));controls.target.copy(target);camera.zoom=THREE.MathUtils.lerp(flight.zoomFrom,flight.zoomTo,eased);camera.updateProjectionMatrix();if(t===1)flight=null;}
  controls.update();traffic?.update(dt,moving&&!document.hidden);fires.forEach(f=>f.update(time,moving));
  const occupied:{x:number;y:number;w:number;h:number}[]=[],w=host.clientWidth,h=host.clientHeight;
  const position=(el:HTMLElement,point:THREE.Vector3,visible:boolean)=>{projected.copy(point).project(camera);el.hidden=!visible||Math.abs(projected.x)>1.02||Math.abs(projected.y)>1.02||projected.z>1;if(el.hidden)return;const x=(projected.x*.5+.5)*w;let y=(-projected.y*.5+.5)*h;el.style.left=x+'px';el.style.top=y+'px';const width=el.offsetWidth,height=el.offsetHeight;let r={x:x-width/2,y:y-height,w:width,h:height};for(let n=0;n<4&&occupied.some(p=>r.x<p.x+p.w+3&&r.x+r.w+3>p.x&&r.y<p.y+p.h+3&&r.y+r.h+3>p.y);n++){y-=height+3;r.y-=height+3;}el.style.top=y+'px';occupied.push(r);};
  districtLabels.forEach(d=>position(d.el,d.position,true));
  const containerById=new Map(state?.containers.map(c=>[c.id,c])??[]),volumeById=new Map(state?.volumes.map(v=>[v.id,v])??[]),nodeIds=new Set(state?.nodes.map(n=>n.id));
  entities.forEach((e,id)=>{const c=containerById.get(id),v=volumeById.get(id),critical=c?.state==='down'||c?.state==='unhealthy';const visible=showNames||nodeIds.has(id)||critical||(c?.state==='unknown'&&entities.size<10)||(v?.percent!==null&&v?.percent!==undefined&&v.percent>=90)||camera.zoom>1.6;
   position(e.label,new THREE.Vector3(e.lot.x,e.height+(c?.state==='down'?6:.4),e.lot.z),visible);
  });
  if(!document.hidden)renderer.render(scene,camera);frame=requestAnimationFrame(render);
 }
 frame=requestAnimationFrame(render);
 Promise.all(['building_A','building_B','building_C','building_D','building_E','building_F','building_G','building_H','bush','streetlight','bench','car_sedan','car_hatchback','car_stationwagon','box_A','box_B','watertower'].map(async name=>{const gltf=await loader.loadAsync(import.meta.env.BASE_URL+'assets/kaykit/'+name+'.gltf');sourceMeshes(gltf.scene);assets.set(name,gltf.scene);})).then(()=>{ready=true;if(disposed){assets.forEach(a=>release(a,true));return;}rebuild();}).catch(()=>callbacks.onError?.('Some town models could not load. Service details remain available in the list.'));
 return {
  setLayout(next){const keepView=layout?.seed===next.seed;layout=next;rebuild(keepView);},setState(next){state=next;applyState();},
  focusEntity(id){const e=entities.get(id);if(e)focus(e.lot.x,e.lot.z,2.3);},resetView(){flight=null;fitView();},
  setMotion(enabled){moving=enabled;},setLight(mode){light=mode;lightMode();applyState();},setNames(enabled){showNames=enabled;},zoom(factor){flight=null;camera.zoom=THREE.MathUtils.clamp(camera.zoom*factor,.5,6);camera.updateProjectionMatrix();},
  dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointerup',pointerUp);overlay.remove();release(group);assets.forEach(a=>release(a,true));renderer.dispose();}
 };
}
