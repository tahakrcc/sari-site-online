import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useQuery } from 'convex/react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { usePlayerStore } from '@/store/player';
import { api } from '@/convex/_generated/api';
import { ModelPhotoGenerator, ModelPhotoGeneratorHandle } from '@/components/admin/ModelPhotoGenerator';

// Uygulama-içi admin: her katalog modelinin 3D'sinden 4 açı ilan fotoğrafı çeker ve modele
// kaydeder. Web admin'den ilan oluştururken bu fotoğraflar otomatik gelir.
export default function ModelPhotosScreen() {
  const router = useRouter();
  const role = usePlayerStore((state) => state.player.role);
  const models = useQuery(api.catalog.listForPhotos, {});
  const generatorRef = useRef<ModelPhotoGeneratorHandle>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  if (role === 'player') {
    return <View style={styles.screen}><MarketHeader title="Model Fotoğrafları" compact onBack={() => router.back()} /><View style={styles.denied}><Text style={styles.deniedText}>Bu ekran yalnızca admin hesapları içindir.</Text></View></View>;
  }

  const missing = (models ?? []).filter((m) => m.photoCount === 0).length;

  const run = async (all: boolean) => {
    if (busy) return;
    setBusy(true); setMessage(null);
    try {
      const res = all ? await generatorRef.current?.regenerateAll() : await generatorRef.current?.generateMissing();
      setMessage(res ? `${res.modelCount} modele ${res.photoCount} fotoğraf çekildi ✓` : 'Fotoğrafçı hazır değil.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Fotoğraf üretilemedi.');
    } finally { setBusy(false); }
  };

  const runForModel = async (id: string) => {
    if (busy) return;
    setBusy(true); setMessage(null);
    try {
      const res = await generatorRef.current?.generateForModel(id);
      setMessage(res ? `${res.modelCount} modele ${res.photoCount} fotoğraf çekildi ✓` : 'Fotoğrafçı hazır değil.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Fotoğraf üretilemedi.');
    } finally { setBusy(false); }
  };

  const selectedModel = models?.find((m) => m.id === selectedModelId);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Model Fotoğrafları" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>Her marka/modelin 3D modelinden 4 açıdan ilan fotoğrafı çeker ve modele kaydeder. Web admin panelinden ilan oluştururken bu fotoğraflar otomatik ilana eklenir.</Text>

        <View style={styles.statCard}>
          <Text style={styles.statLabel}>KATALOG</Text>
          <Text style={styles.statValue}>{models === undefined ? '…' : `${models.length} model`}</Text>
          <Text style={styles.statSub}>{models === undefined ? '' : `${missing} modelde foto eksik`}</Text>
        </View>

        <View style={{ marginBottom: spacing.xl }}>
          <Pressable onPress={() => setDropdownOpen(!dropdownOpen)} style={styles.dropdownToggle}>
            <Text style={styles.dropdownToggleText}>
              {selectedModel ? `${selectedModel.brand} ${selectedModel.model}` : 'Marka/Model Seç...'}
            </Text>
          </Pressable>
          {dropdownOpen && (
            <ScrollView style={styles.dropdownList} nestedScrollEnabled>
              {models?.map((m) => (
                <Pressable key={m.id} onPress={() => { setSelectedModelId(m.id); setDropdownOpen(false); }} style={styles.dropdownItem}>
                  <Text style={styles.dropdownItemText}>{m.brand} {m.model}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <Pressable disabled={busy || !selectedModelId} onPress={() => { if (selectedModelId) runForModel(selectedModelId); }} style={[styles.button, (busy || !selectedModelId) && styles.disabled, { marginTop: spacing.sm }]}>
            {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>Sadece Seçili Modeli Çek</Text>}
          </Pressable>
        </View>

        <Pressable accessibilityLabel="Eksik modellerin fotoğraflarını çek" disabled={busy || missing === 0} onPress={() => run(false)} style={[styles.button, (busy || missing === 0) && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>Eksik Modellerin Fotoğraflarını Çek ({missing})</Text>}
        </Pressable>
        <Pressable accessibilityLabel="Tüm modellerin fotoğraflarını yeniden çek" disabled={busy} onPress={() => run(true)} style={[styles.buttonAlt, busy && styles.disabled]}>
          <Text style={styles.buttonAltText}>Hepsini Yeniden Çek</Text>
        </Pressable>

        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Text style={styles.note}>Çekim sürerken ekranı kapatma; her model için 4 açı sırayla render edilip yüklenir.</Text>

        <ModelPhotoGenerator ref={generatorRef} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 16, marginBottom: spacing.lg },
  denied: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  deniedText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  statCard: { padding: spacing.lg, borderLeftWidth: 3, borderLeftColor: colors.primary, backgroundColor: colors.surface, marginBottom: spacing.lg },
  statLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  statValue: { color: colors.ink, fontSize: 20, fontWeight: '900', marginTop: 4 },
  statSub: { color: colors.muted, fontSize: 9, marginTop: 3 },
  button: { height: 50, borderRadius: 4, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.surface, fontSize: 12, fontWeight: '800' },
  buttonAlt: { height: 46, marginTop: spacing.sm, borderRadius: 4, borderWidth: 1, borderColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  buttonAltText: { color: colors.brandBlue, fontSize: 11, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  message: { color: colors.ink, fontSize: 11, fontWeight: '700', marginTop: spacing.lg },
  note: { color: colors.subtle, fontSize: 8, marginTop: spacing.sm, lineHeight: 13 },
  dropdownToggle: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 4 },
  dropdownToggleText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  dropdownList: { maxHeight: 200, borderWidth: 1, borderTopWidth: 0, borderColor: colors.border, backgroundColor: colors.surface, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  dropdownItem: { padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { color: colors.ink, fontSize: 12 },
});
