import type {ContainerState} from '../types';
export function loadProfile(load:number|null){
 const u=Math.max(0,Math.min(1,(load??0)/100)),t=Math.max(0,Math.min(1,(u-.76)/.21)),pressure=t*t*(3-2*t);
 return {known:load!==null,density:load===null?0:.99*Math.pow(u,2.35),pressure,greenFraction:1-pressure*.955,speed:2.8*(1-u*.7)};
}
export function capacityVisual(percent:number|null){return {known:percent!==null,fraction:Math.max(0,Math.min(1,(percent??0)/100)),warning:percent!==null&&percent>=90};}
export function containerVisual(state:ContainerState){
 return {fire:state==='down',color:({running:'#ffffff',starting:'#e5cd86',unhealthy:'#e4ae57',down:'#eb7b5d',stopped:'#667d7d',unknown:'#94a7ae'})[state],label:({running:'Running',starting:'Starting',unhealthy:'Health check failing',down:'Down',stopped:'Stopped intentionally',unknown:'Unknown'})[state]};
}
