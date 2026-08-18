import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { useAdminMutations } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { SystemListingPhotoGenerator, SystemListingPhotoGeneratorHandle } from '@/components/admin/SystemListingPhotoGenerator';

type Kind = 'vehicle-sale';
const KINDS: { id: Kind; label: string; sub: string; mono: string; owner: string }[] = [
  { id: 'vehicle-sale', label: 'Vasıta (satılık)', sub: 'Sistem pazarına araç', mono: 'VA', owner: 'sistem' },
];

export default function GenerateScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const { generateRandomListings: generate } = useAdminMutations();
  const [kind, setKind] = useState<Kind>('vehicle-sale');
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const photoGeneratorRef = useRef<SystemListingPhotoGeneratorHandle>(null);

  if (role !== 'admin') {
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

        <View style={styles.countRow}>
          <Text style={styles.countLabel}>ADET</Text>
          <View style={styles.stepper}>
            <Pressable accessibilityLabel="Azalt" onPress={() => setCount((c) => Math.max(1, c - 1))} style={styles.stepBtn}><Text style={styles.stepText}>−</Text></Pressable>
            <Text style={styles.countValue}>{count}</Text>
            <Pressable accessibilityLabel="Artır" onPress={() => setCount((c) => Math.min(20, c + 1))} style={styles.stepBtn}><Text style={styles.stepText}>+</Text></Pressable>
          </View>
        </View>

        {message ? <View style={styles.banner}><Text style={styles.bannerText}>{message}</Text></View> : null}

        <SystemListingPhotoGenerator ref={photoGeneratorRef} />

        <Pressable accessibilityLabel="İlanları üret" disabled={busy} onPress={run} style={[styles.button, busy && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>{count} × {selected.label} ÜRET</Text>}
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
  button: { height: 52, marginTop: spacing.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.surface, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  deniedText: { color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
