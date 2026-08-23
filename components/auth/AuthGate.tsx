import { ReactNode, useState, useEffect, useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Animated } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Authenticated, AuthLoading, Unauthenticated, useConvex } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';

import { api } from '@/convex/_generated/api';
import { colors, spacing } from '@/constants/theme';
import { PlayerSync } from '@/components/auth/PlayerSync';
import { useEnsureProfileMutation, useMe } from '@/hooks/api';
import { useLocale } from '@/providers/LocaleProvider';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandHeaderLogo } from '@/components/ui/BrandMark';
import { MIN_PASSWORD_LENGTH, passwordPolicyError } from '@/shared/passwordPolicy';
import { normalizeUsername, usernamePolicyError } from '@/shared/usernamePolicy';
import { useRestoreAccountMutation } from '@/hooks/api';
import { ForgotPasswordScreen, RecoveryCodeGate } from '@/components/auth/RecoveryCode';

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
      <BrandHeaderLogo height={64} style={styles.brandLogo} />
      <Text style={styles.authTitle}>Sarı Araba</Text>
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
      <ActivityIndicator color={colors.brandBlue} size="large" style={{ marginTop: spacing.xl * 2 }} />
      <Text style={styles.splashLabel}>{label}</Text>
    </View>
  );
}

// Girişten sonra oyuncu profili yoksa oluşturma adımını gösterir.
function ProfileGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  if (me === undefined) return <Splash label="Profil yükleniyor…" />;
  // Profilini henüz oluşturmayan kullanıcı da onay vermeden önce yasal metinleri okuyabilmeli.
  if (pathname === '/legal') return <>{children}</>;
  if (me === null) return <OnboardingScreen />;
  if (me.deletionRequestedAt) return <RestoreAccountScreen player={me} />;
  // Kurtarma kodu olmayan oyuncuya kod üretilir ve onaylatılır: e-posta
  // sağlayıcısı olmadığı için şifresini unutanın tek dönüş yolu budur.
  return (
    <RecoveryCodeGate>
      <PlayerSync>{children}</PlayerSync>
    </RecoveryCodeGate>
  );
}

function SignInScreen() {
  const { signIn } = useAuthActions();
  const convex = useConvex();
  const [forgotOpen, setForgotOpen] = useState(false);
  const [flow, setFlow] = useState<'signIn' | 'signUp'>('signIn');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const identifier = normalizeUsername(username);
    const usernameError = usernamePolicyError(identifier);
    if (usernameError) { setError(usernameError); return; }
    if (flow === 'signUp') {
      const policyError = passwordPolicyError(password);
      if (policyError) { setError(policyError); return; }
    }
    if (flow === 'signUp' && password !== confirmPassword) {
      setError('Şifreler eşleşmiyor. İki alana da aynı şifreyi gir.');
      return;
    }
    setBusy(true);
    try {
      if (flow === 'signUp') {
        const availability = await convex.mutation(api.authAvailability.isUsernameAvailable, {
          username: identifier,
        });
        if (!availability.ok) {
          setError(availability.error);
          return;
        }
        if (!availability.available) {
          setError('Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seç.');
          return;
        }
      }
      await signIn('password', { username: identifier, password, flow });
    } catch {
      setError(flow === 'signIn' ? 'Giriş başarısız. Kullanıcı adını ve şifreni kontrol et.' : 'Kayıt başarısız. Bu kullanıcı adı alınmış olabilir.');
    } finally {
      setBusy(false);
    }
  };

  const signUp = flow === 'signUp';
  if (forgotOpen) return <ForgotPasswordScreen onBack={() => setForgotOpen(false)} />;
  return (
    <KeyboardAvoidingView style={styles.authFlex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.authScreenScroll} keyboardShouldPersistTaps="handled">
      <BrandHeaderLogo height={64} style={styles.brandLogo} />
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
          <Text style={styles.benefitItem}>• Gerçek piyasa: ilanları incele, teklif ver ve araç al-sat</Text>
          <Text style={styles.benefitItem}>• Seviye 10'da kendi galerini kur</Text>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>KULLANICI ADI</Text>
        <TextInput
          value={username}
          onChangeText={(value) => {
            setUsername(value.replace(/[^a-zA-Z0-9_]/g, '').toLocaleLowerCase('en-US'));
            setError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="ornek_kullanici"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>ŞİFRE</Text>
        <View style={styles.passwordFieldWrapper}>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!passwordVisible}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={`En az ${MIN_PASSWORD_LENGTH} karakter, harf ve rakam`}
            placeholderTextColor={colors.subtle}
            style={[styles.input, styles.passwordInput]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? 'Şifreyi gizle' : 'Şifreyi göster'}
            hitSlop={8}
            onPress={() => setPasswordVisible((visible) => !visible)}
            style={styles.passwordVisibilityButton}
          >
            <AppIcon name={passwordVisible ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
          </Pressable>
        </View>
      </View>
      {signUp ? (
        <View style={styles.field}>
          <Text style={styles.label}>ŞİFRE (TEKRAR)</Text>
          <View style={styles.passwordFieldWrapper}>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!confirmPasswordVisible}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Şifreyi tekrar gir"
              placeholderTextColor={colors.subtle}
              style={[styles.input, styles.passwordInput, confirmPassword.length > 0 && confirmPassword !== password && styles.inputError]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmPasswordVisible ? 'Tekrar şifresini gizle' : 'Tekrar şifresini göster'}
              hitSlop={8}
              onPress={() => setConfirmPasswordVisible((visible) => !visible)}
              style={styles.passwordVisibilityButton}
            >
              <AppIcon name={confirmPasswordVisible ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
            </Pressable>
          </View>
          {confirmPassword.length > 0 && confirmPassword !== password ? (
            <Text style={styles.fieldHint}>Şifreler eşleşmiyor</Text>
          ) : null}
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, signUp && styles.primaryButtonSignup, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={signUp ? colors.ink : colors.surface} /> : <Text style={[styles.primaryButtonText, signUp && styles.primaryButtonTextSignup]}>{signUp ? 'HESAP OLUŞTUR' : 'GİRİŞ YAP'}</Text>}
      </Pressable>

      <Pressable onPress={() => { setFlow(flow === 'signIn' ? 'signUp' : 'signIn'); setError(null); setConfirmPassword(''); setPasswordVisible(false); setConfirmPasswordVisible(false); }}>
        <Text style={styles.switchText}>
          {flow === 'signIn' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
        </Text>
      </Pressable>

      {flow === 'signIn' ? (
        <Pressable accessibilityRole="button" onPress={() => { setForgotOpen(true); setError(null); }}>
          <Text style={styles.forgotText}>Şifremi unuttum</Text>
        </Pressable>
      ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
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

// Kayıt sonrası: görünen ad + şehir + sözleşme onayları.
function OnboardingScreen() {
  const ensureProfile = useEnsureProfileMutation();
  const { locale } = useLocale();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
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
    if (!terms || !privacy) {
      setError('Devam etmek için kullanım koşulları ve gizlilik metnini onaylayın.');
      return;
    }
    setBusy(true);
    try {
      await ensureProfile({
        displayName: displayName.trim(),
        city: city.trim() || undefined,
        locale,
        termsAccepted: terms,
        privacyNoticeAcknowledged: privacy,
      });
    } catch {
      setError('Profil oluşturulamadı, tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.authScreenScroll} keyboardShouldPersistTaps="handled">
      <BrandHeaderLogo height={64} style={styles.brandLogo} />
      <Text style={styles.authTitle}>Profilini Oluştur</Text>
      <Text style={styles.authSubtitle}>Piyasada görünecek profil bilgilerin</Text>

      <View style={styles.field}>
        <Text style={styles.label}>GÖRÜNEN AD</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Örn. TK" placeholderTextColor={colors.subtle} style={styles.input} />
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

      {error ? (
        <View style={{ marginBottom: spacing.md }}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      <Pressable onPress={submit} disabled={busy} style={[styles.primaryButton, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>BAŞLA</Text>}
      </Pressable>
    </ScrollView>
  );
}

function RestoreAccountScreen({ player }: { player: any }) {
  const restoreAccount = useRestoreAccountMutation();
  const { signOut } = useAuthActions();
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (confirmText !== 'ONAYLIYORUM') return;
    setBusy(true);
    setError(null);
    try {
      await restoreAccount({ confirm: 'ONAYLIYORUM' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Hesap kurtarılamadı, tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.authScreenScroll} keyboardShouldPersistTaps="handled">
      <BrandHeaderLogo height={64} style={styles.brandLogo} />
      <Text style={styles.authTitle}>Hesap Kurtarma</Text>
      <Text style={styles.authSubtitle}>Kapatılan hesabınızı açmaya çalışıyorsunuz</Text>
      
      <View style={{ marginBottom: spacing.xl, padding: spacing.md, borderWidth: 1, borderColor: colors.primaryDark, backgroundColor: '#FFFDF4', borderRadius: 8 }}>
        <Text style={{ color: colors.ink, fontSize: 11, fontWeight: '600', textAlign: 'center', lineHeight: 16 }}>
          Hesabınız kapalı. Kurtarma süresi {player.deletionDeadlineAt ? new Date(player.deletionDeadlineAt).toLocaleString('tr-TR') : 'talebinizden 30 gün sonra'} sona erer. Kurtarırsanız profil adınız, çerçeveniz, rozetiniz ve araçlarınız geri gelir; kapanmış ilanlar yeniden açılmaz. Devam etmek için "ONAYLIYORUM" yazın.
        </Text>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>ONAY METNİ</Text>
        <TextInput
          value={confirmText}
          onChangeText={setConfirmText}
          autoCapitalize="characters"
          placeholder="ONAYLIYORUM"
          placeholderTextColor={colors.subtle}
          style={[styles.input, { textAlign: 'center', fontWeight: '700' }]}
        />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={submit} disabled={busy || confirmText !== 'ONAYLIYORUM'} style={[styles.primaryButton, (busy || confirmText !== 'ONAYLIYORUM') && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>HESABIMI KURTAR</Text>}
      </Pressable>
      
      <Pressable onPress={() => signOut()} style={{ marginTop: spacing.xl }}>
        <Text style={styles.switchText}>Vazgeç ve Çıkış Yap</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  splashLabel: { marginTop: spacing.md, color: colors.muted, fontSize: 12 },
  authScreen: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, backgroundColor: colors.background },
  authFlex: { flex: 1, backgroundColor: colors.background },
  authScreenScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl, backgroundColor: colors.background },
  brandLogo: { alignSelf: 'center' },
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
  passwordFieldWrapper: { position: 'relative' },
  passwordInput: { width: '100%', paddingRight: 52 },
  passwordVisibilityButton: { position: 'absolute', top: 0, right: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  inputError: { borderColor: colors.danger },
  fieldHint: { color: colors.muted, fontSize: 9, marginTop: 4 },
  error: { color: colors.danger, fontSize: 12, marginBottom: spacing.md },
  primaryButton: { height: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginTop: spacing.sm },
  altButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brandBlue },
  altButtonText: { color: colors.brandBlue },
  buttonDisabled: { opacity: 0.6 },
  primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  forgotText: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: spacing.sm, textDecorationLine: 'underline' },
  switchText: { marginTop: spacing.lg, textAlign: 'center', color: colors.brandBlue, fontSize: 12, fontWeight: '700' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  checkboxOn: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  checkmark: { color: colors.surface, fontSize: 13, fontWeight: '900' },
  checkLabel: { flex: 1, color: colors.text, fontSize: 11, lineHeight: 15 },
  legalLink: { color: colors.brandBlue, fontWeight: '800', textDecorationLine: 'underline' },
});
