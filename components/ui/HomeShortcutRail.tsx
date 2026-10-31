import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useQuery } from 'convex/react';
import * as Haptics from 'expo-haptics';
import { api } from '@/convex/_generated/api';
import { claimableBattlePassCount, claimableMissionCount } from '@/lib/rewardReadiness';
import { useWeeklyMissions } from '@/hooks/api/useWeeklyMissions';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { useSafeRouter } from '@/lib/navigation';
import { useBrokerageSearch } from '@/hooks/api/useBrokerageSearch';
import { useScreenActive } from '@/hooks/useScreenActive';
import { usePlayerStore } from '@/store/player';
import { brokerageStatus } from '@/lib/brokerage-status';
import { AppIcon } from './AppIcon';
import { LocalizedText as Text } from './LocalizedText';

const tkCoin = require('@/assets/images/currencies/tk-token.png');

export function HomeShortcutRail({ enabled, activityCount = 0 }: { enabled: boolean; activityCount?: number }) {
  const router = useSafeRouter();
  const active = useScreenActive();
  const playerId = usePlayerStore(state => state.player.id);
  const features = useQuery(api.releaseFeatures.publicState, enabled ? {} : 'skip');
  const brokerage = useBrokerageSearch(playerId || null, enabled && active && features?.brokerage === true);
  const brokerageLabel = brokerageStatus(brokerage.session?.status, brokerage.remainingSeconds, brokerage.isOffline);
  const now = useMinuteNow();
  const event = useQuery(api.weeklyBrandMissions.status, enabled ? { refreshKey: now } : 'skip');
  const battlePass = useQuery(api.battlePass.status, enabled ? { refreshKey: now } : 'skip');
  const weeklyMissions = useWeeklyMissions(enabled && active);
  const eventReady = event?.available
    ? event.missions.filter(mission => mission.progress >= mission.target && !mission.claimed).length : 0;
  const battlePassReady = claimableBattlePassCount(battlePass);
  const missionReady = claimableMissionCount(weeklyMissions);
  const battlePassAttention = battlePassReady + (battlePass?.active && !battlePass.checkedInToday ? 1 : 0) + (battlePass?.active ? missionReady : 0);
  const [expanded, setExpanded] = useState(false);
  const { width } = useWindowDimensions();
  useEffect(() => { if (!enabled) setExpanded(false); }, [enabled]);
  const toggle = () => {
    setExpanded(value => !value);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const open = (route: '/activities' | '/tk-event' | '/battle-pass' | '/brokerage') => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    setExpanded(false);
    router.push(route as never);
  };

  if (!enabled) return null;

  const shortcuts = [
    { route: '/activities' as const, label: 'Aktiviteler', badge: activityCount,
      icon: <AppIcon name="calendar" size={22} color="#FFFFFF" />, calendar: true },
    ...(features?.tkEvent ? [{ route: '/tk-event' as const, label: 'TK Etkinliği', badge: eventReady,
      icon: <Image source={tkCoin} style={styles.coin} resizeMode="contain" />, calendar: false }] : []),
    ...(features?.battlePass ? [{ route: '/battle-pass' as const, label: 'Battle Pass', badge: battlePassAttention,
      icon: <AppIcon name="trophy" size={23} color="#FFD21C" />, calendar: false }] : []),
    ...(features?.brokerage ? [{ route:'/brokerage' as const,label:'Simsarlık',badge:0,icon:<Image source={require('@/assets/images/brokerage/brokerage-emblem-v1.png')} style={{width:42,height:42}} resizeMode="contain"/>,calendar:false }] : []),
  ];

  return <View pointerEvents="box-none" style={styles.rail}>
    {expanded && <View style={[styles.panel,{width:Math.min(264,width-32)}]}>
      <View style={styles.panelHeader}>
        <Text style={styles.kicker}>OYUN MERKEZİ</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Kısayolları kapat" onPress={toggle} style={styles.close}>
          <Text style={{fontSize:22,color:'#6b7378'}}>×</Text>
        </Pressable>
      </View>
      <View style={styles.rows}>
        {[...shortcuts].reverse().map(shortcut=>
          <Pressable key={shortcut.route} accessibilityRole="button"
            accessibilityLabel={shortcut.route==='/brokerage'&&brokerageLabel?`Simsarlık, ${brokerageLabel}`:shortcut.badge>0?`${shortcut.label}, ${shortcut.badge} hazır işlem`:shortcut.label}
            onPress={()=>open(shortcut.route)} style={({pressed})=>[styles.brokerage,pressed&&styles.pressed]}>
            <View style={styles.brokerageTop}>
              <View style={styles.iconBox}>{shortcut.icon}</View>
              <View style={{flex:1,gap:3}}>
                <Text style={styles.brokerageTitle}>{shortcut.label}</Text>
                <Text style={styles.brokerageHint}>{shortcut.route==='/brokerage'?'Araç bul. Pazarlık yap.':shortcut.route==='/battle-pass'?'İlerle. Ödülleri aç.':shortcut.route==='/tk-event'?'Görevleri tamamla.':'Oyna. Ödül kazan.'}</Text>
              </View>
              {shortcut.badge > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{shortcut.badge}</Text></View> : null}
              <AppIcon name="right" size={14} color="#FFD21C"/>
            </View>
            <View style={styles.status}><View style={styles.dot}/>
              <Text style={styles.statusText}>{shortcut.route==='/brokerage'?brokerageLabel??'Fırsatları keşfet':shortcut.badge>0?shortcut.route==='/battle-pass'?`${shortcut.badge} ödül veya görev hazır`:`${shortcut.badge} ödül hazır`:shortcut.route==='/battle-pass'?'Ödülleri keşfet':shortcut.route==='/tk-event'?'Etkinliği keşfet':'Aktiviteleri keşfet'}</Text>
            </View>
          </Pressable>)}
      </View>
    </View>}
    <Pressable accessibilityRole="button"
      accessibilityLabel={expanded?'Kısayolları kapat':`Kısayolları aç${battlePassAttention + eventReady + activityCount > 0 ? `, ${battlePassAttention + eventReady + activityCount} hazır işlem` : ''}${brokerageLabel?', '+brokerageLabel:''}`}
      accessibilityState={{expanded}} onPress={toggle}
      style={({pressed})=>[styles.handle,pressed&&styles.pressed]}>
      {!expanded && (brokerageLabel || battlePassAttention + eventReady + activityCount > 0) && <View style={styles.dot}/>}
      <Text style={styles.handleLabel}>{expanded?'Kapat':'Keşfet'}</Text>
      <AppIcon name={expanded?'right':'left'} size={16} color="#FFD21C"/>
    </Pressable>
  </View>;
}

const styles=StyleSheet.create({
  rail:{position:'absolute',bottom:12,right:12,zIndex:31,alignItems:'flex-end'},
  panel:{position:'absolute',bottom:52,right:0,backgroundColor:'#fff',borderRadius:20,padding:10,
    borderWidth:1,borderColor:'#dce1e4',boxShadow:'0 12px 32px rgba(15,25,32,0.20)'},
  panelHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:-6,marginBottom:3},
  kicker:{fontSize:10,fontWeight:'800',letterSpacing:1.4,color:'#69757c',paddingLeft:4},
  close:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  brokerage:{backgroundColor:'#15242b',borderRadius:12,padding:8,gap:4,borderTopWidth:3,borderTopColor:'#ffd21c'},
  brokerageTop:{flexDirection:'row',alignItems:'center',gap:10},
  emblem:{width:46,height:46},brokerageTitle:{fontSize:16,fontWeight:'800',color:'#fff'},
  brokerageHint:{fontSize:10,color:'#bdc9ce'},status:{borderTopWidth:1,borderTopColor:'#ffffff20',paddingTop:4,flexDirection:'row',alignItems:'center',gap:7},
  statusText:{fontSize:11,fontWeight:'600',color:'#ffd21c',fontVariant:['tabular-nums'],flexShrink:1},
  dot:{width:6,height:6,borderRadius:3,backgroundColor:'#ffd21c'},
  rows:{gap:8},row:{minHeight:54,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:4,paddingVertical:7},
  rowLabel:{flex:1,fontSize:13,fontWeight:'700',color:'#26363d'},rowPressed:{backgroundColor:'#f0f3f4',borderRadius:8},
  iconBox:{width:42,height:42,borderRadius:10,backgroundColor:'#ffffff0c',alignItems:'center',justifyContent:'center'},
  coin:{width:36,height:36},
  badge:{backgroundColor:'#fff0bd',minWidth:21,minHeight:21,borderRadius:6,alignItems:'center',justifyContent:'center',paddingHorizontal:4},
  badgeText:{fontSize:11,fontWeight:'800',color:'#775600'},
  handle:{minHeight:44,paddingHorizontal:14,borderRadius:12,backgroundColor:'#15242b',flexDirection:'row',alignItems:'center',gap:10,
    borderWidth:1,borderColor:'#405058',boxShadow:'0 3px 10px rgba(0,0,0,0.14)'},
  handleLabel:{fontSize:12,fontWeight:'800',color:'#fff'},pressed:{opacity:0.8},
});
