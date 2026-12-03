import * as THREE from 'three';
import type {LayoutV1,Road} from '../types';
import {radiusAt,islandHeight,terrainHeight} from './layout';
export function roadHeight(layout:LayoutV1,x:number,z:number){return Math.max(.48,terrainHeight(layout,x,z)+.12);}
export function roadCurve(road:Road){const p=[...road.points];if(road.closed&&p.length>2&&Math.hypot(p[0][0]-p.at(-1)![0],p[0][1]-p.at(-1)![1])<.01)p.pop();return new THREE.CatmullRomCurve3(p.map(([x,z])=>new THREE.Vector3(x,0,z)),road.closed,'centripetal');}
export function createTerrain(group:THREE.Group,layout:LayoutV1){
 const water=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600),new THREE.MeshStandardMaterial({color:'#78a6ab',roughness:.6,metalness:.05}));water.rotation.x=-Math.PI/2;water.position.y=-.25;group.add(water);
 for(const island of layout.terrain.islands){
  const points:number[]=[],colors:number[]=[],indices:number[]=[],segments=96,rings=22;
  for(let ring=0;ring<=rings;ring++)for(let i=0;i<=segments;i++){
   const a=i/segments*Math.PI*2,t=ring/rings,r=radiusAt(island,a)*t,x=island.x+Math.cos(a)*island.radiusX*r,z=island.z+Math.sin(a)*island.radiusZ*r,y=islandHeight(island,x,z);
   points.push(x,y,z);const color=t>.91?new THREE.Color('#d3c194'):new THREE.Color('#90ac74').lerp(new THREE.Color('#6b865c'),Math.max(0,Math.min(.8,y/10)));color.multiplyScalar(1+.02*Math.sin(i*1.7+ring));colors.push(color.r,color.g,color.b);
   if(ring<rings&&i<segments){const a=ring*(segments+1)+i,b=a+segments+1;indices.push(a,a+1,b,b,a+1,b+1);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));mesh.receiveShadow=true;group.add(mesh);
  for(const expansion of [1.04,1.11]){const points=Array.from({length:129},(_,i)=>{const a=i/128*Math.PI*2,r=radiusAt(island,a)*expansion;return new THREE.Vector3(island.x+Math.cos(a)*island.radiusX*r,-.22,island.z+Math.sin(a)*island.radiusZ*r);});group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#d2e6db',transparent:true,opacity:.25})));}
 }
 return water;
}
export function drawRoad(group:THREE.Group,layout:LayoutV1,road:Road,path:THREE.CatmullRomCurve3){
 const bridge=road.id.includes('bridge');
 for(const [width,color,raise] of [[bridge?3.1:2.6,bridge?'#aa9270':'#c4b99d',0],[1.75,'#7b827a',.03]] as const){
  const points:number[]=[],indices:number[]=[];
  for(let i=0;i<=180;i++){const t=i/180,p=path.getPointAt(t),d=path.getTangentAt(t);for(const side of [-1,1]){const x=p.x-d.z*width*.5*side,z=p.z+d.x*width*.5*side;points.push(x,roadHeight(layout,x,z)+raise,z);}if(i<180){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geometry.setIndex(indices);geometry.computeVertexNormals();const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide}));mesh.receiveShadow=true;group.add(mesh);
 }
 const linePoints=Array.from({length:181},(_,i)=>{const p=path.getPointAt(i/180);return new THREE.Vector3(p.x,roadHeight(layout,p.x,p.z)+.06,p.z);});const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePoints),new THREE.LineDashedMaterial({color:'#eee2c9',dashSize:.6,gapSize:.7,transparent:true,opacity:.6}));line.computeLineDistances();group.add(line);
}
