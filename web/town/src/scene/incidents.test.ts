import {it,expect} from 'vitest';
import {containerVisual,loadProfile,capacityVisual} from './signals';
it('burns only on a confirmed unexpected outage',()=>{
 expect(containerVisual('down').fire).toBe(true);
 for(const state of ['running','starting','unhealthy','stopped','unknown'] as const)expect(containerVisual(state).fire).toBe(false);
 expect(containerVisual('unknown').label).not.toBe(containerVisual('stopped').label);
});
it('shows missing capacity as unknown instead of empty',()=>{
 expect(capacityVisual(null)).toEqual({known:false,fraction:0,warning:false});
 expect(capacityVisual(0).known).toBe(true);expect(capacityVisual(95).warning).toBe(true);
});
it('shows near gridlock at 95% and flowing traffic at moderate load',()=>{
 expect(loadProfile(95).greenFraction).toBeLessThan(.08);
 expect(loadProfile(72).greenFraction).toBe(1);
 expect(loadProfile(null).known).toBe(false);
});
