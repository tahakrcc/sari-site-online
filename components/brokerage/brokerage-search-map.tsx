import { useEffect, useMemo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { estimatedServerNow, type ServerClockAnchor } from '@/lib/brokerageSearchClient';
import { routePosition, searchProgress, searchRoute } from '@/lib/brokerage-route';

const MovingCircle=Animated.createAnimatedComponent(Circle);
const ProgressPath=Animated.createAnimatedComponent(Path);
export type SearchMapProps={sessionId?:string;searchStartedAt?:number;searchReadyAt?:number;clockAnchor?:ServerClockAnchor|null;searching:boolean};
export function BrokerageSearchMap(p:SearchMapProps) {
  const route=useMemo(()=>searchRoute(p.sessionId??'idle'),[p.sessionId]);
  const progress=useSharedValue(0);
  const reduced=useReducedMotion();
  useEffect(()=>{
    cancelAnimation(progress);
    const update=()=>{
      const now=estimatedServerNow(p.clockAnchor??null,performance.now());
      const value=searchProgress(p.searchStartedAt,p.searchReadyAt,now);
      if(value===null) return;
      progress.set(value);
      if(p.searching&&!reduced&&now!==null) progress.set(withTiming(1,{duration:Math.max(0,p.searchReadyAt!-now),easing:Easing.linear}));
    };
    update();
    const timer=reduced&&p.searching?setInterval(update,1000):undefined;
    return ()=>{if(timer)clearInterval(timer);cancelAnimation(progress);};
  },[p.sessionId,p.searchStartedAt,p.searchReadyAt,p.clockAnchor,p.searching,reduced,progress]);
  const line=useAnimatedProps(()=>({strokeDashoffset:route.total*(1-progress.get())}));
  const marker=useAnimatedProps(()=>{
    const point=routePosition(route.points,route.lengths,route.total,progress.get());
    return {cx:point.x,cy:point.y};
  });
  const first=route.points[0],last=route.points[route.points.length-1];
  return <Svg width="100%" height="100%" viewBox="0 0 360 360" preserveAspectRatio="xMidYMid meet">
    <Path d="M40 0 V150 L220 330 V360 M180 0 V80 L300 200 H360 M0 260 H100 L280 80 H360 M300 0 V360" stroke="#27343b" strokeWidth={18} fill="none"/>
    {[72,116,156].map(r=><Circle key={r} cx={180} cy={180} r={r} stroke="#ffffff12" fill="none"/>)}
    <Path d={route.d} stroke="#27343b" strokeWidth={18} fill="none" strokeLinejoin="round"/>
    <Path d={route.d} stroke="#ffd21c66" strokeWidth={2} strokeDasharray="4 7" fill="none"/>
    <ProgressPath d={route.d} stroke="#ffd21c" strokeWidth={3} strokeDasharray={`${route.total} ${route.total}`} animatedProps={line} fill="none" strokeLinejoin="round"/>
    <Circle cx={first.x} cy={first.y} r={4} fill="#ffd21c"/>
    <Circle cx={last.x} cy={last.y} r={8} fill="#131f27" stroke="#ffd21c" strokeWidth={2}/>
    {!reduced&&<MovingCircle animatedProps={marker} r={6} fill="#fff" stroke="#ffd21c" strokeWidth={3}/>}
  </Svg>;
}
