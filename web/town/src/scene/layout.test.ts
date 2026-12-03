import {describe,it,expect} from 'vitest';
import {generateLayout,reconcileLayout,validateLayout} from './layout';
import type {LayoutInputs} from '../types';
const input=(count=33):LayoutInputs=>({entities:[...Array.from({length:count},(_,i)=>({id:'container:'+i,category:(['media','work','data','tools'] as const)[i%4],kind:'container'})),...['internet','gateway','unraid','tailnet','peer:a'].map(id=>({id,category:'topology' as const,kind:id.startsWith('peer')?'peer':id}))],links:[]});
describe('seeded island layouts',()=>{
 it('is repeatable and independent of source order',()=>{
  const a=input();expect(generateLayout('coast',a)).toEqual(generateLayout('coast',{...a,entities:[...a.entities].reverse()}));
 });
 it('changes actual terrain roads and lots with the seed',()=>{
  const a=generateLayout('one',input()),b=generateLayout('two',input());
  expect(a.terrain).not.toEqual(b.terrain);expect(a.roads).not.toEqual(b.roads);expect(a.lots).not.toEqual(b.lots);
 });
 it.each([1,33,64,128].flatMap(n=>Array.from({length:20},(_,i)=>[n,i])))('keeps all %i entities valid for seed %i',(n,i)=>{
  const data=input(n),l=generateLayout('seed-'+i,data);
  expect(Object.keys(l.placements).sort()).toEqual(data.entities.map(e=>e.id).sort());
  expect(new Set(Object.values(l.placements)).size).toBe(data.entities.length);
  expect(validateLayout(l)).toEqual([]);
 });
 it('adds and removes entities without moving existing buildings or terrain',()=>{
  const a=generateLayout('stable',input()),b=reconcileLayout(a,input(64));
  expect(b.terrain.islands.slice(0,a.terrain.islands.length)).toEqual(a.terrain.islands);
  for(const [id,lot] of Object.entries(a.placements))expect(b.placements[id]).toBe(lot);
  const c=reconcileLayout(b,input(2));expect(c.lots).toEqual(b.lots);
 });
 it('moves only the recategorised service',()=>{
  const data=input(),a=generateLayout('stable',data);data.entities[0].category='tools';
  const b=reconcileLayout(a,data);expect(b.placements['container:0']).not.toBe(a.placements['container:0']);
  for(const [id,lot] of Object.entries(a.placements))if(id!=='container:0')expect(b.placements[id]).toBe(lot);
 });
 it('can overflow a full district without changing earlier placements',()=>{
  const first=input(1);first.entities=first.entities.map(e=>e.kind==='container'?{...e,category:'tools'}:e);
  const a=generateLayout('overflow',first),more=input(128);more.entities=more.entities.map(e=>e.kind==='container'?{...e,category:'tools'}:e);
  const b=reconcileLayout(a,more);expect(b.placements['container:0']).toBe(a.placements['container:0']);expect(validateLayout(b)).toEqual([]);
 });
 it('rejects empty seeds',()=>expect(()=>generateLayout('',input())).toThrow());
});
