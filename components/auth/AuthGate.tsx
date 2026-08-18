import { ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Authenticated, AuthLoading, Unauthenticated, useConvex } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';

import { api } from '@/convex/_generated/api';
import { colors, spacing } from '@/constants/theme';
import { PlayerSync } from '@/components/auth/PlayerSync';
import { useEnsureProfileMutation, useMe } from '@/hooks/api';
import { useLocale } from '@/providers/LocaleProvider';
import { LocationPicker } from '@/components/ui/LocationPicker';

// Uygulamanın kök kapısı: dil seçimi → oturum → profil → oyun.
export function AuthGate({ children }: { children: ReactNode }) {
  const { ready, hasChosenLanguage } = useLocale();

  if (!ready) return <Splash label="Yükleniyor…" />;
  if (!hasChosenLanguage) return <LanguageChoice />;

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

// Uygulama ilk açılışta dil sorar (LocaleProvider hasChosenLanguage ile hatırlar).
function LanguageChoice() {
  const { selectLocale } = useLocale();
  return (
    <View style={styles.authScreen}>
      <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
      <Text style={styles.authTitle}>Sarı Site Online</Text>
      <Text style={styles.authSubtitle}>Dil seçin · Choose your language</Text>
      <Pressable onPress={() => selectLocale('tr')} style={styles.primaryButton}>
        <Text style={styles.primaryButtonText}>TÜRKÇE</Text>
      </Pressable>
      <Pressable onPress={() => selectLocale('en')} style={[styles.primaryButton, styles.altButton]}>
        <Text style={[styles.primaryButtonText, styles.altButtonText]}>ENGLISH</Text>
      </Pressable>
    </View>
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
  const me = useMe();
  if (me === undefined) return <Splash label="Profil yükleniyor…" />;
  if (me === null) return <OnboardingScreen />;
  return <PlayerSync>{children}</PlayerSync>;
}

function SignInScreen() {
  const { signIn } = useAuthActions();
  const convex = useConvex();
  const [flow, setFlow] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const identifier = email.trim();
    if (!identifier || password.length < 6) {
      setError(flow === 'signIn'
        ? 'E-posta veya kullanıcı adını ve en az 6 karakterli şifreni gir.'
        : 'Geçerli bir e-posta ve en az 6 karakterli şifre girin.');
      return;
    }
    if (flow === 'signUp') {
      if (!identifier.includes('@')) { setError('Kayıt için geçerli bir e-posta gir.'); return; }
      if (password !== confirmPassword) { setError('Şifreler eşleşmiyor. İki alana da aynı şifreyi gir.'); return; }
    }
    setBusy(true);
    try {
      // Girişte kullanıcı adı da kabul edilir: e-posta değilse kullanıcı adını e-postaya çevir.
      let loginEmail = identifier;
      if (flow === 'signIn' && !identifier.includes('@')) {
        const resolved = await convex.query(api.players.emailForUsername, { username: identifier });
        if (!resolved) { setError('Bu kullanıcı adı bulunamadı. E-posta ile de deneyebilirsin.'); return; }
        loginEmail = resolved;
      }
      await signIn('password', { email: loginEmail, password, flow });
    } catch (e) {
      setError(flow === 'signIn' ? 'Giriş başarısız. Bilgileri kontrol edin.' : 'Kayıt başarısız. Bu e-posta kullanımda olabilir.');
    } finally {
      setBusy(false);
    }
  };

  const signUp = flow === 'signUp';
  return (
    <View style={styles.authScreen}>
      <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
      <Text style={[styles.authEyebrow, signUp && styles.authEyebrowSignup]}>
        {signUp ? 'YENİ HESAP' : 'GİRİŞ'}
      </Text>
      <Text style={styles.authTitle}>{signUp ? 'Aramıza katıl' : 'Tekrar hoş geldin'}</Text>
      <Text style={styles.authSubtitle}>
        {signUp ? 'Ücretsiz hesap oluştur, piyasaya başla' : 'Hesabına giriş yaparak devam et'}
      </Text>

      {signUp ? (
        <View style={styles.benefits}>
          <Text style={styles.benefitItem}>• Sıfırdan garajını büyüt, araç al-sat</Text>
          <Text style={styles.benefitItem}>• Gerçek piyasa: teklif ver, açık artırma</Text>
          <Text style={styles.benefitItem}>• Seviye 10'da kendi galerini kur</Text>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>{signUp ? 'E-POSTA' : 'E-POSTA VEYA KULLANICI ADI'}</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={signUp ? 'email-address' : 'default'}
          placeholder={signUp ? 'ornek@eposta.com' : 'ornek@eposta.com veya kullanıcı adı'}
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
          placeholder="En az 6 karakter"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
      </View>
      {signUp ? (
        <View style={styles.field}>
          <Text style={styles.label}>ŞİFRE (TEKRAR)</Text>
          <TextInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            placeholder="Şifreyi tekrar gir"
            placeholderTextColor={colors.subtle}
            style={[styles.input, confirmPassword.length > 0 && confirmPassword !== password && styles.inputError]}
          />
          {confirmPassword.length > 0 && confirmPassword !== password ? (
            <Text style={styles.fieldHint}>Şifreler eşleşmiyor</Text>
          ) : null}
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, signUp && styles.primaryButtonSignup, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={signUp ? colors.ink : colors.surface} /> : <Text style={[styles.primaryButtonText, signUp && styles.primaryButtonTextSignup]}>{signUp ? 'HESAP OLUŞTUR' : 'GİRİŞ YAP'}</Text>}
      </Pressable>

      <Pressable onPress={() => { setFlow(flow === 'signIn' ? 'signUp' : 'signIn'); setError(null); setConfirmPassword(''); }}>
        <Text style={styles.switchText}>
          {flow === 'signIn' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
        </Text>
      </Pressable>
    </View>
  );
}

function Checkbox({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityLabel="Onay kutusu" onPress={onToggle} style={styles.checkRow}>
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>{checked ? <Text style={styles.checkmark}>✓</Text> : null}</View>
      <Text style={styles.checkLabel}>{children}</Text>
    </Pressable>
  );
}

// Kayıt: görünen ad + şehir + sözleşme onayları. locale LocaleProvider'dan gelir.
function OnboardingScreen() {
  const ensureProfile = useEnsureProfileMutation();
  const { locale } = useLocale();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [city, setCity] = useState('');
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Görünen ad en az 2 karakter olmalıdır.');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) {
      setError('Kullanıcı adı 3-20 karakter olmalı; yalnızca harf, rakam ve alt çizgi (_).');
      return;
    }
    if (!terms || !privacy) {
      setError('Devam etmek için kullanım koşulları ve gizlilik metnini onaylayın.');
      return;
    }
    setBusy(true);
    try {
      await ensureProfile({
        displayName: displayName.trim(),
        username: username.trim(),
        city: city.trim() || undefined,
        locale,
        termsAccepted: terms,
        privacyNoticeAcknowledged: privacy,
      });
    } catch (e) {
      setError('Profil oluşturulamadı, tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.authScreenScroll} keyboardShouldPersistTaps="handled">
      <View style={styles.logoMark}><Text style={styles.logoText}>SS</Text></View>
      <Text style={styles.authTitle}>Profilini Oluştur</Text>
      <Text style={styles.authSubtitle}>Piyasada görünecek profil bilgilerin</Text>

      <View style={styles.field}>
        <Text style={styles.label}>GÖRÜNEN AD</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Örn. TK" placeholderTextColor={colors.subtle} style={styles.input} />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>KULLANICI ADI</Text>
        <TextInput
          value={username}
          onChangeText={(t) => setUsername(t.replace(/[^a-zA-Z0-9_]/g, '').toLocaleLowerCase('en-US'))}
          autoCapitalize="none"
          placeholder="ornek_kullanici"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
        <Text style={styles.fieldHint}>Profilinde @{username || 'kullaniciadi'} olarak görünür · 3-20 karakter, harf/rakam/alt çizgi.</Text>
      </View>
      <View style={styles.field}>
        <LocationPicker value={city} onChange={setCity} label="ŞEHİR" provinceOnly placeholder="İl seç" />
      </View>

      <Checkbox checked={terms} onToggle={() => setTerms((v) => !v)}>
        Kullanım koşullarını okudum ve kabul ediyorum.{' '}
        <Text accessibilityRole="link" style={styles.legalLink} onPress={() => router.push({ pathname: '/legal', params: { type: 'terms' } })}>Metni oku</Text>
      </Checkbox>
      <Checkbox checked={privacy} onToggle={() => setPrivacy((v) => !v)}>
        Gizlilik / KVKK aydınlatma metnini okudum.{' '}
        <Text accessibilityRole="link" style={styles.legalLink} onPress={() => router.push({ pathname: '/legal', params: { type: 'privacy' } })}>Metni oku</Text>
      </Checkbox>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>BAŞLA</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  splashLabel: { marginTop: spacing.md, color: colors.muted, fontSize: 12 },
  authScreen: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, backgroundColor: colors.background },
  authScreenScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl, backgroundColor: colors.background },
  logoMark: { width: 60, height: 60, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.primaryDark },
  logoText: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  authEyebrow: { marginTop: spacing.lg, textAlign: 'center', color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  authEyebrowSignup: { color: colors.primaryDark },
  authTitle: { marginTop: 4, textAlign: 'center', color: colors.ink, fontSize: 20, fontWeight: '900' },
  authSubtitle: { marginTop: spacing.xs, marginBottom: spacing.xl, textAlign: 'center', color: colors.muted, fontSize: 12 },
  benefits: { marginBottom: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: colors.primaryDark, backgroundColor: '#FFFDF4', gap: 6 },
  benefitItem: { color: colors.ink, fontSize: 11, fontWeight: '600' },
  primaryButtonSignup: { backgroundColor: colors.primary },
  primaryButtonTextSignup: { color: colors.ink },
  field: { marginBottom: spacing.md },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 0.6, marginBottom: spacing.xs },
  input: { height: 48, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 14 },
  inputError: { borderColor: colors.danger },
  fieldHint: { color: colors.muted, fontSize: 9, marginTop: 4 },
  error: { color: colors.danger, fontSize: 12, marginBottom: spacing.md },
  primaryButton: { height: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginTop: spacing.sm },
  altButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brandBlue },
  altButtonText: { color: colors.brandBlue },
  buttonDisabled: { opacity: 0.6 },
  primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  switchText: { marginTop: spacing.lg, textAlign: 'center', color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  checkboxOn: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  checkmark: { color: colors.surface, fontSize: 13, fontWeight: '900' },
  checkLabel: { flex: 1, color: colors.text, fontSize: 11, lineHeight: 15 },
  legalLink: { color: colors.brandBlue, fontWeight: '800', textDecorationLine: 'underline' },
});
