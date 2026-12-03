import type {History,LayoutV1,Settings,TownState} from './types';
export class ApiError extends Error{constructor(message:string,public status:number){super(message);}}
async function request<T>(path:string,body?:unknown,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/town/'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal});
 const data=await response.json();if(!response.ok)throw new ApiError(data.error??'Request failed',response.status);return data;
}
export const TownApi={
 getState:(signal?:AbortSignal)=>request<TownState>('state',undefined,signal),
 getLayout:()=>request<{layout:LayoutV1|null}>('layout'),getSettings:()=>request<Settings>('settings'),
 getHistory:(start:number,end:number,series:string,signal?:AbortSignal)=>request<History>(`history?start=${start}&end=${end}&step=300&series=${encodeURIComponent(series)}`,undefined,signal),
 applyLayout:(layout:LayoutV1,base_revision:string|null,reconcile=false)=>request<{layout:LayoutV1}>('layout',{layout,base_revision,reconcile}),
 restoreLayout:(base_revision:string)=>request<{layout:LayoutV1}>('layout/restore',{base_revision}),
 updateSettings:(settings:Partial<Settings>)=>request<Settings>('settings',settings)
};
