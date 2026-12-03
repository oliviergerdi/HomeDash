import * as THREE from 'three';
import {loadProfile} from './signals';
interface Flow{path:THREE.CatmullRomCurve3;direction:number;length:number;capacity:number;active:number;distance:number;index:number;name:string;flowing:boolean}
interface Car{group:Flow;slot:number;model:number;instance:number;root:THREE.Object3D}
export class TownTraffic{
 private groups:Flow[]=[];private cars:Car[]=[];private batches:{mesh:THREE.InstancedMesh;local:THREE.Matrix4}[][]=[];
 private brakes:THREE.InstancedMesh;private time=0;private profile=loadProfile(null);private matrix=new THREE.Matrix4();private lightMatrix=new THREE.Matrix4().makeTranslation(0,.17,-.29);private zero=new THREE.Matrix4().makeScale(0,0,0);
 constructor(group:THREE.Group,models:THREE.Object3D[],routes:Record<string,THREE.CatmullRomCurve3>,private height:(x:number,z:number)=>number){
  for(const [name,path] of Object.entries(routes))for(const direction of name==='roundabout'?[1]:[1,-1]){
   const length=path.getLength(),capacity=Math.max(2,Math.floor(length/.96)-(path.closed?0:3));const flow:Flow={name,path,direction,length,capacity,active:0,distance:0,index:this.groups.length,flowing:true};this.groups.push(flow);
   for(let slot=0;slot<capacity;slot++)this.cars.push({group:flow,slot,model:this.cars.length%models.length,instance:0,root:new THREE.Object3D()});
  }
  const counts=models.map((_,m)=>this.cars.filter(c=>c.model===m).length);
  models.forEach((model,m)=>{model.updateMatrixWorld(true);const meshes:{mesh:THREE.InstancedMesh;local:THREE.Matrix4}[]=[];model.traverse(o=>{if(o instanceof THREE.Mesh){const mesh=new THREE.InstancedMesh(o.geometry,o.material,counts[m]);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.castShadow=true;mesh.frustumCulled=false;group.add(mesh);meshes.push({mesh,local:o.matrixWorld.clone()});}});this.batches.push(meshes);});
  const used=models.map(()=>0);this.cars.forEach(c=>c.instance=used[c.model]++);
  this.brakes=new THREE.InstancedMesh(new THREE.BoxGeometry(.35,.07,.035),new THREE.MeshBasicMaterial({color:'#fa4530'}),this.cars.length);this.brakes.frustumCulled=false;this.brakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(this.brakes);
 }
 setLoad(load:number|null){this.profile=loadProfile(load);for(const g of this.groups)g.active=this.profile.known?Math.max(g.name==='coast'?1:0,Math.round(g.capacity*this.profile.density)):0;}
 update(dt:number,moving:boolean){
  if(moving)this.time+=dt;const profile=this.profile;
  for(const g of this.groups){g.flowing=((this.time+g.index*.63)%12)<12*profile.greenFraction;if(moving&&g.flowing)g.distance+=dt*profile.speed;}
  this.cars.forEach((car,i)=>{const g=car.group;if(car.slot>=g.active){this.batches[car.model].forEach(b=>b.mesh.setMatrixAt(car.instance,this.zero));this.brakes.setMatrixAt(i,this.zero);return;}
   const spacing=THREE.MathUtils.lerp(g.length/Math.max(g.active,1),.96,profile.pressure),distance=((g.length-1-car.slot*spacing+g.distance)%g.length+g.length)%g.length,t=g.direction===1?distance/g.length:1-distance/g.length,p=g.path.getPointAt(t),d=g.path.getTangentAt(t).multiplyScalar(g.direction),lane=g.name==='roundabout'?0:.43,x=p.x-d.z*lane,z=p.z+d.x*lane;
   car.root.position.set(x,this.height(x,z)+.13,z);car.root.lookAt(x+d.x*.5,this.height(x+d.x*.5,z+d.z*.5)+.13,z+d.z*.5);car.root.updateMatrix();
   this.batches[car.model].forEach(b=>{this.matrix.multiplyMatrices(car.root.matrix,b.local);b.mesh.setMatrixAt(car.instance,this.matrix);});
   if(!g.flowing&&profile.pressure>.1){this.matrix.multiplyMatrices(car.root.matrix,this.lightMatrix);this.brakes.setMatrixAt(i,this.matrix);}else this.brakes.setMatrixAt(i,this.zero);
  });
  this.batches.flat().forEach(b=>b.mesh.instanceMatrix.needsUpdate=true);this.brakes.instanceMatrix.needsUpdate=true;
 }
}
