import { useSafeRouter } from '@/lib/navigation';
import { ReactNode, useState, useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View, Animated } from 'react-native';
import { usePathname } from 'expo-router';
import { useConvexAuth, useConvexConnectionState } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';

import { api } from '@/convex/_generated/api';
import { colors, spacing } from '@/constants/theme';
import { PlayerSync } from '@/components/auth/PlayerSync';
import { useEnsureProfileMutation, useMe } from '@/hooks/api';
import { useLocale } from '@/providers/LocaleProvider';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandHeaderLogo } from '@/components/ui/BrandMark';
import { passwordPolicyError } from '@/shared/passwordPolicy';
import { PasswordRequirements } from '@/components/ui/PasswordRequirements';
import { normalizeUsername, usernamePolicyError } from '@/shared/usernamePolicy';
import { useRestoreAccountMutation } from '@/hooks/api';
import { ForgotPasswordScreen, RecoveryCodeGate } from '@/components/auth/RecoveryCode';
import * as SecureStore from 'expo-secure-store';
import { DailyWheelProvider } from '@/components/rewards/DailyWheelProvider';
import { obtainAuthVerification, obtainSignupVerification } from '@/lib/signupVerification';
import {
  AUTH_CONNECTION_MESSAGE,
  authChallengeRequired,
  authRetryAfterSeconds,
  authRetryRemainingSeconds,
  signinErrorMessage,
  signupErrorMessage,
  recoveryErrorMessage,
} from '@/lib/authMessages';
import {
  KeyboardSafeForm,
  type KeyboardSafeFormRef,
  useKeyboardSafeLayoutMetrics,
} from '@/components/ui/keyboard-safe-layout';
import { useNetworkStatus } from '@/providers/NetworkStatusProvider';
import { resolveAuthGateMode } from '@/lib/authGatePolicy';
import { resetPlayerStore } from '@/store/player';
import { useLoadTiming } from '@/hooks/useLoadTiming';

const SUSPENSION_NOTICE_KEY = 'sari-araba-account-suspension';
type SuspensionNotice = { permanent: boolean; bannedUntil?: number; reason: string };

function suspensionFromError(error: unknown): SuspensionNotice | null {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const match = message.match(/ACCOUNT_SUSPENDED\|([^|]+)\|([^\s\]]+)/);
  if (!match) return null;
  try {
    return {
      permanent: match[1] === 'permanent',
      bannedUntil: match[1] === 'permanent' ? undefined : Number(match[1]),
      reason: decodeURIComponent(match[2]) || 'Belirtilmedi',
    };
  } catch {
    return { permanent: match[1] === 'permanent', bannedUntil: Number(match[1]) || undefined, reason: 'Belirtilmedi' };
  }
}

// Uygulamanın kök kapısı: dil seçimi → oturum → profil → oyun.
export function AuthGate({ children }: { children: ReactNode }) {
  const { ready } = useLocale();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const connection = useConvexConnectionState();
  const { status: networkStatus } = useNetworkStatus();
  const wasAuthenticated = useRef(false);
  useLoadTiming('startup.auth', isLoading);

  if (isAuthenticated) wasAuthenticated.current = true;
  if (!isLoading && !isAuthenticated && connection.isWebSocketConnected && networkStatus !== 'offline') {
    wasAuthenticated.current = false;
  }

  const mode = resolveAuthGateMode({
    localeReady: ready,
    authLoading: isLoading,
    isAuthenticated,
    wasAuthenticated: wasAuthenticated.current,
    socketConnected: connection.isWebSocketConnected,
    networkStatus,
  });

  useEffect(() => {
    if (mode === 'unauthenticated') resetPlayerStore();
  }, [mode]);

  if (mode === 'locale-loading') return <Splash label="Yükleniyor…" />;
  if (mode === 'auth-loading') return <Splash label="Oturum kontrol ediliyor…" />;
  if (mode === 'offline-start') return <OfflineStart />;
  if (mode === 'unauthenticated') return <SignInScreen />;
  return <ProfileGate>{children}</ProfileGate>;
}

function OfflineStart() {
  return (
    <View style={styles.splash}>
      <View style={styles.offlineCard}>
        <AppIcon name="wifiOff" size={34} color={colors.brandBlue} />
        <Text style={styles.offlineTitle}>İnternet bağlantısı yok</Text>
        <Text style={styles.offlineText}>Bağlantın geri geldiğinde hesabın otomatik olarak açılacak.</Text>
      </View>
    </View>
  );
}

function Splash({ label }: { label: string }) {
  const { width } = useWindowDimensions();
  const pulse = useRef(new Animated.Value(0.9)).current;
  // Logo oranı ~3.2:1. Genişliği ekranın %72'siyle (en fazla 300px) sınırla ki
  // hiçbir cihazda ekran dışına taşmasın; yüksekliği orandan türet.
  const logoWidth = Math.min(width * 0.72, 300);
  const logoHeight = logoWidth / 3.2;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 850, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.9, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={styles.splash}>
      <View style={styles.splashInner}>
        <Animated.View style={{ opacity: pulse, transform: [{ scale: pulse }] }}>
          <BrandHeaderLogo height={logoHeight} style={{ width: logoWidth, height: logoHeight, marginLeft: 0 }} />
        </Animated.View>
        <ActivityIndicator color={colors.brandBlue} style={styles.splashSpinner} />
        <Text style={styles.splashLabel}>{label}</Text>
      </View>
    </View>
  );
}

// Girişten sonra oyuncu profili yoksa oluşturma adımını gösterir.
function ProfileGate({ children }: { children: ReactNode }) {
  const latestMe = useMe();
  useLoadTiming('startup.profile', latestMe === undefined);
  const lastLoadedMe = useRef<Exclude<typeof latestMe, undefined> | undefined>(undefined);
  if (latestMe !== undefined) lastLoadedMe.current = latestMe;
  const me = latestMe === undefined ? lastLoadedMe.current : latestMe;
  const pathname = usePathname();
  if (me === undefined) return <Splash label="Profil yükleniyor…" />;
  // Profilini henüz oluşturmayan kullanıcı da onay vermeden önce yasal metinleri okuyabilmeli.
  if (pathname === '/legal') return <>{children}</>;
  if (me === null) return <OnboardingScreen />;
  if (me.banPermanent || (me.bannedUntil && me.bannedUntil > Date.now())) return <BannedScreen player={me} />;
  if (me.deletionRequestedAt) return <RestoreAccountScreen player={me} />;
  // Kurtarma kodu olmayan oyuncuya kod üretilir ve onaylatılır: e-posta
  // sağlayıcısı olmadığı için şifresini unutanın tek dönüş yolu budur.
  return (
    <RecoveryCodeGate key={me.id}>
      <PlayerSync me={me}>
        <DailyWheelProvider>{children}</DailyWheelProvider>
      </PlayerSync>
    </RecoveryCodeGate>
  );
}

function SignInScreen() {
  const { signIn } = useAuthActions();
  const connection = useConvexConnectionState();
  const [forgotOpen, setForgotOpen] = useState(false);
  const [flow, setFlow] = useState<'signIn' | 'signUp'>('signIn');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
  const [suspensionNotice, setSuspensionNotice] = useState<SuspensionNotice | null>(null);
  const formRef = useRef<KeyboardSafeFormRef>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);
  const { compact } = useKeyboardSafeLayoutMetrics();
  const retryRemaining = authRetryRemainingSeconds(retryUntil, countdownNow);

  useEffect(() => {
    if (!error) return;
    requestAnimationFrame(() => formRef.current?.scrollToEnd({ animated: true }));
  }, [error]);

  useEffect(() => {
    SecureStore.getItemAsync(SUSPENSION_NOTICE_KEY).then((stored) => {
      if (!stored) return;
      SecureStore.deleteItemAsync(SUSPENSION_NOTICE_KEY).catch(() => {});
      try { setSuspensionNotice(JSON.parse(stored) as SuspensionNotice); } catch { /* geçersiz yerel kayıt */ }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (retryUntil <= 0) return;
    const updateCountdown = () => {
      const current = Date.now();
      setCountdownNow(current);
      if (current >= retryUntil) setRetryUntil(0);
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 250);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') updateCountdown();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [retryUntil]);

  const submit = async () => {
    setError(null);
    if (retryRemaining > 0) {
      setError(`Çok fazla yanlış giriş denemesi yapıldı. ${retryRemaining} saniye sonra yeniden dene.`);
      return;
    }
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
    if (!connection.isWebSocketConnected) {
      setError(AUTH_CONNECTION_MESSAGE);
      return;
    }
    setBusy(true);
    try {
      if (flow === 'signUp') {
        const verification = await obtainSignupVerification();
        await signIn('password', { username: identifier, password, flow, ...verification });
      } else {
        try {
          await signIn('password', { username: identifier, password, flow });
        } catch (cause) {
          if (!authChallengeRequired(cause)) throw cause;
          const verification = await obtainAuthVerification('signin');
          await signIn('password', { username: identifier, password, flow, ...verification });
        }
      }
    } catch (cause) {
      const suspension = suspensionFromError(cause);
      if (flow === 'signIn' && suspension) {
        setSuspensionNotice(suspension);
        setError(null);
      } else {
        const retryAfterSeconds = flow === 'signIn' ? authRetryAfterSeconds(cause) : 0;
        if (retryAfterSeconds > 0) {
          const current = Date.now();
          setCountdownNow(current);
          setRetryUntil(current + retryAfterSeconds * 1000);
        }
        setError(flow === 'signIn'
          ? signinErrorMessage(cause)
          : signupErrorMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  };

  const signUp = flow === 'signUp';
  if (forgotOpen) return <ForgotPasswordScreen onBack={() => setForgotOpen(false)} />;
  return (
    <KeyboardSafeForm
      ref={formRef}
      containerStyle={styles.authFlex}
      contentContainerStyle={[styles.authScreenScroll, compact && styles.authScreenScrollCompact]}
      mode="layout"
    >
      <BrandHeaderLogo height={compact ? 48 : 64} style={styles.brandLogo} />
      <Text style={[styles.authEyebrow, signUp && styles.authEyebrowSignup]}>
        {signUp ? 'YENİ HESAP' : 'GİRİŞ'}
      </Text>
      <Text style={styles.authTitle}>{signUp ? 'Aramıza katıl' : 'Tekrar hoş geldin'}</Text>
      <Text style={styles.authSubtitle}>
        {signUp ? 'Ücretsiz hesap oluştur, piyasaya başla' : 'Hesabına giriş yaparak devam et'}
      </Text>

      {!signUp && suspensionNotice ? (
        <View style={styles.banBox}>
          <Text style={styles.banReason}>Bu hesapla oyuna giriş yapılamaz.</Text>
          <Text style={styles.banUntil}>Neden: {suspensionNotice.reason}</Text>
          <Text style={styles.banUntil}>{suspensionNotice.permanent ? 'Süresiz uzaklaştırıldı' : `Bitiş: ${new Date(suspensionNotice.bannedUntil ?? 0).toLocaleString('tr-TR')}`}</Text>
          <Pressable onPress={() => setSuspensionNotice(null)}><Text style={styles.fieldHint}>Bildirimi kapat</Text></Pressable>
        </View>
      ) : null}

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
          testID="auth-username"
          value={username}
          onChangeText={(value) => {
            setUsername(value.replace(/[^a-zA-Z0-9_]/g, '').toLocaleLowerCase('en-US'));
            setError(null);
            setRetryUntil(0);
          }}
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect={false}
          enterKeyHint="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          placeholder="ornek_kullanici"
          placeholderTextColor={colors.subtle}
          returnKeyType="next"
          style={styles.input}
          textContentType="username"
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>ŞİFRE</Text>
        <View style={styles.passwordFieldWrapper}>
          <TextInput
            ref={passwordRef}
            testID="auth-password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!passwordVisible}
            autoCapitalize="none"
            autoComplete={signUp ? 'new-password' : 'current-password'}
            autoCorrect={false}
            enterKeyHint={signUp ? 'next' : 'done'}
            onSubmitEditing={() => {
              if (signUp) confirmPasswordRef.current?.focus();
              else void submit();
            }}
            placeholder="Şifreni gir"
            placeholderTextColor={colors.subtle}
            returnKeyType={signUp ? 'next' : 'done'}
            style={[styles.input, styles.passwordInput]}
            textContentType={signUp ? 'newPassword' : 'password'}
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
        {signUp ? <PasswordRequirements password={password} /> : null}
      </View>
      {signUp ? (
        <View style={styles.field}>
          <Text style={styles.label}>ŞİFRE (TEKRAR)</Text>
          <View style={styles.passwordFieldWrapper}>
            <TextInput
              ref={confirmPasswordRef}
              testID="auth-confirm-password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!confirmPasswordVisible}
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              enterKeyHint="done"
              onSubmitEditing={() => { void submit(); }}
              placeholder="Şifreyi tekrar gir"
              placeholderTextColor={colors.subtle}
              returnKeyType="done"
              style={[styles.input, styles.passwordInput, confirmPassword.length > 0 && confirmPassword !== password && styles.inputError]}
              textContentType="newPassword"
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

      <Pressable
        testID="auth-submit"
        accessibilityRole="button"
        accessibilityLabel={retryRemaining > 0 ? `${retryRemaining} saniye sonra yeniden dene` : signUp ? 'Hesap oluştur' : 'Giriş yap'}
        accessibilityState={{ disabled: busy || retryRemaining > 0 }}
        onPress={submit}
        disabled={busy || retryRemaining > 0}
        style={[styles.primaryButton, signUp && styles.primaryButtonSignup, (busy || retryRemaining > 0) && styles.buttonDisabled]}
      >
        {busy
          ? <ActivityIndicator color={signUp ? colors.ink : colors.surface} />
          : <Text style={[styles.primaryButtonText, signUp && styles.primaryButtonTextSignup]}>
            {retryRemaining > 0 ? `TEKRAR DENE (${retryRemaining} sn)` : signUp ? 'HESAP OLUŞTUR' : 'GİRİŞ YAP'}
          </Text>}
      </Pressable>

      <Pressable
        testID="auth-switch-flow"
        accessibilityRole="button"
        accessibilityLabel={flow === 'signIn' ? 'Kayıt ol' : 'Giriş yapmaya dön'}
        onPress={() => { setFlow(flow === 'signIn' ? 'signUp' : 'signIn'); setError(null); setRetryUntil(0); setConfirmPassword(''); setPasswordVisible(false); setConfirmPasswordVisible(false); }}
      >
        <Text style={styles.switchText}>
          {flow === 'signIn' ? 'Hesabın yok mu? Kayıt ol' : 'Zaten hesabın var mı? Giriş yap'}
        </Text>
      </Pressable>

      {flow === 'signIn' ? (
        <Pressable accessibilityRole="button" onPress={() => { setForgotOpen(true); setError(null); }}>
          <Text style={styles.forgotText}>Şifremi unuttum</Text>
        </Pressable>
      ) : null}
    </KeyboardSafeForm>
  );
}

function Checkbox({ testID, checked, onToggle, children }: { testID?: string; checked: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel="Onay kutusu"
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={styles.checkRow}
    >
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>{checked ? <Text style={styles.checkmark}>✓</Text> : null}</View>
      <Text style={styles.checkLabel}>{children}</Text>
    </Pressable>
  );
}

// Kayıt sonrası: görünen ad + şehir + sözleşme onayları.
function OnboardingScreen() {
  const ensureProfile = useEnsureProfileMutation();
  const { locale } = useLocale();
  const router = useSafeRouter();
  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<KeyboardSafeFormRef>(null);
  const { compact } = useKeyboardSafeLayoutMetrics();

  useEffect(() => {
    if (!error) return;
    requestAnimationFrame(() => formRef.current?.scrollToEnd({ animated: true }));
  }, [error]);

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
    <KeyboardSafeForm
      ref={formRef}
      containerStyle={styles.authFlex}
      contentContainerStyle={[styles.authScreenScroll, compact && styles.authScreenScrollCompact]}
    >
      <BrandHeaderLogo height={compact ? 48 : 64} style={styles.brandLogo} />
      <Text style={styles.authTitle}>Profilini Oluştur</Text>
      <Text style={styles.authSubtitle}>Piyasada görünecek profil bilgilerin</Text>

      <View style={styles.field}>
        <Text style={styles.label}>GÖRÜNEN AD</Text>
        <TextInput
          testID="onboarding-display-name"
          value={displayName}
          onChangeText={setDisplayName}
          autoComplete="name"
          enterKeyHint="done"
          placeholder="Örn. TK"
          placeholderTextColor={colors.subtle}
          returnKeyType="done"
          style={styles.input}
          textContentType="name"
        />
      </View>
      <View style={styles.field}>
        <LocationPicker value={city} onChange={setCity} label="ŞEHİR" provinceOnly placeholder="İl seç" />
      </View>

      <Checkbox testID="onboarding-terms" checked={terms} onToggle={() => setTerms((v) => !v)}>
        Kullanım koşullarını okudum ve kabul ediyorum.{' '}
        <Text accessibilityRole="link" style={styles.legalLink} onPress={() => router.push({ pathname: '/legal', params: { type: 'terms' } })}>Metni oku</Text>
      </Checkbox>
      <Checkbox testID="onboarding-privacy" checked={privacy} onToggle={() => setPrivacy((v) => !v)}>
        Gizlilik / KVKK aydınlatma metnini okudum.{' '}
        <Text accessibilityRole="link" style={styles.legalLink} onPress={() => router.push({ pathname: '/legal', params: { type: 'privacy' } })}>Metni oku</Text>
      </Checkbox>

      {error ? (
        <View style={{ marginBottom: spacing.md }}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      <Pressable
        testID="onboarding-submit"
        accessibilityRole="button"
        accessibilityLabel="Profili oluştur ve başla"
        accessibilityState={{ disabled: busy }}
        onPress={submit}
        disabled={busy}
        style={[styles.primaryButton, busy && styles.buttonDisabled]}
      >
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>BAŞLA</Text>}
      </Pressable>
    </KeyboardSafeForm>
  );
}

// Açık oturum uzaklaştırılırsa nedeni yerelde bir kez sakla, ardından oturumu
// otomatik kapat. Giriş ekranı bu bilgiyi gösterirken başka hesap açılabilir.
function BannedScreen({ player }: { player: any }) {
  const { signOut } = useAuthActions();
  useEffect(() => {
    const notice: SuspensionNotice = {
      permanent: Boolean(player.banPermanent),
      bannedUntil: player.bannedUntil,
      reason: player.banReason || 'Belirtilmedi',
    };
    SecureStore.setItemAsync(SUSPENSION_NOTICE_KEY, JSON.stringify(notice))
      .catch(() => {})
      .finally(() => { void signOut(); });
  }, [player.banPermanent, player.banReason, player.bannedUntil, signOut]);
  return <Splash label="Uzaklaştırma uygulanıyor…" />;
}

function RestoreAccountScreen({ player }: { player: any }) {
  const restoreAccount = useRestoreAccountMutation();
  const { signOut } = useAuthActions();
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<KeyboardSafeFormRef>(null);
  const { compact } = useKeyboardSafeLayoutMetrics();

  useEffect(() => {
    if (!error) return;
    requestAnimationFrame(() => formRef.current?.scrollToEnd({ animated: true }));
  }, [error]);

  const submit = async () => {
    if (confirmText !== 'ONAYLIYORUM') return;
    setBusy(true);
    setError(null);
    try {
      await restoreAccount({ confirm: 'ONAYLIYORUM' });
    } catch (cause) {
      setError(recoveryErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardSafeForm
      ref={formRef}
      containerStyle={styles.authFlex}
      contentContainerStyle={[styles.authScreenScroll, compact && styles.authScreenScrollCompact]}
    >
      <BrandHeaderLogo height={compact ? 48 : 64} style={styles.brandLogo} />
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
          autoCorrect={false}
          enterKeyHint="done"
          onSubmitEditing={() => { void submit(); }}
          placeholder="ONAYLIYORUM"
          placeholderTextColor={colors.subtle}
          returnKeyType="done"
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
    </KeyboardSafeForm>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  splashInner: { alignItems: 'center', paddingHorizontal: spacing.xl },
  splashSpinner: { marginTop: spacing.xl * 1.5 },
  splashLabel: { marginTop: spacing.md, color: colors.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.3 },
  offlineCard: { width: '86%', maxWidth: 360, alignItems: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface },
  offlineTitle: { marginTop: spacing.md, color: colors.ink, fontSize: 18, fontWeight: '900', textAlign: 'center' },
  offlineText: { marginTop: spacing.sm, color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  banBox: { marginBottom: spacing.xl, padding: spacing.lg, borderWidth: 1, borderColor: colors.danger, backgroundColor: '#FDECEC', borderRadius: 8, gap: 6 },
  banReason: { color: colors.danger, fontSize: 13, fontWeight: '900' },
  banUntil: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  banSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.ink, marginTop: spacing.sm },
  banSecondaryText: { color: colors.ink },
  banHint: { marginTop: spacing.md, color: colors.muted, fontSize: 10, lineHeight: 15, textAlign: 'center' },
  authFlex: { flex: 1, backgroundColor: colors.background },
  authScreenScroll: { justifyContent: 'center', backgroundColor: colors.background },
  authScreenScrollCompact: { justifyContent: 'flex-start' },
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
  input: { minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 14 },
  passwordFieldWrapper: { position: 'relative' },
  passwordInput: { width: '100%', paddingRight: 52 },
  passwordVisibilityButton: { position: 'absolute', top: 0, bottom: 0, right: 0, width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  inputError: { borderColor: colors.danger },
  fieldHint: { color: colors.muted, fontSize: 9, marginTop: 4 },
  error: { color: colors.danger, fontSize: 12, marginBottom: spacing.md },
  primaryButton: { minHeight: 50, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, marginTop: spacing.sm },
  buttonDisabled: { opacity: 0.6 },
  primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  forgotText: { color: colors.muted, fontSize: 13, lineHeight: 18, textAlign: 'center', paddingVertical: spacing.sm, textDecorationLine: 'underline' },
  switchText: { marginTop: spacing.sm, paddingVertical: spacing.sm, textAlign: 'center', color: colors.brandBlue, fontSize: 12, lineHeight: 18, fontWeight: '700' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  checkboxOn: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  checkmark: { color: colors.surface, fontSize: 13, fontWeight: '900' },
  checkLabel: { flex: 1, color: colors.text, fontSize: 11, lineHeight: 15 },
  legalLink: { color: colors.brandBlue, fontWeight: '800', textDecorationLine: 'underline' },
});
