import { usePathname, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { colors, spacing } from '@/constants/theme';
import { useCompleteTutorialStepMutation, useMe } from '@/hooks/api';
import { useLocale } from '@/providers/LocaleProvider';
import { GuideTargetRect, useGuideTargets } from './GuideTargets';

type GuideStep = { id: string; title: string; body: string; targetLabel: string; targetId?: string; route?: string };

export function GuideOverlay() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const targets = useGuideTargets();
  const completeStep = useCompleteTutorialStepMutation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [targetRect, setTargetRect] = useState<GuideTargetRect | null>(null);
  const steps = useMemo(() => buildSteps(locale, me, pathname), [locale, me, pathname]);
  const completed = useMemo(() => new Set(me?.tutorialCompletedSteps ?? []), [me?.tutorialCompletedSteps]);
  const step = steps.find((item) => !completed.has(item.id));
  const index = step ? steps.findIndex((item) => item.id === step.id) : -1;

  useEffect(() => {
    let active = true;
    setTargetRect(null);
    if (!step?.targetId) return () => { active = false; };
    setError('');
    const reveal = async () => {
      for (let attempt = 0; active && attempt < 8; attempt += 1) {
        const rect = await targets.revealAndMeasure(step.targetId).catch(() => null);
        // Yalnızca makul ölçümleri kabul et: durum çubuğu/başlık bölgesine (y<60)
        // düşen veya dejenere (çok küçük) ölçümler boş bir vurgu halkası çizdirmesin;
        // bu durumda tam karartma + kart gösterilir (halka yok).
        if (rect && rect.height >= 18 && rect.width >= 24 && rect.y >= 60) {
          if (active) setTargetRect(rect);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 160));
      }
    };
    const timer = setTimeout(() => { void reveal(); }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [pathname, step?.id, step?.targetId, targets]);

  if (!me || me.tutorialVersion !== 1 || !step) return null;

  const advance = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await completeStep({ stepId: step.id });
      if (step.route) router.push(step.route as never);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : (locale === 'tr' ? 'Rehber adımı kaydedilemedi.' : 'Could not save the guide step.'));
    } finally { setBusy(false); }
  };

  // Bu sayfadaki rehberin TAMAMINI bitirir (kalan tüm adımları tamamlar), yönlendirme yapmaz.
  const skipAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      for (const s of steps) {
        if (!completed.has(s.id)) await completeStep({ stepId: s.id });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : (locale === 'tr' ? 'Rehber kapatılamadı.' : 'Could not dismiss the guide.'));
    } finally { setBusy(false); }
  };

  const padded = targetRect ? {
    x: Math.max(6, targetRect.x - 6),
    y: Math.max(6, targetRect.y - 6),
    width: Math.min(screenWidth - 12, targetRect.width + 12),
    height: targetRect.height + 12,
  } : null;
  const cardAtTop = Boolean(padded && padded.y > screenHeight * 0.55);

  return <Modal visible transparent animationType="fade" statusBarTranslucent>
    <View style={styles.layer}>
      {padded ? <>
        <View style={[styles.scrim, { left: 0, top: 0, right: 0, height: padded.y }]} />
        <View style={[styles.scrim, { left: 0, top: padded.y, width: padded.x, height: padded.height }]} />
        <View style={[styles.scrim, { left: padded.x + padded.width, right: 0, top: padded.y, height: padded.height }]} />
        <View style={[styles.scrim, { left: 0, right: 0, top: padded.y + padded.height, bottom: 0 }]} />
        <View pointerEvents="none" style={[styles.focusRing, { left: padded.x, top: padded.y, width: padded.width, height: padded.height }]} />
      </> : <View style={[styles.scrim, StyleSheet.absoluteFill]} />}
      <View style={[styles.card, cardAtTop ? styles.cardTop : styles.cardBottom]}>
        <View style={styles.progressRow}><Text style={styles.eyebrow}>SARI SITE GUIDE</Text><Text style={styles.progress}>{index + 1}/{steps.length}</Text></View>
        <View style={styles.targetBadge}><Text style={styles.targetLabel}>◎ {step.targetLabel}</Text></View>
        <Text style={styles.title}>{step.title}</Text>
        <Text style={styles.body}>{step.body}</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={skipAll} style={styles.skip}><Text style={styles.skipText}>{locale === 'tr' ? 'REHBERİ GEÇ' : 'SKIP GUIDE'}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={advance} style={styles.next}>{busy ? <ActivityIndicator color={colors.ink} /> : <Text style={styles.nextText}>{index === steps.length - 1 ? t('guide.finish') : t('guide.next')}</Text>}</Pressable>
        </View>
        <Text style={styles.required}>{locale === 'tr' ? 'Rehber yalnızca ilk ziyarette gösterilir. “Rehberi Geç” ile tümünü kapatır, “İleri” ile tek tek gezersin.' : 'The guide appears only on the first visit. “Skip Guide” dismisses all of it; “Next” goes step by step.'}</Text>
      </View>
    </View>
  </Modal>;
}

function buildSteps(locale: 'tr' | 'en', me: ReturnType<typeof useMe>, pathname: string): GuideStep[] {
  const tr = locale === 'tr';
  const global: GuideStep[] = [
    { id: 'intro.welcome', title: tr ? 'Sarı Araba’a hoş geldin' : 'Welcome to Sarı Araba', body: tr ? 'Araç alıp satacak, ekspertiz yaptıracak, koleksiyon kuracak ve ileride kendi galerini yöneteceksin.' : 'Buy and sell vehicles, order inspections, build a collection, and eventually manage your own gallery.', targetLabel: tr ? 'OYUNUN AMACI' : 'GAME OBJECTIVE' },
    { id: 'intro.tabs', title: tr ? 'Alt menü ana kontrol alanın' : 'The bottom menu is your main control', body: tr ? 'Alttaki menüden Ana Sayfa, İlanlar, İlan Ver, Mesajlar ve Profil bölümlerine geçersin.' : 'Use the bottom menu to open Home, Listings, Sell, Messages, and Profile.', targetLabel: tr ? 'ALT MENÜ' : 'BOTTOM MENU', targetId: 'nav.tabs' },
    { id: 'intro.market', title: tr ? 'İlk aracını piyasadan bul' : 'Find your first vehicle', body: tr ? 'İlanlar sekmesine geçerek araçları incelemeye başlayalım.' : 'Let’s open the Listings tab and start browsing vehicles.', targetLabel: tr ? 'İLANLAR' : 'LISTINGS', targetId: 'tab.listings', route: '/listings' },
  ];
  const page = pageSteps(pathname, tr);
  const milestones: GuideStep[] = [];
  if ((me?.achievements?.length ?? 0) >= 1) milestones.push({ id: 'milestone.first_achievement', title: tr ? 'İlk başarımını kazandın' : 'You earned your first achievement', body: tr ? 'Başarımlar XP kazandırır. Seviye ve XP ekranında hangi işlemin ne kadar XP verdiğini ve son kazançlarını görebilirsin.' : 'Achievements grant XP. The Level & XP screen shows how much each action earns and your latest gains.', targetLabel: tr ? 'XP KAZANMA YOLLARI' : 'WAYS TO EARN XP', route: '/profile/level' });
  if ((me?.stats.purchaseCount ?? 0) >= 1) milestones.push({ id: 'milestone.first_vehicle', title: tr ? 'İlk aracın artık senin' : 'Your first vehicle is yours', body: tr ? 'Aracın envanterine taşındı. Buradan inceleyebilir, fotoğraf çekebilir veya ilan verebilirsin.' : 'It is now in your inventory. Inspect it, take photos, or list it for sale.', targetLabel: tr ? 'ENVANTER' : 'INVENTORY', targetId: pathname === '/profile' ? 'profile.inventory' : undefined, route: '/inventory' });
  if ((me?.level ?? 0) >= 10 && !me?.gallery) milestones.push({ id: 'milestone.gallery_unlock', title: tr ? 'Galeri kurma hakkın açıldı' : 'Gallery access unlocked', body: tr ? 'Seviye 10’a ulaştın. Kuruluş ücretini ödeyerek galerini oluşturabilirsin.' : 'You reached Level 10 and can now create your gallery.', targetLabel: tr ? 'GALERİ KUR' : 'CREATE GALLERY', route: '/gallery/manage' });
  if (me?.gallery) milestones.push({ id: 'milestone.gallery_vote', title: tr ? 'Haftanın Galerisi' : 'Gallery of the Week', body: tr ? 'Vitrininde araç varsa haftalık oylamaya katılabilirsin.' : 'Enter the weekly vote when your gallery has a showcase vehicle.', targetLabel: tr ? 'HAFTALIK OYLAMA' : 'WEEKLY VOTE', route: '/garage-contest' });
  return [...global, ...page, ...milestones];
}

function pageSteps(pathname: string, tr: boolean): GuideStep[] {
  const step = (id: string, targetId: string, trTitle: string, enTitle: string, trBody: string, enBody: string, trTarget: string, enTarget: string): GuideStep => ({ id, targetId, title: tr ? trTitle : enTitle, body: tr ? trBody : enBody, targetLabel: tr ? trTarget : enTarget });
  if (pathname === '/listings') return [
    step('page.listings.search', 'listings.search', 'İlanı hızlıca bul', 'Find a listing quickly', 'Marka, model, ilan numarası veya satıcı adıyla arama yapabilirsin.', 'Search by brand, model, listing number, or seller.', 'ARAMA', 'SEARCH'),
    step('page.listings.filter', 'listings.filter', 'Detaylı filtreleri kullan', 'Use detailed filters', 'Kategori, fiyat, yıl, konum ve teknik özelliklerle sonuçları daralt.', 'Narrow results by category, price, year, location, and specifications.', 'FİLTRE', 'FILTER'),
    step('page.listings.results', 'listings.results', 'İlan kartını aç', 'Open a listing card', 'Fiyat ve temel özellikleri karşılaştır; detay için bir karta dokun.', 'Compare price and key facts, then tap a card for details.', 'İLAN SONUÇLARI', 'LISTING RESULTS'),
  ];
  if (pathname.startsWith('/listing/')) return [step('page.listing.actions', 'listing.actions', 'Satın almadan önce kontrol et', 'Check before buying', 'Ekspertiz, güvenli hazır mesaj ve satın alma adımları burada. Önce durum raporunu değerlendir.', 'Inspection, safe preset messages, and purchase actions are here. Review the condition report first.', 'İŞLEM DÜĞMELERİ', 'ACTION BUTTONS')];
  if (pathname === '/create') return [
    step('page.create.vehicle', 'create.vehicle', 'Satacağın aracı seç', 'Choose the vehicle to sell', 'Yalnızca sana ait ve başka aktif işlemde olmayan araçlar görünür.', 'Only vehicles you own and that are not in another active process appear here.', 'ARAÇ SEÇİMİ', 'VEHICLE PICKER'),
    step('page.create.photos', 'create.photos', 'İlan fotoğraflarını hazırla', 'Prepare listing photos', '3D stüdyoda farklı açılardan en az bir, en fazla dört fotoğraf çek.', 'Capture between one and four photos from different angles in the 3D studio.', 'FOTOĞRAF STÜDYOSU', 'PHOTO STUDIO'),
    step('page.create.publish', 'create.publish', 'Beyanını kontrol edip yayınla', 'Review and publish', 'Fiyat, açıklama ve kondisyon beyanı tamamlanınca ilanı buradan yayınlarsın.', 'Publish here after completing price, description, and condition declaration.', 'YAYINLA', 'PUBLISH'),
  ];
  if (pathname === '/messages') return [step('page.messages.sections', 'messages.sections', 'Mesaj ve teklifleri ayır', 'Separate messages and offers', 'Hazır mesaj konuşmalarıyla fiyat tekliflerini bu iki sekmeden yönetirsin.', 'Manage preset-message conversations and price offers from these tabs.', 'İŞLEM MERKEZİ', 'TRANSACTION CENTER')];
  if (pathname === '/profile') return [
    step('page.profile.level', 'profile.level', 'Seviye ve XP ilerlemen', 'Your level and XP progress', 'Başarımlar ve işlemler XP kazandırır; yeni galeri özellikleri seviyelerle açılır.', 'Achievements and transactions grant XP; gallery features unlock with levels.', 'SEVİYE KARTI', 'LEVEL CARD'),
    step('page.profile.inventory', 'profile.inventory', 'Araçların burada', 'Your vehicles are here', 'Envanterden araç detayına, fotoğraf stüdyosuna ve ilan verme akışına geçebilirsin.', 'Open vehicle details, photo studio, and listing flow from inventory.', 'VARLIKLARIM', 'MY ASSETS'),
  ];
  if (pathname === '/profile/level') return [
    step('page.profile.level.xp', 'profile.level.xpSources', 'XP kaynaklarını öğren', 'Learn XP sources', 'Başarım, alım, satış ve ekspertiz işlemlerinin XP karşılıklarını burada görebilirsin.', 'See the XP earned from achievements, purchases, sales, and inspections here.', 'XP KAZANMA YOLLARI', 'WAYS TO EARN XP'),
  ];
  if (pathname === '/inventory') return [step('page.inventory.vehicles', 'inventory.vehicles', 'Garajını yönet', 'Manage your garage', 'Aracın detayını aç veya aktif ilanda değilse doğrudan ilan verme akışına geç.', 'Open a vehicle or start a listing when it is not already active.', 'ARAÇ KARTLARI', 'VEHICLE CARDS')];
  if (pathname === '/profile/edit') return [
    step('page.profile.edit.language', 'profile.edit.language', 'Uygulama dilini belirle', 'Set the app language', 'Türkçe ve mevcut İngilizce arayüz arasında buradan geçiş yapabilirsin.', 'Switch between Turkish and the available English interface here.', 'DİL SEÇİMİ', 'LANGUAGE'),
    step('page.profile.edit.save', 'profile.edit.save', 'Değişiklikleri kaydet', 'Save your changes', 'Profil ve dil seçimlerini bu düğmeyle hesabına kaydedersin.', 'Save profile and language choices to your account with this button.', 'KAYDET', 'SAVE'),
  ];
  if (pathname === '/buy-request/new') return [
    step('page.buy.request.criteria', 'buy-request.criteria', 'Aradığın aracı tanımla', 'Describe the vehicle you want', 'Marka ve model seç; ardından yıl, kilometre ve bütçe sınırlarını ekle.', 'Choose brand and model, then add year, mileage, and budget limits.', 'ARAÇ KRİTERİ', 'VEHICLE CRITERIA'),
    step('page.buy.request.preview', 'buy-request.preview', 'Talebi önizle', 'Preview the request', 'Diğer oyuncuların göreceği talep kartını yayınlamadan önce kontrol et.', 'Review the request card other players will see before publishing.', 'ÖNİZLEME', 'PREVIEW'),
    step('page.buy.request.publish', 'buy-request.publish', 'Talebi yayınla', 'Publish the request', 'Bütçe zorunludur; yayınlanan talep galeri alım listesinde görünür.', 'A budget is required; the published request appears in gallery wanted listings.', 'YAYINLA', 'PUBLISH'),
  ];
  if (/^\/review\/[^/]+$/.test(pathname)) return [
    step('page.review.rating', 'review.rating', 'İşlemi yıldızla puanla', 'Rate the transaction', 'Verdiğin yıldız karşı tarafın pazar itibarına doğrudan etki eder.', 'Your star rating directly affects the other party’s market reputation.', 'YILDIZ PUANI', 'STAR RATING'),
    step('page.review.tags', 'review.tags', 'Deneyimi etiketle', 'Add experience tags', 'En fazla üç doğrulanmış işlem etiketi seçebilirsin.', 'Choose up to three verified transaction tags.', 'İŞLEM ETİKETLERİ', 'TRANSACTION TAGS'),
    step('page.review.submit', 'review.submit', 'Değerlendirmeyi gönder', 'Submit the review', 'Her işlem için yalnızca bir değerlendirme gönderebilirsin.', 'You can submit only one review per transaction.', 'GÖNDER', 'SUBMIT'),
  ];
  if (pathname === '/garage-contest') return [
    step('page.contest.rules', 'contest.rules', 'Kuralları önce incele', 'Review the rules first', 'Katılım, oy hakkı, sıralama ve sanal ödül koşulları burada açıklanır.', 'Participation, voting, ranking, and virtual reward conditions are explained here.', 'OYLAMA KURALLARI', 'VOTING RULES'),
    step('page.contest.vote', 'contest.vote', 'Haftalık oyunu kullan', 'Cast your weekly vote', 'Seviye 5’ten sonra başka bir galeriye haftada bir oy verebilirsin.', 'At Level 5, you can vote for another gallery once per week.', 'CANLI SIRALAMA', 'LIVE RANKING'),
  ];
  const routeKey = pathname
    .replace(/^\/listing\/[^/]+$/, '/listing/:id')
    .replace(/^\/vehicle\/[^/]+$/, '/vehicle/:id')
    .replace(/^\/inspection\/[^/]+$/, '/inspection/:id')
    .replace(/^\/purchase\/[^/]+$/, '/purchase/:id')
    .replace(/^\/conversation\/[^/]+$/, '/conversation/:id')
    .replace(/^\/offer\/[^/]+$/, '/offer/:id')
    .replace(/^\/price-alert\/[^/]+$/, '/price-alert/:id')
    .replace(/^\/gallery\/[^/]+$/, '/gallery/:id')
    .replace(/^\/player\/[^/]+$/, '/player/:id')
    .replace(/^\/review\/[^/]+$/, '/review/:id');
  const pages: Record<string, [string, string, string, string]> = {
    '/': ['Ana sayfa', 'Home', 'Piyasa özeti, günlük ödül, hızlı bağlantılar ve öne çıkan araçlar burada birleşir.', 'Market summary, daily reward, shortcuts, and featured vehicles come together here.'],
    '/search': ['Vasıta araması', 'Vehicle search', 'Marka, model, konum veya ilan numarasıyla vasıta ilanlarını bulabilirsin.', 'Find vehicle listings by brand, model, location, or listing number.'],
    '/watchlist': ['Takip listesi', 'Watchlist', 'Favoriye aldığın ilanları ve hedef fiyat alarmlarını buradan izlersin.', 'Track favorite listings and target-price alerts here.'],
    '/rewards': ['Günlük ödüller', 'Daily rewards', 'Giriş serini koruyarak günlük oyun içi ödülünü buradan alırsın.', 'Maintain your login streak and claim your daily in-game reward here.'],
    '/missions': ['Haftalık görevler', 'Weekly missions', 'Piyasa işlemleriyle ilerleyen görevlerin durumunu ve alınabilir XP ödüllerini görürsün.', 'Review mission progress and claimable XP earned through market activity.'],
    '/notifications': ['Bildirim merkezi', 'Notification center', 'Teklif, mesaj, fiyat düşüşü, başarım ve galeri gelişmeleri burada toplanır.', 'Offers, messages, price drops, achievements, and gallery updates appear here.'],
    '/activity': ['Canlı piyasa akışı', 'Live market activity', 'Gerçekleşen alım, satış ve yeni ilan hareketlerini zaman sırasıyla izlersin.', 'Follow purchases, sales, and new listing activity in chronological order.'],
    '/vehicle/:id': ['Araç kimliği', 'Vehicle identity', 'Sahiplik geçmişi, teknik bilgiler ve bu araca özel işlemler burada doğrulanır.', 'Ownership history, specifications, and vehicle-specific actions are verified here.'],
    '/inspection/:id': ['Durum raporu', 'Condition report', 'Satıcı beyanından bağımsız gerçek kondisyonu ücret ve kapsamı görerek açarsın.', 'Unlock condition details independently from the seller declaration after reviewing cost and scope.'],
    '/purchase/:id': ['Satın alma onayı', 'Purchase confirmation', 'Fiyatı, bakiyeni ve araç durumunu son kez kontrol ederek güvenli devri tamamlarsın.', 'Review price, balance, and vehicle condition before completing the transfer.'],
    '/conversation/:id': ['Güvenli mesajlaşma', 'Safe messaging', 'Serbest metin yerine onaylı hazır cümleler ve kayıtlı fiyat teklifleri kullanılır.', 'Use approved preset messages and recorded price offers instead of free text.'],
    '/offer/:id': ['Teklif detayı', 'Offer details', 'Teklif geçmişini inceleyebilir, rolüne göre kabul, ret veya karşı teklif verebilirsin.', 'Review offer history and accept, reject, or counter according to your role.'],
    '/price-alert/:id': ['Fiyat alarmı', 'Price alert', 'İlan fiyatı belirlediğin hedefe indiğinde bildirim almak için alarm kurarsın.', 'Set a target and receive a notification when the listing price reaches it.'],
    '/my-listings': ['İlan yönetimi', 'Listing management', 'Aktif ilanlarının fiyatını, görünürlüğünü ve yayından kaldırma işlemini buradan yönetirsin.', 'Manage price, visibility, and removal for your active listings.'],
    '/promote-listing': ['İlanı öne çıkar', 'Promote listing', 'Günlük hakkını kullanarak seçtiğin ilanı sınırlı süre üst sıralara taşırsın.', 'Use your daily allowance to move a listing higher for a limited time.'],
    '/galleries': ['Galeri keşfi', 'Gallery discovery', 'Oyuncu galerilerini güven, vitrin ve satış geçmişine göre keşfedebilirsin.', 'Discover player galleries by trust, showcase, and sales history.'],
    '/gallery/:id': ['Galeri profili', 'Gallery profile', 'Vitrin araçları, güven puanı, aktif ilanlar ve galeri kimliği burada görünür.', 'View showcase vehicles, trust score, active listings, and gallery identity.'],
    '/gallery/manage': ['Galeri yönetimi', 'Gallery management', 'Galeri kimliğini, temasını, vitrini ve ilerleme avantajlarını buradan düzenlersin.', 'Manage gallery identity, theme, showcase, and progression benefits.'],
    '/gallery/dashboard': ['Galeri kontrol merkezi', 'Gallery dashboard', 'Stok, güven, konsinye ve satış performansını tek merkezden takip edersin.', 'Monitor stock, trust, consignment, and sales performance in one place.'],
    '/gallery/deals': ['Galeri anlaşmaları', 'Gallery deals', 'Doğrudan alım ve konsinye tekliflerini koşullarıyla birlikte yönetirsin.', 'Manage direct-purchase and consignment offers with their terms.'],
    '/gallery/sell': ['Galeriye araç sat', 'Sell to a gallery', 'Aracın için galeri alım veya konsinye teklifi başlatabilirsin.', 'Start a gallery purchase or consignment request for your vehicle.'],
    '/buy-requests': ['Aranan araçlar', 'Wanted vehicles', 'Galerilerin yayınladığı araç alım kriterlerini ve açık talepleri görürsün.', 'Review galleries’ vehicle criteria and active wanted requests.'],
    '/collections': ['Koleksiyonlar', 'Collections', 'Nadir araç serilerini ve koleksiyon ilerlemeni burada takip edersin.', 'Track rare vehicle series and collection progress here.'],
    '/players': ['Oyuncu rehberi', 'Player directory', 'Diğer oyuncuları keşfeder, profillerine gidip takip edebilir veya galerilerini görebilirsin.', 'Discover other players, open their profiles to follow, or view their galleries.'],
    '/my-reports': ['Şikâyetlerim', 'My reports', 'Gönderdiğin şikâyetlerin durumunu ve moderasyon sonucunu (giderilen durum / gerekçe) buradan görürsün.', 'Track the status and moderation outcome of the reports you filed.'],
    '/blocked': ['Engellenenler', 'Blocked players', 'Engellediğin oyuncuları görür ve dilediğinde engeli kaldırabilirsin; içerikleri iki yönlü gizlenir.', 'See players you blocked and unblock them anytime; their content is hidden both ways.'],
    '/player/:id': ['Oyuncu profili', 'Player profile', 'Satıcının itibarını, satış geçmişini ve galerisini inceleyebilir; gerekirse engelleyebilirsin.', 'Review seller reputation, sales history, and gallery, or block the player when needed.'],
    '/reviews': ['İşlem değerlendirmeleri', 'Transaction reviews', 'Tamamlanan alış ve satışlardan doğan değerlendirme haklarını burada görürsün.', 'View review opportunities created by completed purchases and sales.'],
    '/profile/level': ['Seviye ayrıntıları', 'Level details', 'XP geçmişini, açılan profil çerçevelerini ve sonraki seviye hedefini görürsün.', 'Review XP history, unlocked profile frames, and the next level target.'],
    '/profile/showcase': ['Vitrin seçimi', 'Showcase selection', 'Sahip olduğun araçlardan profil ve galeri vitrininde görünecekleri seçersin.', 'Choose owned vehicles to display in your profile and gallery showcase.'],
  };
  const page = pages[routeKey];
  return page ? [{ id: `page.intro.${routeKey.replace(/[^a-z0-9]+/gi, '.')}`, title: tr ? page[0] : page[1], body: tr ? page[2] : page[3], targetLabel: tr ? 'SAYFA REHBERİ' : 'PAGE GUIDE' }] : [];
}

const styles = StyleSheet.create({
  layer: { flex: 1 },
  scrim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.76)' },
  focusRing: { position: 'absolute', borderWidth: 3, borderRadius: 10, borderColor: colors.primary, backgroundColor: 'transparent' },
  card: { position: 'absolute', left: spacing.lg, right: spacing.lg, padding: spacing.xl, borderTopWidth: 4, borderTopColor: colors.primary, backgroundColor: colors.surface },
  cardTop: { top: 42 }, cardBottom: { bottom: 28 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' }, eyebrow: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 1 }, progress: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  targetBadge: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 5, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' }, targetLabel: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: spacing.md }, body: { color: colors.text, fontSize: 11, lineHeight: 18, marginTop: spacing.sm },
  error: { color: colors.danger, fontSize: 9, lineHeight: 14, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }, skip: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }, skipText: { color: colors.muted, fontSize: 8, fontWeight: '900' }, next: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }, nextText: { color: colors.ink, fontSize: 10, fontWeight: '900' }, required: { color: colors.subtle, fontSize: 7, textAlign: 'center', marginTop: spacing.md },
});
