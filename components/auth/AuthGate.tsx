import { ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Authenticated, AuthLoading, Unauthenticated, useQuery, useMutation } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';

import { api } from '@/convex/_generated/api';
import { colors, spacing } from '@/constants/theme';
import { PlayerSync } from '@/components/auth/PlayerSync';

// Uygulamanın kök kapısı: yükleniyor / girişsiz / girişli durumlarını yönetir.
export function AuthGate({ children }: { children: ReactNode }) {
  return (
    <>
      <AuthLoading>
        <Splash label="Oturum kontrol ediliyor…" />
      </AuthLoading>
      <Unauthenticated>
        <SignInScreen />
      </Unauthenticated>
      <Authenticated>
        <ProfileGate>{children}</ProfileGate>
      </Authenticated>
    </>
  );
}

function Splash({ label }: { label: string }) {
  return (
    <View style={styles.splash}>
      <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
      <ActivityIndicator color={colors.brandBlue} style={{ marginTop: spacing.lg }} />
      <Text style={styles.splashLabel}>{label}</Text>
    </View>
  );
}

// Girişten sonra oyuncu profili yoksa oluşturma adımını gösterir.
function ProfileGate({ children }: { children: ReactNode }) {
  const me = useQuery(api.players.me);
  if (me === undefined) return <Splash label="Profil yükleniyor…" />;
  if (me === null) return <OnboardingScreen />;
  return (
    <>
      <PlayerSync />
      {children}
    </>
  );
}

function SignInScreen() {
  const { signIn } = useAuthActions();
  const [flow, setFlow] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (!email.trim() || password.length < 6) {
      setError('Geçerli bir e-posta ve en az 6 karakterli şifre girin.');
      return;
    }
    setBusy(true);
    try {
      await signIn('password', { email: email.trim(), password, flow });
    } catch (e) {
      setError(flow === 'signIn' ? 'Giriş başarısız. Bilgileri kontrol edin.' : 'Kayıt başarısız. Bu e-posta kullanımda olabilir.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.authScreen}>
      <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
      <Text style={styles.authTitle}>Sarı Site Online</Text>
      <Text style={styles.authSubtitle}>{flow === 'signIn' ? 'Hesabına giriş yap' : 'Yeni hesap oluştur'}</Text>

      <View style={styles.field}>
        <Text style={styles.label}>E-POSTA</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="ornek@eposta.com"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>ŞİFRE</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>{flow === 'signIn' ? 'GİRİŞ YAP' : 'KAYIT OL'}</Text>}
      </Pressable>

      <Pressable onPress={() => { setFlow(flow === 'signIn' ? 'signUp' : 'signIn'); setError(null); }}>
        <Text style={styles.switchText}>
          {flow === 'signIn' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
        </Text>
      </Pressable>
    </View>
  );
}

function OnboardingScreen() {
  const ensureProfile = useMutation(api.players.ensureProfile);
  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Görünen ad en az 2 karakter olmalıdır.');
      return;
    }
    setBusy(true);
    try {
      await ensureProfile({ displayName: displayName.trim(), city: city.trim() || undefined });
    } catch (e) {
      setError('Profil oluşturulamadı, tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.authScreen}>
      <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
      <Text style={styles.authTitle}>Galerini Kur</Text>
      <Text style={styles.authSubtitle}>Piyasada görünecek bilgiler</Text>

      <View style={styles.field}>
        <Text style={styles.label}>GÖRÜNEN AD / GALERİ ADI</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Örn. TK Motors" placeholderTextColor={colors.subtle} style={styles.input} />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>ŞEHİR</Text>
        <TextInput value={city} onChangeText={setCity} placeholder="İstanbul" placeholderTextColor={colors.subtle} style={styles.input} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>BAŞLA</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  splashLabel: { marginTop: spacing.md, color: colors.muted, fontSize: 12 },
  authScreen: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, backgroundColor: colors.background },
  logoMark: { width: 60, height: 60, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.primaryDark },
  logoText: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  authTitle: { marginTop: spacing.lg, textAlign: 'center', color: colors.ink, fontSize: 20, fontWeight: '900' },
  authSubtitle: { marginTop: spacing.xs, marginBottom: spacing.xl, textAlign: 'center', color: colors.muted, fontSize: 12 },
  field: { marginBottom: spacing.md },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 0.6, marginBottom: spacing.xs },
  input: { height: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 14 },
  error: { color: colors.danger, fontSize: 12, marginBottom: spacing.md },
  primaryButton: { height: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginTop: spacing.sm },
  buttonDisabled: { opacity: 0.6 },
  primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  switchText: { marginTop: spacing.lg, textAlign: 'center', color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
});
