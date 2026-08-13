import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { usePlayerStore } from '@/store/player';
import { PlayerGallery } from '@/types/gallery';
import { formatPrice } from '@/data/mock';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { GalleryTiersPreview } from '@/components/gallery/GalleryTiersPreview';
import { getGalleryTier } from '@/components/3d/GalleryBuilding';

const themes: { value: PlayerGallery['theme']; label: string }[] = [{ value: 'official', label: 'Resmi' }, { value: 'midnight', label: 'Gece' }, { value: 'heritage', label: 'Miras' }];
const GALLERY_COST = 750_000;

export default function ManageGalleryScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const createGallery = useMutation(api.players.createGallery);
  const updateGallery = useMutation(api.players.updateGallery);
  const [name, setName] = useState(player.gallery?.name ?? `${player.displayName} Galeri`);
  const [description, setDescription] = useState(player.gallery?.description ?? 'Seçkin araçlar, doğrulanmış geçmiş ve güvenilir ticaret.');
  const [plateText, setPlateText] = useState(player.gallery?.plateText ?? '');
  const [theme, setTheme] = useState<PlayerGallery['theme']>(player.gallery?.theme ?? 'official');
  const [error, setError] = useState('');

  if (player.level < 8) return <View style={styles.screen}><MarketHeader title="Galeri Kur" compact onBack={() => router.back()} /><View style={styles.locked}><AppIcon name="lock" size={32} color={colors.subtle} /><Text style={styles.lockedTitle}>Galeri Seviye 8’de açılır</Text><Text style={styles.lockedText}>Oyun içi işlemlerle XP kazanarak galeri kurma hakkını açabilirsin.</Text></View></View>;

  const save = async () => {
    setError('');
    try {
      if (player.gallery) await updateGallery({ name, description, theme, plateText }); else await createGallery({ name, description, theme, plateText });
      router.replace(`/gallery/${player.id}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Galeri kaydedilemedi.'); }
  };

  return <View style={styles.screen}><MarketHeader title={player.gallery ? 'Galeriyi Düzenle' : 'Galeri Kur'} compact onBack={() => router.back()} /><ScrollView contentContainerStyle={styles.content}><View style={[styles.preview, theme === 'midnight' && styles.previewMidnight, theme === 'heritage' && styles.previewHeritage]}><View style={styles.logo}><Text style={styles.logoText}>SS</Text></View><Text style={styles.previewName}>{name || 'Galeri Adı'}</Text><Text style={styles.previewOwner}>{player.displayName} · Seviye {player.level}</Text></View><Text style={styles.label}>GALERİ ADI</Text><TextInput accessibilityLabel="Galeri adı" value={name} onChangeText={setName} maxLength={30} style={styles.input} /><Text style={styles.counter}>{name.length}/30</Text><Text style={styles.label}>PLAKA YAZISI (OPSİYONEL)</Text><TextInput accessibilityLabel="Plaka yazısı" value={plateText} onChangeText={setPlateText} maxLength={8} autoCapitalize="characters" style={styles.input} placeholder={name.substring(0, 8).toUpperCase() || "Örn: SPEED"} /><Text style={styles.counter}>{plateText.length}/8</Text><Text style={styles.label}>KISA AÇIKLAMA</Text><TextInput accessibilityLabel="Galeri açıklaması" value={description} onChangeText={setDescription} maxLength={120} multiline style={[styles.input, styles.description]} /><Text style={styles.counter}>{description.length}/120</Text><Text style={styles.label}>GALERİ TEMASI</Text><View style={styles.themes}>{themes.map((item) => <Pressable accessibilityLabel={`${item.label} galeri teması`} key={item.value} onPress={() => setTheme(item.value)} style={[styles.theme, theme === item.value && styles.themeActive]}><Text style={[styles.themeText, theme === item.value && styles.themeTextActive]}>{item.label}</Text></Pressable>)}</View>
  
  <GalleryTiersPreview currentTier={getGalleryTier(player.level)} />
  
  {!player.gallery ? <View style={styles.costCard}><View style={styles.costRow}><Text style={styles.costLabel}>GALERİ KURULUM ÜCRETİ</Text><Text style={styles.costValue}>{formatPrice(GALLERY_COST)}</Text></View><View style={styles.costRow}><Text style={styles.costMeta}>Mevcut bakiye</Text><Text style={styles.costMeta}>{formatPrice(player.balance)}</Text></View><View style={styles.costRow}><Text style={styles.costMeta}>İşlem sonrası</Text><Text style={[styles.costMeta, player.balance < GALLERY_COST && styles.costDanger]}>{formatPrice(Math.max(0, player.balance - GALLERY_COST))}</Text></View></View> : <Pressable accessibilityLabel="Vitrini düzenle" onPress={() => router.push('/profile/showcase')} style={styles.manageLink}><AppIcon name="car" size={18} color={colors.brandBlue} /><Text style={styles.manageLinkText}>Vitrin araçlarını yönet</Text><AppIcon name="right" size={14} color={colors.subtle} /></Pressable>}<View style={styles.notice}><AppIcon name="shield" size={18} color={colors.brandBlue} /><Text style={styles.noticeText}>Galeri prestij ve sosyal kimlik sağlar; kurulum bir kereliğine ücretlidir, ekonomik avantaj üretmez.</Text></View>{error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text></View> : null}<Pressable accessibilityLabel="Galeriyi kaydet" disabled={!player.gallery && player.balance < GALLERY_COST} onPress={save} style={[styles.button, !player.gallery && player.balance < GALLERY_COST && styles.buttonDisabled]}><Text style={styles.buttonText}>{player.gallery ? 'Değişiklikleri Kaydet' : !player.gallery && player.balance < GALLERY_COST ? 'Bakiye Yetersiz' : `${formatPrice(GALLERY_COST)} · Galeriyi Kur`}</Text></Pressable></ScrollView></View>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, paddingBottom: spacing.xxxl }, preview: { alignItems: 'center', padding: spacing.xxl, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.brandBlue }, previewMidnight: { backgroundColor: '#25202B' }, previewHeritage: { backgroundColor: '#5B4931' }, logo: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.ink }, logoText: { color: colors.primary, fontSize: 14, fontWeight: '900' }, previewName: { color: colors.surface, fontSize: 17, fontWeight: '900', marginTop: spacing.md }, previewOwner: { color: '#D7E3E9', fontSize: 8, marginTop: 4 }, label: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.7, marginTop: spacing.xl, marginBottom: 6 }, input: { height: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontSize: 11 }, description: { height: 86, paddingTop: spacing.md, textAlignVertical: 'top' }, counter: { color: colors.subtle, fontSize: 7, textAlign: 'right', marginTop: 3 }, themes: { flexDirection: 'row', gap: spacing.sm }, theme: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, themeActive: { borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' }, themeText: { color: colors.muted, fontSize: 9, fontWeight: '700' }, themeTextActive: { color: colors.brandBlue }, notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, noticeText: { flex: 1, color: colors.muted, fontSize: 8, lineHeight: 13 }, error: { marginTop: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }, errorText: { color: colors.danger, fontSize: 9 }, button: { height: 50, marginTop: spacing.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue }, buttonDisabled: { opacity: 0.45 }, buttonText: { color: colors.surface, fontSize: 11, fontWeight: '800' }, costCard: { marginTop: spacing.xl, padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface }, costRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }, costLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 }, costValue: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' }, costMeta: { color: colors.muted, fontSize: 9 }, costDanger: { color: colors.danger, fontWeight: '800' }, manageLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' }, manageLinkText: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: '800' }, locked: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl }, lockedTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: spacing.md }, lockedText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 5 } });
