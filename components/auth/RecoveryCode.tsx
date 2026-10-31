import { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput as NativeTextInput, View } from 'react-native';
import { useAction, useConvexConnectionState, useQuery } from 'convex/react';
import * as Clipboard from 'expo-clipboard';

import { api } from '@/convex/_generated/api';
import { colors, radius, spacing } from '@/constants/theme';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { passwordPolicyError } from '@/shared/passwordPolicy';
import { PasswordRequirements } from '@/components/ui/PasswordRequirements';
import { normalizeUsername, usernamePolicyError } from '@/shared/usernamePolicy';
import { recoveryCodeFormatError, formatRecoveryCode, normalizeRecoveryCode, RECOVERY_CODE_LENGTH } from '@/shared/recoveryCode';
import { AUTH_CONNECTION_MESSAGE, authChallengeRequired, recoveryErrorMessage } from '@/lib/authMessages';
import { obtainAuthVerification } from '@/lib/signupVerification';
import {
  KeyboardSafeForm,
  type KeyboardSafeFormRef,
  useKeyboardSafeLayoutMetrics,
} from '@/components/ui/keyboard-safe-layout';

// Hesap kurtarma kodu arayüzü.
//
// Projede e-posta sağlayıcısı yok; şifresini unutan oyuncunun tek kurtarma yolu
// bu kod. Bu yüzden kod kullanıcıya bir kez, kapatılamayan bir ekranda gösterilir
// ve açıkça onaylatılır.

export function RecoveryCodeCard({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyGeneration = useRef(0);
  useEffect(() => () => {
    copyGeneration.current++;
    clearTimeout(copyTimer.current);
  }, []);
  const copy = async () => {
    const generation = ++copyGeneration.current;
    await Clipboard.setStringAsync(code);
    if (generation !== copyGeneration.current) return;
    clearTimeout(copyTimer.current);
    setCopied(true);
    copyTimer.current = setTimeout(() => setCopied(false), 2_000);
  };
  return (
    <View style={styles.codeCard}>
      <Text selectable style={styles.codeText}>{code}</Text>
      <Pressable testID="recovery-code-copy" accessibilityRole="button" accessibilityLabel="Kurtarma kodunu kopyala" onPress={copy} style={styles.copyButton}>
        <AppIcon name={copied ? 'verified' : 'document'} size={16} color={colors.ink} />
        <Text style={styles.copyText}>{copied ? 'KOPYALANDI' : 'KOPYALA'}</Text>
      </Pressable>
    </View>
  );
}

// Kodu olmayan oyuncuya kod üretip gösteren zorunlu kapı. Onaylanana kadar
// uygulamanın geri kalanı açılmaz.
export function RecoveryCodeGate({ children }: { children: ReactNode }) {
  const status = useQuery(api.accountRecovery.status);
  const ensureCode = useAction(api.accountRecovery.ensureCode);
  const [code, setCode] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState(false);

  useEffect(() => {
    if (!status || status.hasRecoveryCode || requested) return;
    setRequested(true);
    ensureCode({})
      .then((result) => {
        if (result.ok) setCode(result.recoveryCode);
        else setFailed(true);
      })
      .catch(() => setFailed(true));
  }, [ensureCode, requested, status]);

  if (status === undefined || status === null) return <>{children}</>;
  // Kodu zaten olan oyuncu hiç beklemez.
  if (status.hasRecoveryCode && code === null) return <>{children}</>;
  if (failed) return <>{children}</>;
  if (acknowledged) return <>{children}</>;
  if (code === null) {
    return (
      <View style={styles.screen}>
        <ActivityIndicator color={colors.brandBlue} size="large" />
        <Text style={styles.subtitle}>Kurtarma kodun hazırlanıyor…</Text>
      </View>
    );
  }

  return (
    <KeyboardSafeForm containerStyle={styles.screenBackground} contentContainerStyle={styles.screenScroll}>
      <Text style={styles.eyebrow}>HESAP GÜVENLİĞİ</Text>
      <Text style={styles.title}>Kurtarma kodun</Text>
      <Text style={styles.subtitle}>
        Şifreni unutursan hesabına yalnızca bu kodla geri dönebilirsin. Uygulama e-posta
        adresi istemediği için başka bir kurtarma yolu yoktur.
      </Text>

      <RecoveryCodeCard code={code} />

      <View style={styles.warnBox}>
        <Text style={styles.warnText}>• Bu kod bir daha gösterilmeyecek.</Text>
        <Text style={styles.warnText}>• Ekran görüntüsü al veya güvenli bir yere kaydet.</Text>
        <Text style={styles.warnText}>• Kimseyle paylaşma; kodu bilen hesabına girebilir.</Text>
      </View>

      <Pressable testID="recovery-code-confirm" accessibilityLabel="Kodu kaydettim onayı" onPress={() => setConfirmed((value) => !value)} style={styles.checkRow}>
        <View style={[styles.checkbox, confirmed && styles.checkboxOn]}>
          {confirmed ? <Text style={styles.checkmark}>✓</Text> : null}
        </View>
        <Text style={styles.checkLabel}>Kodu güvenli bir yere kaydettim.</Text>
      </Pressable>

      <Pressable
        testID="recovery-code-continue"
        disabled={!confirmed}
        onPress={() => setAcknowledged(true)}
        style={[styles.primaryButton, !confirmed && styles.buttonDisabled]}
      >
        <Text style={styles.primaryButtonText}>DEVAM ET</Text>
      </Pressable>
    </KeyboardSafeForm>
  );
}

// Giriş ekranından açılan "şifremi unuttum" akışı.
export function ForgotPasswordScreen({ onBack }: { onBack: () => void }) {
  const resetPassword = useAction(api.accountRecovery.resetPasswordWithCode);
  const connection = useConvexConnectionState();
  const [username, setUsername] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextCode, setNextCode] = useState<string | null>(null);
  const formRef = useRef<KeyboardSafeFormRef>(null);
  const recoveryCodeRef = useRef<NativeTextInput>(null);
  const newPasswordRef = useRef<NativeTextInput>(null);
  const { compact } = useKeyboardSafeLayoutMetrics();

  useEffect(() => {
    if (!error) return;
    requestAnimationFrame(() => formRef.current?.scrollToEnd({ animated: true }));
  }, [error]);

  const submit = async () => {
    setError(null);
    const identifier = normalizeUsername(username);
    const usernameError = usernamePolicyError(identifier);
    if (usernameError) { setError(usernameError); return; }
    const codeError = recoveryCodeFormatError(recoveryCode);
    if (codeError) { setError(codeError); return; }
    const policyError = passwordPolicyError(newPassword);
    if (policyError) { setError(policyError); return; }
    if (!connection.isWebSocketConnected) {
      setError(AUTH_CONNECTION_MESSAGE);
      return;
    }

    setBusy(true);
    try {
      let result = await resetPassword({ username: identifier, recoveryCode, newPassword });
      if (!result.ok && authChallengeRequired(result.error)) {
        const verification = await obtainAuthVerification('recovery');
        result = await resetPassword({ username: identifier, recoveryCode, newPassword, ...verification });
      }
      if (result.ok) setNextCode(result.recoveryCode);
      else setError(result.error);
    } catch (cause) {
      setError(recoveryErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  if (nextCode) {
    return (
      <KeyboardSafeForm containerStyle={styles.screenBackground} contentContainerStyle={styles.screenScroll}>
        <Text style={styles.eyebrow}>ŞİFRE DEĞİŞTİ</Text>
        <Text style={styles.title}>Yeni kurtarma kodun</Text>
        <Text style={styles.subtitle}>
          Eski kod kullanıldı ve geçersiz. Tüm cihazlardaki oturumlar kapatıldı.
          Yeni şifrenle giriş yapmadan önce bu kodu kaydet.
        </Text>
        <RecoveryCodeCard code={nextCode} />
        <Pressable testID="recovery-return-login" onPress={onBack} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>GİRİŞ EKRANINA DÖN</Text>
        </Pressable>
      </KeyboardSafeForm>
    );
  }

  return (
    <KeyboardSafeForm
      ref={formRef}
      containerStyle={styles.screenBackground}
      contentContainerStyle={[styles.screenScroll, compact && styles.screenScrollCompact]}
    >
      <Text style={styles.eyebrow}>ŞİFREMİ UNUTTUM</Text>
      <Text style={styles.title}>Hesabını kurtar</Text>
      <Text style={styles.subtitle}>
        Kayıt olurken sana verilen kurtarma kodunu gir ve yeni bir şifre belirle.
      </Text>

      <View style={styles.field}>
        <Text style={styles.label}>KULLANICI ADI</Text>
        <TextInput
          testID="recovery-username"
          value={username}
          onChangeText={(value) => { setUsername(value.replace(/[^a-zA-Z0-9_]/g, '').toLocaleLowerCase('en-US')); setError(null); }}
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect={false}
          enterKeyHint="next"
          onSubmitEditing={() => recoveryCodeRef.current?.focus()}
          placeholder="ornek_kullanici"
          placeholderTextColor={colors.subtle}
          returnKeyType="next"
          style={styles.input}
          textContentType="username"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>KURTARMA KODU</Text>
        <TextInput
          testID="recovery-code"
          ref={recoveryCodeRef}
          value={recoveryCode}
          onChangeText={(value) => {
            // "-" işaretlerini kullanıcı yazmaz; her 5 karakterde otomatik eklenir.
            const raw = normalizeRecoveryCode(value).slice(0, RECOVERY_CODE_LENGTH);
            setRecoveryCode(formatRecoveryCode(raw));
            setError(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          enterKeyHint="next"
          maxLength={RECOVERY_CODE_LENGTH + 3}
          onSubmitEditing={() => newPasswordRef.current?.focus()}
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          placeholderTextColor={colors.subtle}
          returnKeyType="next"
          style={[styles.input, styles.codeInput]}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>YENİ ŞİFRE</Text>
        <View style={styles.passwordFieldWrapper}>
          <TextInput
            testID="recovery-new-password"
            ref={newPasswordRef}
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry={!passwordVisible}
            autoCapitalize="none"
            autoComplete="new-password"
            autoCorrect={false}
            enterKeyHint="done"
            onSubmitEditing={() => { void submit(); }}
            placeholder="Yeni şifre"
            placeholderTextColor={colors.subtle}
            returnKeyType="done"
            style={[styles.input, styles.passwordInput]}
            textContentType="newPassword"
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
        <PasswordRequirements password={newPassword} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable testID="recovery-submit" onPress={submit} disabled={busy} style={[styles.primaryButton, busy && styles.buttonDisabled]}>
        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryButtonText}>ŞİFREYİ SIFIRLA</Text>}
      </Pressable>

      <Pressable onPress={onBack}>
        <Text style={styles.switchText}>Giriş ekranına dön</Text>
      </Pressable>
    </KeyboardSafeForm>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, padding: spacing.lg },
  screenBackground: { backgroundColor: colors.background },
  screenScroll: { justifyContent: 'center', backgroundColor: colors.background },
  screenScrollCompact: { justifyContent: 'flex-start' },
  eyebrow: { color: colors.brandBlue, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, marginBottom: spacing.xs },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', marginBottom: spacing.xs },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20, marginBottom: spacing.lg },
  codeCard: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, padding: spacing.lg, alignItems: 'center', marginBottom: spacing.md },
  codeText: { color: colors.text, fontSize: 20, fontWeight: '800', letterSpacing: 2, textAlign: 'center' },
  copyButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md, backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.sm },
  copyText: { color: colors.ink, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  warnBox: { marginBottom: spacing.lg, gap: spacing.xs },
  warnText: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkmark: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  checkLabel: { color: colors.text, fontSize: 14, flexShrink: 1 },
  field: { marginBottom: spacing.md },
  label: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: spacing.xs },
  input: { minHeight: 48, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.sm, color: colors.text, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 15 },
  codeInput: { letterSpacing: 1.5, fontWeight: '700' },
  passwordFieldWrapper: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: spacing.xl * 1.5 },
  passwordVisibilityButton: { position: 'absolute', right: spacing.md },
  error: { color: colors.danger, fontSize: 13, marginBottom: spacing.md },
  primaryButton: { minHeight: 50, backgroundColor: colors.brandBlue, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  primaryButtonText: { color: colors.surface, fontSize: 14, fontWeight: '800', letterSpacing: 1 },
  buttonDisabled: { opacity: 0.5 },
  switchText: { color: colors.brandBlue, fontSize: 13, lineHeight: 18, paddingVertical: spacing.sm, textAlign: 'center', fontWeight: '700' },
});
