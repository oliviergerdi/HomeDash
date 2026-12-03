import * as THREE from 'three';
export class BuildingFire{
 root=new THREE.Group();private flames:THREE.Mesh[]=[];private smoke:THREE.Mesh<THREE.IcosahedronGeometry,THREE.MeshStandardMaterial>[]=[];private glow:THREE.PointLight;
 constructor(group:THREE.Group,private height:number,x:number,y:number,z:number,width:number){
  this.root.position.set(x,y,z);group.add(this.root);const geometry=new THREE.ConeGeometry(.65,2.3,5,1);
  for(let i=0;i<11;i++){const flame=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:i%3?'#ff941c':'#ffe68a',transparent:true,opacity:.93,depthWrite:false})),a=i*2.4,r=i<6?width*.43:.55;flame.userData={x:Math.cos(a)*r,z:Math.sin(a)*r,base:i<6?.8:height-.1,phase:i};this.root.add(flame);this.flames.push(flame);}
  const smokeGeometry=new THREE.IcosahedronGeometry(1,1);for(let i=0;i<14;i++){const puff=new THREE.Mesh(smokeGeometry,new THREE.MeshStandardMaterial({color:i%2?'#4f5053':'#66645e',transparent:true,opacity:.78,roughness:1,depthWrite:false,flatShading:true}));puff.userData.phase=i/14;this.root.add(puff);this.smoke.push(puff);}
  this.glow=new THREE.PointLight('#ff741f',24,10,2);this.glow.position.y=height*.6;this.root.add(this.glow);this.root.visible=false;
 }
 update(time:number,animated:boolean){if(!this.root.visible)return;const t=animated?time:1.4;this.flames.forEach(f=>{const p=f.userData,w=.85+Math.sin(t*5+p.phase)*.22;f.position.set(p.x,p.base+w*.7,p.z);f.scale.set(.7+w*.3,w*(p.base>2?1.2:1.6),.8);f.rotation.z=Math.sin(t*3+p.phase)*.12;});this.smoke.forEach(p=>{const age=(t*.12+p.userData.phase)%1;p.position.set(Math.sin(age*5+p.userData.phase)*.5+age*1.8,this.height+1+age*7,age*.8);p.scale.setScalar(.4+age*1.45);p.material.opacity=(1-age)*.73;});this.glow.intensity=animated?22+Math.sin(t*8)*4:24;}
}
