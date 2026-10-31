import { useSafeRouter } from '@/lib/navigation';
import { ReactNode, useState, useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, TextInput as NativeTextInput, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useConvexAuth, useConvexConnectionState, useMutation } from 'convex/react';
import { useAuthActions, useAuthToken } from '@convex-dev/auth/react';

import { api } from '@/convex/_generated/api';
import { colors, spacing } from '@/constants/theme';
import { PlayerSync } from '@/components/auth/PlayerSync';
import { useEnsureProfileMutation, useMe } from '@/hooks/api';
import { useLocale } from '@/providers/LocaleProvider';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { BrandHeaderLogo } from '@/components/ui/BrandMark';
import { BrandArrival } from '@/components/ui/BrandArrival';
import { AuthBackdrop, AuthFormArrival, StartupScreen } from '@/components/ui/AuthPresentation';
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
  type AccountSuspensionNotice,
  accountSuspensionFromError,
  accountSuspensionRemaining,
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
import { useAuthSessionRecovery } from '@/providers/ConvexClientProvider';

import { SaleWatcher } from '@/components/vehicle/SaleWatcher';
import { LevelUnlockHost } from '@/components/progression/LevelUnlockHost';
import { earnedBadgeIds } from '@/data/badges';

const SUSPENSION_NOTICE_KEY = 'sari-araba-account-suspension';
const AUTH_STARTUP_TIMEOUT_MS = 8_000;

// Uygulamanın kök kapısı: dil seçimi → oturum → profil → oyun.
export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { ready } = useLocale();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const authToken = useAuthToken();
  const resetLocalSession = useAuthSessionRecovery();
  const connection = useConvexConnectionState();
  const { status: networkStatus } = useNetworkStatus();
  const [authWaitTimedOut, setAuthWaitTimedOut] = useState(false);
  const [authRetryAttempt, setAuthRetryAttempt] = useState(0);
  const wasAuthenticated = useRef(false);
  if (isAuthenticated && authToken !== null) wasAuthenticated.current = true;
  if (authToken === null) wasAuthenticated.current = false;
  if (!isLoading && !isAuthenticated && connection.isWebSocketConnected && networkStatus !== 'offline') {
    wasAuthenticated.current = false;
  }

  useEffect(() => {
    const isWaitingForServer = ready
      && isLoading
      && !isAuthenticated
      && !wasAuthenticated.current
      && networkStatus !== 'offline';
    if (!isWaitingForServer) {
      setAuthWaitTimedOut(false);
      return;
    }
    const timeout = setTimeout(() => setAuthWaitTimedOut(true), AUTH_STARTUP_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [ready, isLoading, isAuthenticated, networkStatus, authRetryAttempt]);

  const mode = resolveAuthGateMode({
    pathname,
    localeReady: ready,
    authLoading: isLoading,
    isAuthenticated,
    wasAuthenticated: wasAuthenticated.current,
    socketConnected: connection.isWebSocketConnected,
    networkStatus,
    authWaitTimedOut,
    hasAuthToken: authToken !== null,
  });

  useEffect(() => {
    if (mode === 'public-legal') return;
    if (mode === 'unauthenticated') resetPlayerStore();
    else if (authToken === null && !isLoading) resetPlayerStore();
  }, [mode, authToken, isLoading]);

  if (mode === 'public-legal') {
    return isAuthenticated && authToken !== null
      ? <ProfileGate>{children}</ProfileGate>
      : <>{children}</>;
  }
  if (mode === 'locale-loading') return <Splash label="Yükleniyor…" />;
  if (mode === 'auth-loading') return <Splash label="Oturum kontrol ediliyor…" />;
  if (mode === 'connection-unavailable') return (
    <ConnectionUnavailable onRetry={() => {
      setAuthWaitTimedOut(false);
      setAuthRetryAttempt((attempt) => attempt + 1);
    }} onResetSession={resetLocalSession} />
  );
  if (mode === 'offline-start') return <OfflineStart />;
  if (mode === 'unauthenticated') return <SignInScreen />;
  return <ProfileGate>{children}</ProfileGate>;
}

function ConnectionUnavailable({ onRetry, onResetSession }: { onRetry: () => void; onResetSession?: () => Promise<void> }) {
  const [resetting, setResetting] = useState(false);
  return (
    <View style={styles.splash}>
      <View style={styles.offlineCard}>
        <AppIcon name="refresh" size={34} color={colors.brandBlue} />
        <Text style={styles.offlineTitle}>Sunucuya bağlanılamıyor</Text>
        <Text style={styles.offlineText}>Bağlantı otomatik olarak yeniden deneniyor.</Text>
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}>
          <Text style={styles.retryButtonText}>TEKRAR DENE</Text>
        </Pressable>
        {onResetSession ? <Pressable accessibilityRole="button" disabled={resetting} onPress={() => {
          setResetting(true);
          void onResetSession().finally(() => setResetting(false));
        }} style={styles.sessionResetButton}>
          <Text style={styles.sessionResetText}>{resetting ? 'Oturum sıfırlanıyor…' : 'Oturumu sıfırla ve giriş yap'}</Text>
        </Pressable> : null}
      </View>
    </View>
  );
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
  return <StartupScreen label={label} />;
}

// Girişten sonra oyuncu profili yoksa oluşturma adımını gösterir.
function ProfileGate({ children }: { children: ReactNode }) {
  const latestMe = useMe();
  const lastLoadedMe = useRef<Exclude<typeof latestMe, undefined> | undefined>(undefined);
  if (latestMe !== undefined) lastLoadedMe.current = latestMe;
  const me = latestMe === undefined ? lastLoadedMe.current : latestMe;
  const pathname = usePathname();
  // Yasal metinler profil sorgusu beklerken de açılır; profili hazır olan
  // oyuncunun üst sağlayıcıları ise rota geçişinde yerinde kalır.
  if (me === undefined) return pathname === '/legal' ? <>{children}</> : <Splash label="Profil yükleniyor…" />;
  if (me === null) return pathname === '/legal' ? <>{children}</> : <OnboardingScreen />;
  if (me.banPermanent || (me.bannedUntil && me.bannedUntil > Date.now())) return <BannedScreen player={me} />;
  if (me.deletionRequestedAt) return <RestoreAccountScreen player={me} />;
  const everChampion = (me.garageContestAwards ?? []).some((award) => award.rank === 1);
  const activeTemporaryBadge = me.temporaryBadgeExpiresAt && me.temporaryBadgeExpiresAt > Date.now()
    ? me.temporaryBadgeId
    : undefined;
  const earnedBadges = earnedBadgeIds(
    me.achievements.map((achievement) => achievement.id),
    everChampion,
    activeTemporaryBadge,
    me.role !== 'player',
  );
  // Kurtarma kodu olmayan oyuncuya kod üretilir ve onaylatılır: e-posta
  // sağlayıcısı olmadığı için şifresini unutanın tek dönüş yolu budur.
  return (
    <RecoveryCodeGate key={me.id}>
      <PlayerActivityTracker />
      <PlayerSync me={me}>
        <DailyWheelProvider>
          <LevelUnlockHost
            level={me.level}
            acknowledged={me.acknowledgedFeatureUnlocks ?? []}
            hasGallery={Boolean(me.gallery)}
            avatarStyle={me.avatarStyle}
            unlockedFrames={me.unlockedProfileFrames}
            earnedBadges={earnedBadges}
          >
            {children}<SaleWatcher />
          </LevelUnlockHost>
        </DailyWheelProvider>
      </PlayerSync>
    </RecoveryCodeGate>
  );
}

function PlayerActivityTracker() {
  const recordActive = useMutation(api.playerActivity.recordActive);
  const lastRecordedDay = useRef<string | null>(null);
  const pendingDay = useRef<string | null>(null);
  useEffect(() => {
    const record = () => {
      if (AppState.currentState !== 'active') return;
      const day = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
      if (lastRecordedDay.current === day || pendingDay.current === day) return;
      pendingDay.current = day;
      void recordActive({})
        .then(() => { lastRecordedDay.current = day; })
        .catch(() => {})
        .finally(() => { if (pendingDay.current === day) pendingDay.current = null; });
    };
    record();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') record(); });
    const interval = setInterval(record, 15 * 60 * 1000);
    return () => { subscription.remove(); clearInterval(interval); };
  }, [recordActive]);
  return null;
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
  const [suspensionNotice, setSuspensionNotice] = useState<AccountSuspensionNotice | null>(null);
  const [suspensionNow, setSuspensionNow] = useState(() => Date.now());
  const formRef = useRef<KeyboardSafeFormRef>(null);
  const passwordRef = useRef<NativeTextInput>(null);
  const confirmPasswordRef = useRef<NativeTextInput>(null);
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
      try {
        const parsed = JSON.parse(stored) as Partial<AccountSuspensionNotice> & { reason?: string };
        setSuspensionNotice({
          permanent: Boolean(parsed.permanent),
          bannedUntil: parsed.bannedUntil,
          adminMessage: parsed.adminMessage || parsed.reason || 'Belirtilmedi',
        });
      } catch { /* geçersiz yerel kayıt */ }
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

  useEffect(() => {
    if (!suspensionNotice || suspensionNotice.permanent) return;
    const update = () => setSuspensionNow(Date.now());
    update();
    const interval = setInterval(update, 30_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [suspensionNotice]);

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
      const suspension = accountSuspensionFromError(cause);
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
    <View style={styles.authFlex}>
    <AuthBackdrop />
    <KeyboardSafeForm
      ref={formRef}
      containerStyle={styles.authFormFlex}
      contentContainerStyle={[styles.authScreenScroll, compact && styles.authScreenScrollCompact]}
      mode="layout"
    >
      <BrandArrival><BrandHeaderLogo height={compact ? 48 : 64} style={styles.brandLogo} /></BrandArrival>
      <AuthFormArrival>
      <Text style={[styles.authEyebrow, signUp && styles.authEyebrowSignup]}>
        {signUp ? 'YENİ HESAP' : 'GİRİŞ'}
      </Text>
      <Text style={styles.authTitle}>{signUp ? 'Aramıza katıl' : 'Tekrar hoş geldin'}</Text>
      <Text style={styles.authSubtitle}>
        {signUp ? 'Ücretsiz hesap oluştur, piyasaya başla' : 'Hesabına giriş yaparak devam et'}
      </Text>

      {!signUp && suspensionNotice ? (
        <View style={styles.banBox}>
          <View style={styles.banTitleRow}>
            <AppIcon name="warning" size={18} color={colors.danger} />
            <Text style={styles.banReason}>HESAP YASAKLANDI</Text>
          </View>
          <Text style={styles.banIntro}>Bu hesapla yasak kaldırılana kadar oyuna giriş yapılamaz.</Text>
          <View style={styles.banDetail}>
            <Text style={styles.banDetailLabel}>YÖNETİCİ MESAJI</Text>
            <Text style={styles.banDetailValue}>{suspensionNotice.adminMessage}</Text>
          </View>
          <View style={styles.banMetaRow}>
            <View style={styles.banMetaCell}>
              <Text style={styles.banDetailLabel}>KALAN SÜRE</Text>
              <Text style={styles.banMetaValue}>{accountSuspensionRemaining(suspensionNotice, suspensionNow)}</Text>
            </View>
            {!suspensionNotice.permanent ? (
              <View style={styles.banMetaCell}>
                <Text style={styles.banDetailLabel}>AÇILIŞ TARİHİ</Text>
                <Text style={styles.banMetaValue}>{new Date(suspensionNotice.bannedUntil ?? 0).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</Text>
              </View>
            ) : null}
          </View>
          <Pressable accessibilityRole="button" onPress={() => setSuspensionNotice(null)} style={styles.banDismiss}>
            <Text style={styles.banDismissText}>Başka hesapla giriş yap</Text>
          </Pressable>
        </View>
      ) : null}

      {signUp ? (
        <View style={styles.benefits}>
          <Text style={styles.benefitItem}>• Sıfırdan garajını büyüt, araç al-sat</Text>
          <Text style={styles.benefitItem}>• Gerçek piyasa: ilanları incele, teklif ver ve araç al-sat</Text>
          <Text style={styles.benefitItem}>• Seviye 25’te kendi galerini kur</Text>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.label}>KULLANICI ADI</Text>
        <TextInput
          testID="auth-username"
          value={username}
          onChangeText={(value) => {
            // iOS Password AutoFill inserts both fields together. Rewriting this
            // controlled value mid-fill can discard the saved credential.
            setUsername(value);
            setError(null);
            setRetryUntil(0);
            setSuspensionNotice(null);
          }}
          autoCapitalize="none"
          autoComplete={Platform.OS === 'ios' ? undefined : 'username'}
          importantForAutofill="yes"
          autoCorrect={false}
          enterKeyHint="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          placeholder="ornek_kullanici"
          placeholderTextColor={colors.subtle}
          returnKeyType="next"
          style={styles.input}
          textContentType={Platform.OS === 'ios' ? 'username' : undefined}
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
            autoComplete={Platform.OS === 'ios' ? undefined : signUp ? 'new-password' : 'current-password'}
            importantForAutofill="yes"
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
            textContentType={Platform.OS === 'ios' ? (signUp ? 'newPassword' : 'password') : undefined}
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
              autoComplete={Platform.OS === 'ios' ? undefined : 'new-password'}
              autoCorrect={false}
              enterKeyHint="done"
              onSubmitEditing={() => { void submit(); }}
              placeholder="Şifreyi tekrar gir"
              placeholderTextColor={colors.subtle}
              returnKeyType="done"
              style={[styles.input, styles.passwordInput, confirmPassword.length > 0 && confirmPassword !== password && styles.inputError]}
              textContentType={Platform.OS === 'ios' ? 'newPassword' : undefined}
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
      </AuthFormArrival>
    </KeyboardSafeForm>
    </View>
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
    const notice: AccountSuspensionNotice = {
      permanent: Boolean(player.banPermanent),
      bannedUntil: player.bannedUntil,
      adminMessage: player.banReason || 'Belirtilmedi',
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
  retryButton: { minHeight: 44, marginTop: spacing.lg, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue, borderRadius: 8 },
  retryButtonText: { color: colors.surface, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  sessionResetButton: { minHeight: 44, marginTop: spacing.sm, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center' },
  sessionResetText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  banBox: { marginBottom: spacing.xl, padding: spacing.lg, borderWidth: 1, borderColor: colors.danger, backgroundColor: '#FDECEC', borderRadius: 8, gap: 6 },
  banTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  banReason: { color: colors.danger, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  banIntro: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  banDetail: { marginTop: spacing.xs, padding: spacing.md, borderRadius: 6, backgroundColor: colors.surface },
  banDetailLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.9 },
  banDetailValue: { marginTop: 4, color: colors.ink, fontSize: 12, fontWeight: '800', lineHeight: 17 },
  banMetaRow: { flexDirection: 'row', gap: spacing.sm },
  banMetaCell: { flex: 1, minHeight: 52, padding: spacing.sm, borderWidth: 1, borderColor: '#F3C4C4', borderRadius: 6, backgroundColor: '#FFF8F8' },
  banMetaValue: { marginTop: 4, color: colors.danger, fontSize: 11, fontWeight: '900' },
  banDismiss: { minHeight: 40, marginTop: spacing.xs, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.danger, borderRadius: 6, backgroundColor: colors.surface },
  banDismissText: { color: colors.danger, fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },
  banSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.ink, marginTop: spacing.sm },
  banSecondaryText: { color: colors.ink },
  banHint: { marginTop: spacing.md, color: colors.muted, fontSize: 10, lineHeight: 15, textAlign: 'center' },
  authFlex: { flex: 1, backgroundColor: colors.background },
  authFormFlex: { flex: 1 },
  authScreenScroll: { justifyContent: 'center' },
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
