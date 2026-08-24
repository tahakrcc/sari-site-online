import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from 'convex/react';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useAdminMutations } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { SystemListingPhotoGenerator, SystemListingPhotoGeneratorHandle } from '@/components/admin/SystemListingPhotoGenerator';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';

type Kind = 'vehicle-sale';
const KINDS: { id: Kind; label: string; sub: string; mono: string; owner: string }[] = [
  { id: 'vehicle-sale', label: 'Vasıta (satılık)', sub: 'Sistem pazarına araç', mono: 'VA', owner: 'sistem' },
];

export default function GenerateScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const { generateRandomListings: generate, generateBulkListings, triggerReplenishment } = useAdminMutations();
  const [kind, setKind] = useState<Kind>('vehicle-sale');
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [bulkJobId, setBulkJobId] = useState<Id<'systemGenerationJobs'> | null>(null);
  const photoGeneratorRef = useRef<SystemListingPhotoGeneratorHandle>(null);
  const photographedJobRef = useRef<string | null>(null);
  const bulkStatus = useQuery(
    api.admin.bulkGenerationStatus,
    role !== 'player' ? (bulkJobId ? { jobId: bulkJobId } : {}) : 'skip',
  );
  const replenishStatus = useQuery(api.systemReplenishment.status, role !== 'player' ? {} : 'skip');

  useEffect(() => {
    if (!bulkStatus) return;
    if (bulkStatus.status === 'completed') {
      setBusy(false);
      setMessage(`Toplu üretim tamamlandı: ${bulkStatus.created} yeni, ${bulkStatus.skipped} mevcut slot atlandı.`);
      if (bulkJobId && photographedJobRef.current !== bulkStatus.jobId) {
        photographedJobRef.current = bulkStatus.jobId;
        void photoGeneratorRef.current?.generateMissing();
      }
      return;
    }
    setMessage(
      `Toplu üretim sürüyor: ${bulkStatus.created} ilan oluşturuldu, ${bulkStatus.processed} slot işlendi` +
      (bulkStatus.currentBrand ? ` · ${bulkStatus.currentBrand} ${bulkStatus.currentModel ?? ''} ${bulkStatus.currentYear ?? ''}` : ''),
    );
  }, [bulkJobId, bulkStatus]);

  if (role === 'player') {
    return <View style={styles.screen}><MarketHeader title="İlan Üret" compact onBack={() => router.back()} /><View style={styles.denied}><Text style={styles.deniedText}>Bu ekran yalnızca admin hesapları içindir.</Text></View></View>;
  }

  const run = async () => {
    setBusy(true); setMessage(null);
    try {
      const res = await generate({ kind, count });
      const photos = await photoGeneratorRef.current?.generateMissing();
      setMessage(`${res.created} ${KINDS.find((k) => k.id === kind)?.label} ilanı oluşturuldu.${photos?.listingCount ? ` ${photos.listingCount} sistem ilanına ${photos.photoCount} adet 3D fotoğraf çekildi.` : ''}`);
    }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Üretilemedi.'); }
    finally { setBusy(false); }
  };

  const selected = KINDS.find((k) => k.id === kind)!;

  return (
    <View style={styles.screen}>
      <MarketHeader title="Rastgele İlan Üret" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>Sistem tarafından rastgele satılık vasıta ilanı oluştur. İlanlar sistem pazarı hesabına eklenir ve oyuncular tarafından satın alınabilir.</Text>

        {KINDS.map((k) => (
          <Pressable key={k.id} accessibilityLabel={k.label} onPress={() => setKind(k.id)} style={[styles.card, kind === k.id && styles.cardActive]}>
            <View style={styles.mark}><Text style={styles.markText}>{k.mono}</Text></View>
            <View style={styles.copy}><Text style={styles.cardTitle}>{k.label}</Text><Text style={styles.cardSub}>{k.sub} · {k.owner} sahipli</Text></View>
            <View style={[styles.radio, kind === k.id && styles.radioOn]}>{kind === k.id ? <View style={styles.dot} /> : null}</View>
          </Pressable>
        ))}

        <Pressable onPress={() => setCount(c => c === -1 ? 5 : -1)} style={[styles.card, count === -1 && styles.cardActive, { marginTop: spacing.lg }]}>
          <View style={styles.mark}><Text style={styles.markText}>B</Text></View>
          <View style={styles.copy}>
            <Text style={styles.cardTitle}>Tüm Piyasayı Toplu Üret</Text>
            <Text style={styles.cardSub}>Katalogdaki tüm araçların girilen yıllarına göre (Corvette hariç her yıla 3 adet) yaklaşık 1302 ilan üretir.</Text>
          </View>
          <View style={[styles.radio, count === -1 && styles.radioOn]}>{count === -1 ? <View style={styles.dot} /> : null}</View>
        </Pressable>

        {count !== -1 && (
          <View style={styles.countRow}>
            <Text style={styles.countLabel}>ADET</Text>
            <View style={styles.stepper}>
              <Pressable accessibilityLabel="Azalt" onPress={() => setCount((c) => Math.max(1, c - 1))} style={styles.stepBtn}><Text style={styles.stepText}>−</Text></Pressable>
              <Text style={styles.countValue}>{count}</Text>
              <Pressable accessibilityLabel="Artır" onPress={() => setCount((c) => Math.min(20, c + 1))} style={styles.stepBtn}><Text style={styles.stepText}>+</Text></Pressable>
            </View>
          </View>
        )}

        {message ? <View style={styles.banner}><Text style={styles.bannerText}>{message}</Text></View> : null}

        <View style={styles.card}>
          <View style={styles.mark}><Text style={styles.markText}>İK</Text></View>
          <View style={styles.copy}>
            <Text style={styles.cardTitle}>Otomatik pazar ikmali</Text>
            <Text style={styles.cardSub}>
              {replenishStatus
                ? `${replenishStatus.status === 'running' ? 'Çalışıyor' : 'Hazır'} · toplam ${replenishStatus.totalReplacements} değişim · son tarama ${replenishStatus.processed} slot · ${replenishStatus.errors} hata`
                : 'Henüz ikmal taraması çalışmadı.'}
            </Text>
            {replenishStatus?.lastError ? <Text style={styles.errorText}>{replenishStatus.lastError}</Text> : null}
          </View>
          <Pressable accessibilityLabel="İkmali şimdi tara" onPress={() => void triggerReplenishment({})} style={styles.smallButton}>
            <Text style={styles.smallButtonText}>TARA</Text>
          </Pressable>
        </View>

        <SystemListingPhotoGenerator ref={photoGeneratorRef} />

        <Pressable accessibilityLabel="İlanları üret" disabled={busy} onPress={() => {
          if (count === -1) {
            setBusy(true); setMessage(null);
            const idempotencyKey = `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            generateBulkListings({ idempotencyKey, targetPerYear: 3, batchSize: 20 })
              .then((res) => {
                setBulkJobId(res.jobId);
                setMessage(res.reused ? 'Devam eden toplu üretim işi izleniyor.' : 'Toplu üretim kuyruğa alındı.');
              })
              .catch((e) => {
                setBusy(false);
                setMessage(e instanceof Error ? e.message : 'Üretilemedi.');
              });
          } else {
            run();
          }
        }} style={[styles.button, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>{count === -1 ? 'TOPLU PİYASA ÜRET' : `${count} × ${selected.label} ÜRET`}</Text>}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.md },
  card: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.sm },
  cardActive: { borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' },
  mark: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA' },
  markText: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  copy: { flex: 1, marginLeft: spacing.md },
  cardTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  cardSub: { color: colors.muted, fontSize: 8, marginTop: 3 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.brandBlue },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brandBlue },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  countLabel: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue },
  stepText: { color: colors.brandBlue, fontSize: 18, fontWeight: '900' },
  countValue: { color: colors.ink, fontSize: 15, fontWeight: '900', minWidth: 30, textAlign: 'center' },
  banner: { marginTop: spacing.lg, padding: spacing.md, borderWidth: 1, borderColor: '#A7D4C2', backgroundColor: colors.successSoft },
  bannerText: { color: colors.text, fontSize: 11 },
  errorText: { color: colors.danger, fontSize: 8, marginTop: 3 },
  smallButton: { borderWidth: 1, borderColor: colors.brandBlue, paddingHorizontal: 10, paddingVertical: 8 },
  smallButtonText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
  button: { height: 52, marginTop: spacing.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.surface, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  deniedText: { color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
