import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import * as Application from 'expo-application';
import { useConvex } from 'convex/react';

import { api } from '@/convex/_generated/api';
import config from '@/app.json';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { needsStoreUpdate } from '@/shared/mobileVersionPolicy';

export function MinimumVersionGate({ children }: { children: ReactNode }) {
  const target = useRef<View>(null);
  const convex = useConvex();
  const [policy, setPolicy] = useState<{ minIosVersion: string; minAndroidVersion: string } | null>(null);
  const [linkError, setLinkError] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
    let active = true;
    const refresh = () => {
      // A newly installed client may reach the previous backend for a moment.
      // Keep the game usable until its release policy endpoint is available.
      void convex.query(api.mobileReleasePolicy.current, {})
        .then(value => { if (active) setPolicy(value); })
        .catch(() => { if (active) setPolicy(null); });
    };
    refresh();
    const timer = setInterval(refresh, 5 * 60 * 1000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { active = false; clearInterval(timer); listener.remove(); };
  }, [convex]);
  const platform = Platform.OS;
  const minimum = platform === 'ios' ? policy?.minIosVersion : platform === 'android' ? policy?.minAndroidVersion : null;
  const required = minimum ? needsStoreUpdate(Application.nativeApplicationVersion, minimum) : false;
  const storeUrl = platform === 'ios' ? config.expo.ios.appStoreUrl : config.expo.android.playStoreUrl;

  return <View style={styles.root}>
    <BlurTargetView ref={target} style={styles.root} pointerEvents={required ? 'none' : 'auto'}>
      {children}
    </BlurTargetView>
    {required ? <View style={styles.overlay} accessibilityViewIsModal>
      <BlurView blurTarget={target} blurMethod="dimezisBlurView" intensity={85} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={styles.scrim} />
      <View style={styles.card}>
        <Text style={styles.eyebrow}>YENİ SÜRÜM HAZIR</Text>
        <Text style={styles.title}>Oyunu güncelle</Text>
        <Text style={styles.body}>Devam etmek için Sarı Araba’nın güncel sürümünü yükle. Mevcut sürüm: {Application.nativeApplicationVersion ?? '—'} · Gerekli sürüm: {minimum}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Mağazada güncellemeyi aç" onPress={() => {
          setLinkError(false);
          void Linking.openURL(storeUrl).catch(() => setLinkError(true));
        }} style={styles.button}>
          <Text style={styles.buttonText}>Güncelle</Text>
        </Pressable>
        {linkError ? <Text style={styles.error}>Mağaza açılamadı. İnternet bağlantını kontrol edip tekrar dene.</Text> : null}
      </View>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(4, 10, 15, 0.67)' },
  card: { width: '100%', maxWidth: 420, padding: 26, borderRadius: 20, backgroundColor: '#15232C', borderColor: '#F5C518', borderWidth: 1 },
  eyebrow: { color: '#F5C518', fontSize: 11, letterSpacing: 2, fontWeight: '800' },
  title: { color: '#FFFFFF', fontSize: 27, fontWeight: '800', marginTop: 10 },
  body: { color: '#D9E2E7', fontSize: 14, lineHeight: 22, marginTop: 12 },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5C518', borderRadius: 10, marginTop: 24 },
  buttonText: { color: '#111A20', fontWeight: '800', fontSize: 16 },
  error: { color: '#FFB9B9', marginTop: 12, fontSize: 12 },
});
