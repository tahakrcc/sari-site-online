import { describe, expect, it } from 'vitest';
import { routePosition, searchProgress, searchRoute } from './brokerage-route';
describe('brokerage search route',()=>{
  it('keeps the same route when reopening a session',()=>{
    expect(searchRoute('session-123')).toEqual(searchRoute('session-123'));
    expect(new Set(Array.from({length:30},(_,i)=>searchRoute(`session-${i}`).d)).size).toBe(6);
  });
  it('stays in view and follows the complete polyline',()=>{
    for(let i=0;i<30;i++){
      const r=searchRoute(`session-${i}`);
      expect(routePosition(r.points,r.lengths,r.total,0)).toEqual(r.points[0]);
      expect(routePosition(r.points,r.lengths,r.total,1).x).toBeCloseTo(r.points.at(-1)!.x);
      expect(routePosition(r.points,r.lengths,r.total,1).y).toBeCloseTo(r.points.at(-1)!.y);
      for(let p=0;p<=1;p+=0.01){
        const point=routePosition(r.points,r.lengths,r.total,p);
        expect(point.x).toBeGreaterThanOrEqual(30);expect(point.x).toBeLessThanOrEqual(330);
        expect(point.y).toBeGreaterThanOrEqual(30);expect(point.y).toBeLessThanOrEqual(330);
      }
    }
  });
  it('resumes from server elapsed time, clamped at both ends',()=>{
    expect(searchProgress(1000,61000,31000)).toBe(0.5);
    expect(searchProgress(1000,61000,46000)).toBe(0.75);
    expect(searchProgress(1000,61000,0)).toBe(0);
    expect(searchProgress(1000,61000,70000)).toBe(1);
  });
  it('does not invent progress without synchronized timestamps',()=>{
    expect(searchProgress(undefined,61000,1000)).toBeNull();
    expect(searchProgress(1000,61000,null)).toBeNull();
    expect(searchProgress(1000,1000,2000)).toBeNull();
    expect(searchProgress(1000,NaN,2000)).toBeNull();
  });
});
