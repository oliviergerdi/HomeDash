import {useEffect,useRef} from 'react';
import {createTownScene,type TownScene} from '../scene/engine';
import type {LayoutV1,TownState} from '../types';
export function TownCanvas({layout,state,onSelect,onReady,onError}:{layout:LayoutV1;state:TownState;onSelect:(id:string)=>void;onReady:(scene:TownScene)=>void;onError:(message:string)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),scene=useRef<TownScene|null>(null),callbacks=useRef({onSelect,onReady,onError});callbacks.current={onSelect,onReady,onError};
 useEffect(()=>{try{const instance=createTownScene(canvas.current!,{onSelect:id=>callbacks.current.onSelect(id),onError:m=>callbacks.current.onError(m)});scene.current=instance;callbacks.current.onReady(instance);return ()=>{instance.dispose();scene.current=null;};}catch{callbacks.current.onError('The 3D view could not start. All services remain accessible from the Services list.');}},[]);
 useEffect(()=>{scene.current?.setState(state);},[state]);
 useEffect(()=>{scene.current?.setLayout(layout);},[layout]);
 return <canvas ref={canvas} aria-label="Interactive Server Town. Select buildings or use the Services list for exact metrics."/>;
}
