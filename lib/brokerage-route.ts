export type RoutePoint = { x: number; y: number };
const routes: RoutePoint[][] = [
  [{x:40,y:80},{x:90,y:80},{x:180,y:40},{x:300,y:80},{x:300,y:290}],
  [{x:40,y:280},{x:40,y:150},{x:90,y:80},{x:280,y:80},{x:320,y:130}],
  [{x:300,y:40},{x:300,y:200},{x:270,y:280},{x:100,y:280},{x:40,y:320}],
  [{x:40,y:40},{x:40,y:150},{x:80,y:260},{x:220,y:320},{x:300,y:280}],
  [{x:320,y:80},{x:180,y:40},{x:80,y:80},{x:40,y:260},{x:100,y:300}],
  [{x:300,y:320},{x:300,y:200},{x:320,y:80},{x:180,y:40},{x:40,y:80}],
];
export function searchRoute(id: string) {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const points = routes[hash % routes.length];
  const lengths = points.slice(1).map((p,i) => Math.hypot(p.x-points[i].x,p.y-points[i].y));
  return {points, lengths, total: lengths.reduce((a,b)=>a+b,0), d: points.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(' ')};
}
export function routePosition(points: RoutePoint[], lengths: number[], total: number, progress: number): RoutePoint {
  'worklet';
  let distance = Math.max(0,Math.min(1,progress))*total;
  for(let i=0;i<lengths.length;i++) {
    if(distance<=lengths[i]) {
      const t=lengths[i]===0?0:distance/lengths[i];
      return {x:points[i].x+(points[i+1].x-points[i].x)*t,y:points[i].y+(points[i+1].y-points[i].y)*t};
    }
    distance-=lengths[i];
  }
  return points[points.length-1];
}
export function searchProgress(start: number | undefined, end: number | undefined, now: number | null) {
  if(start===undefined||end===undefined||now===null||![start,end,now].every(Number.isFinite)||end<=start) return null;
  return Math.max(0,Math.min(1,(now-start)/(end-start)));
}
