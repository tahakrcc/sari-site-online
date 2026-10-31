import { useEffect,useRef,useState } from 'react';
import { ActivityIndicator,Image,StyleSheet,View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useConvex,useConvexAuth,usePaginatedQuery,useQuery } from 'convex/react';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import type { Id } from '@/convex/_generated/dataModel';
import { api } from '@/convex/_generated/api';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { BrokerageButton as Button,BrokerageCard as Card,brokerageStyles as s } from '@/components/brokerage/brokerage-controls';
import { BrokerageEncounter } from '@/components/brokerage/brokerage-encounter';
import { BrokerageSkills } from '@/components/brokerage/brokerage-skills';
import { BrokerageHub } from '@/components/brokerage/brokerage-hub';
import { BrokerageSale } from '@/components/brokerage/brokerage-sale';
import { useBrokerageSearch } from '@/hooks/api/useBrokerageSearch';
import { brokeragePlayerApi,type BrokerageCurrent } from '@/shared/brokeragePlayerApi';
import { usePlayerStore } from '@/store/player';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useSafeRouter } from '@/lib/navigation';
import { formatPrice } from '@/data/mock';
import { LocalizedAlert } from '@/lib/localizedAlert';

type Session=NonNullable<BrokerageCurrent['activeSession']>;
const statusLabels:Record<Session['status'],string>={searching:'Satıcıya gidiliyor',found:'Fırsat bulundu',negotiating:'Görüşme sürüyor',agreed:'Anlaşma sağlandı',purchased:'Satın alındı',cancelled:'İptal edildi',seller_left:'Satıcı ayrıldı',expired:'Süre doldu',technical_error:'Teknik sorun',admin_cancelled:'Yönetim tarafından kapatıldı'};

export default function BrokerageScreen(){
 const router=useSafeRouter(),auth=useConvexAuth(),playerId=usePlayerStore(state=>state.player.id);
 const features=useQuery(api.releaseFeatures.publicState,{});
 if(!features?.brokerage||!auth.isAuthenticated||!playerId)return <ScreenSafeArea style={styles.screen}>
  <MarketHeader title="Simsarlık" compact onBack={()=>router.back()}/><View style={styles.content}><Text style={s.heading}>Simsarlık</Text><Text style={s.body}>{features===undefined?'Durum kontrol ediliyor…':!features.brokerage?'Simsarlık henüz açılmadı.':auth.isLoading?'Hesap doğrulanıyor…':'Devam etmek için giriş yapmalısın.'}</Text></View>
 </ScreenSafeArea>;
 return <BrokerageHome key={playerId} playerId={playerId}/>;
}

function BrokerageHome({playerId}:{playerId:string}){
 const balance=usePlayerStore(state=>state.player.balance);
 const router=useSafeRouter(),convex=useConvex(),active=useScreenActive();
 const params=useLocalSearchParams<{sessionId?:string}>();
 const search=useBrokerageSearch(playerId,active);
 const activeSale=useQuery(api.brokerageSales.current,active?{}:'skip');
 const dailyRights=useQuery(api.brokerageSales.availability,active?{}:'skip');
 const [direction,setDirection]=useState<'buy'|'sell'>('buy');
 const [tab,setTab]=useState<'home'|'skills'|'history'>('home');
 const [entered,setEntered]=useState(false);
 const [selected,setSelected]=useState<Id<'brokerageSessions'>|null>(null),[linkError,setLinkError]=useState('');
 const [notice,setNotice]=useState('');
 const cancelId=useRef<string|null>(null);
 useEffect(()=>{if(activeSale)setDirection('sell');},[activeSale?.id]);
 useEffect(()=>{
  let disposed=false;setSelected(null);setLinkError('');
  if(!params.sessionId)return;
  if(typeof params.sessionId!=='string'||!/^[a-zA-Z0-9]{10,100}$/.test(params.sessionId)){setLinkError('Görüşme bağlantısı geçersiz.');return;}
  const id=params.sessionId as Id<'brokerageSessions'>;
  void convex.query(brokeragePlayerApi.session,{sessionId:id}).then(()=>{if(!disposed){setSelected(id);setTab('home');}}).catch(()=>{if(!disposed)setLinkError('Bu görüşme bulunamadı veya hesabına ait değil.');});
  return()=>{disposed=true;};
 },[params.sessionId,convex,playerId]);
 const historic=useQuery(brokeragePlayerApi.session,selected&&active?{sessionId:selected}:'skip');
 const session=selected?historic:params.sessionId&&!linkError?undefined:search.session;
 const run=async(action:()=>Promise<unknown>)=>{setNotice('');try{await action();}catch{setNotice('İşlem doğrulanamadı. Bağlantını ve güncel durumu kontrol ederek tekrar dene.');}};
 const openSession=(id:Id<'brokerageSessions'>)=>{setSelected(id);setTab('home');};
 const home=()=>{setSelected(null);setEntered(false);setTab('home');router.setParams({sessionId:undefined});};
 const start=()=>{
  void run(()=>search.start({budgetMin:0,budgetMax:Number.MAX_SAFE_INTEGER,vehicleType:'any',condition:'mixed'}));
 };
 const skip=(item:Session)=>{cancelId.current??=randomUUID();LocalizedAlert.alert('Bu aracı geç?', 'Araç alınmayacak. Tamamlanmış ekspertiz ücreti iade edilmez.',[{text:'Vazgeç',style:'cancel'},{text:'Aracı geç',onPress:()=>void run(async()=>{await search.cancel(item.sessionId,item.revision,cancelId.current!);cancelId.current=null;home();})}],{cancelable:false});};
 if(tab==='home'&&(selected||entered)&&session&&session.status!=='searching')return <BrokerageEncounter key={session.sessionId} session={session} playerId={playerId} active={active} offline={search.isOffline} remaining={search.session?.sessionId===session.sessionId?search.remainingSeconds:null} onHome={home} onSkip={()=>skip(session)}/>;
 const searching=session?.status==='searching';
 const waiting=!session&&(search.remainingSeconds??0)>0;
 const closed=!search.current?.enabled||search.current?.pauseNewSearches;
 const cancelSearch=()=>{if(!session)return;cancelId.current??=randomUUID();void run(async()=>{await search.cancel(session.sessionId,session.revision,cancelId.current!);cancelId.current=null;});};
 if(tab==='home'&&direction==='sell'&&(
   activeSale?.status==='ready'||activeSale?.status==='negotiating'||activeSale?.status==='agreed'))return <BrokerageSale
   active={active} hasActiveBuy={Boolean(search.session)} balance={balance}
   onSkills={()=>setTab('skills')} onHistory={()=>setTab('history')}
   onExit={()=>router.back()}/>;
 return <ScreenSafeArea style={styles.screen}>
  <MarketHeader title={tab==='home'?'Simsarlık':tab==='skills'?'Yetenekler':'Geçmiş'} compact onBack={tab==='home'?()=>router.back():home}/>
  {tab==='home'&&<View style={styles.directionTabs}>
   <View style={{flex:1}}><Button primary={direction==='buy'} onPress={()=>setDirection('buy')}>Araç al</Button></View>
   <View style={{flex:1}}><Button primary={direction==='sell'} onPress={()=>setDirection('sell')}>Araç sat</Button></View>
  </View>}
  {tab==='home'&&direction==='sell'?<BrokerageSale active={active} hasActiveBuy={Boolean(search.session)} balance={balance}
    onSkills={()=>setTab('skills')} onHistory={()=>setTab('history')}/>:tab==='home'?<BrokerageHub
   balance={balance} searching={searching} loading={search.isLoading||session===undefined}
   quotaLabel={dailyRights?`Bugün kalan alım hakkı: ${dailyRights.buyRemainingToday}/${dailyRights.dailyBuyLimit}`:undefined}
   remaining={search.remainingSeconds}
   sessionId={session?.sessionId} searchStartedAt={session?.searchStartedAt} searchReadyAt={session?.searchReadyAt} clockAnchor={search.clockAnchor}
   title={searching?'Satıcıya gidiyorsun.':session?statusLabels[session.status]:'Sıradaki fırsatı bul.'}
   subtitle={search.isOffline?'Bağlantı bekleniyor…':session&&!searching?`${session.claim?.brand??''} ${session.claim?.model??''} · ${session.claim?formatPrice(session.claim.askingPrice):''}`:closed?'Yeni aramalar şu anda kapalı.':waiting?`Yeni ziyaret için ${search.remainingSeconds} saniye.`:searching?'Sayfadan çıksan da yolculuk sürer.':search.current?.specialWindow?.name??'Bul, pazarlık yap, istersen geç.'}
   actionLabel={search.pendingRequest?'Gitmeyi tekrar dene':searching?'Gidişi iptal et':session?(session.status==='found'?'Satıcıyla görüş':'Görüşmeye dön'):'Satıcıya git'}
   disabled={search.busy||search.isOffline||(!session&&(!search.isSynchronized||closed||waiting))}
   onAction={search.pendingRequest?()=>void run(()=>search.retryPending()):searching?cancelSearch:session?()=>setEntered(true):start}
   secondaryLabel={session&&!searching?'Bu aracı geç':searching||search.error?'Durumu kontrol et':undefined}
   onSecondary={session&&!searching?()=>skip(session):searching||search.error?()=>void run(()=>search.refresh()):undefined}
   onSkills={()=>setTab('skills')} onHistory={()=>setTab('history')}
   error={linkError||notice||(search.error?'İşlem doğrulanamadı. Tekrar kontrol et.':'')}
  />:<KeyboardAwareScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    {tab==='skills'?<BrokerageSkills offline={search.isOffline}/>:<BrokerageHistory onOpen={openSession}/>}
  </KeyboardAwareScrollView>}
 </ScreenSafeArea>;
}


function BrokerageHistory({onOpen}:{onOpen:(id:Id<'brokerageSessions'>)=>void}){
 const page=usePaginatedQuery(brokeragePlayerApi.history,{}, {initialNumItems:20});
 return <View style={{gap:12}}><Text style={s.sectionTitle}>İşlem geçmişin</Text>{page.results.map(row=><Card key={row.session.sessionId}>
  <View style={styles.encounterMeta}><Text style={[s.label,{flexShrink:1}]}>{statusLabels[row.session.status]}</Text><Text style={s.muted}>{new Date(row.createdAt).toLocaleDateString('tr-TR')}</Text></View>
  <Text style={s.sectionTitle}>{row.session.claim?`${row.session.claim.brand} ${row.session.claim.model}`:'Araç araması'}</Text>
  {row.purchase&&<><View style={s.detailRow}><Text style={s.detailLabel}>Alım</Text><Text style={s.detailValue}>{formatPrice(row.purchase.price)}</Text></View><View style={s.detailRow}><Text style={s.detailLabel}>Ekspertiz / Onarım</Text><Text style={s.detailValue}>{formatPrice(row.purchase.inspectionFees)} / {formatPrice(row.purchase.repairCosts)}</Text></View><View style={s.detailRow}><Text style={s.detailLabel}>Net sonuç</Text><Text style={s.detailValue}>{row.purchase.netProfit===null?'Henüz hesaplanmadı':formatPrice(row.purchase.netProfit)}</Text></View></>}
  <Button onPress={()=>onOpen(row.session.sessionId)}>Görüşmeyi aç</Button>
 </Card>)}{page.status==='LoadingFirstPage'?<ActivityIndicator accessibilityLabel="İşlem geçmişi yükleniyor"/>:page.results.length===0?<Card><Text style={s.sectionTitle}>Henüz işlem yok</Text><Text style={s.muted}>Görüşmelerin ve satın aldığın araçlar burada görünür.</Text></Card>:null}
 {page.status!=='Exhausted'&&<Button disabled={page.status!=='CanLoadMore'} onPress={()=>page.loadMore(20)}>{page.status==='LoadingMore'?'Yükleniyor…':'Daha fazla göster'}</Button>}</View>;
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#f3f4f1'},
 directionTabs:{flexDirection:'row',gap:8,paddingHorizontal:16,paddingTop:10,width:'100%',maxWidth:680,alignSelf:'center'},
 content:{padding:16,gap:12,paddingBottom:32,width:'100%',maxWidth:680,alignSelf:'center'},
 encounterContent:{flexGrow:1,gap:10,paddingTop:12,paddingBottom:18},
 encounterMeta:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
 statusText:{fontSize:12,fontWeight:'700',color:'#fff',backgroundColor:'#16231fe8',paddingVertical:7,paddingHorizontal:10,borderRadius:8,overflow:'hidden',flexShrink:1},
 timer:{fontSize:14,fontWeight:'800',fontVariant:['tabular-nums'],color:'#FFD21C',backgroundColor:'#16231ff2',paddingVertical:7,paddingHorizontal:10,borderRadius:8,overflow:'hidden'},
 sceneSpace:{minHeight:170,flexGrow:1,paddingTop:6,paddingBottom:22},
 speechBubble:{backgroundColor:'#fffffff2',padding:13,borderRadius:16,borderBottomLeftRadius:4,gap:6,width:'53%'},
 sellerName:{fontSize:12,fontWeight:'800',color:'#637068'},
 speech:{fontSize:14,lineHeight:20,color:'#172421'},
 bubble:{backgroundColor:'#fffffff2',padding:14,borderRadius:14,gap:5,alignSelf:'flex-start',maxWidth:'88%'},
 vehicleStrip:{padding:14,borderRadius:16,backgroundColor:'#14221ff2',gap:5,borderWidth:1,borderColor:'#ffffff24'},
 vehicleName:{fontWeight:'800',fontSize:20,color:'#fff'},
 vehicleDetails:{fontSize:12,lineHeight:18,color:'#c9d1cd'},
 priceRow:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:6,marginTop:5,paddingTop:10,borderTopWidth:1,borderTopColor:'#ffffff24'},
 priceLabel:{fontSize:12,color:'#c9d1cd'},price:{fontSize:21,fontWeight:'800',color:'#FFD21C'},
 tools:{flexDirection:'row',gap:6},tool:{flex:1,minWidth:0},
 turnLabel:{fontSize:11,fontWeight:'800',letterSpacing:1,color:'#fff',backgroundColor:'#14221fe8',padding:8,borderRadius:8,alignSelf:'flex-start'},
 exit:{gap:6,marginTop:4},exitHint:{fontSize:11,textAlign:'center',color:'#fff',backgroundColor:'#14221fcc',alignSelf:'center',paddingVertical:3,paddingHorizontal:8,borderRadius:6},
});
