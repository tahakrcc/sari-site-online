import { useSafeRouter } from '@/lib/navigation';
import { useRef, useState } from 'react';
import { useAction } from 'convex/react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput as NativeTextInput, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { colors, radius, spacing } from '@/constants/theme';
import { useChangePasswordAction, useResetTutorialMutation, useUpdatePreferencesMutation, useUpdateProfileMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { AppLocale, useLocale } from '@/providers/LocaleProvider';
import { changePasswordPolicyError } from '@/shared/passwordPolicy';
import { PasswordRequirements } from '@/components/ui/PasswordRequirements';
import { RecoveryCodeCard } from '@/components/auth/RecoveryCode';
import { api } from '@/convex/_generated/api';
import { normalizeUsername, usernameRegistrationError, displayNamePolicyError } from '@/shared/usernamePolicy';
import { errorMessage } from '@/lib/errors';
import { authChallengeRequired } from '@/lib/authMessages';
import { obtainAuthVerification } from '@/lib/signupVerification';
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';

export default function EditProfileScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const updateProfile = useUpdateProfileMutation();
  const updatePreferences = useUpdatePreferencesMutation();
  const { selectLocale } = useLocale();
  const selectedLocale: AppLocale = 'tr'; // Uygulama yalnızca Türkçe.
  const [displayName, setDisplayName] = useState(player.displayName);
  const [username, setUsername] = useState(player.username);
  const [city, setCity] = useState(player.city);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const usernameRef = useRef<NativeTextInput>(null);

  const canSave = displayNamePolicyError(displayName) === null && usernameRegistrationError(username) === null && city.trim().length >= 2;

  const save = async () => {
    if (!canSave || busy) return;
    setBusy(true);
    setError('');
    try {
      await updateProfile({ displayName: displayName.trim(), username: normalizeUsername(username), city: city.trim() });
      await updatePreferences({ locale: selectedLocale });
      await selectLocale(selectedLocale);
      router.back();
    } catch (saveError) {
      setError(errorMessage(saveError, 'Profil kaydedilemedi. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Profili Düzenle" compact onBack={() => router.back()} />
      <KeyboardSafeForm contentPadding={false} contentContainerStyle={styles.content} showKeyboardToolbar>
        <Field label="GALERİ / PROFİL ADI" value={displayName} onChangeText={setDisplayName} placeholder="TK Motors" maxLength={32} returnKeyType="next" onSubmitEditing={() => usernameRef.current?.focus()} autoComplete="name" textContentType="name" />
        <Field
          ref={usernameRef}
          label="KULLANICI ADI"
          value={username}
          onChangeText={(value) => setUsername(value.replace(/[^a-zA-Z0-9_]/g, ''))}
          placeholder="tkmotors"
          autoCapitalize="none"
          autoComplete="username"
          maxLength={20}
          prefix="@"
          returnKeyType="done"
          textContentType="username"
        />
        <LocationPicker label="ŞEHİR" value={city} onChange={setCity} provinceOnly placeholder="İl seç" />

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={!canSave || busy} onPress={save} style={[styles.saveButton, (!canSave || busy) && styles.saveDisabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.saveText}>Değişiklikleri Kaydet</Text>}
        </Pressable>

        <PasswordSection />
      <RecoveryCodeSection />
        <TutorialSection onReset={() => router.replace('/')} />
      </KeyboardSafeForm>
    </View>
  );
}

// Kısa başlangıç rehberinin seçimini yeniden gösterir ve ana sayfaya döner.
function TutorialSection({ onReset }: { onReset: () => void }) {
  const resetTutorial = useResetTutorialMutation();
  const [busy, setBusy] = useState(false);
  const restart = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await resetTutorial({});
      onReset();
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.passwordSection}>
      <Text style={styles.sectionTitle}>Tanıtım Rehberi</Text>
      <Text style={styles.hint}>Ana sayfada “Kısa rehberle başla” veya “Rehbersiz devam et” seçimini yeniden gösterir.</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={restart} style={[styles.passwordButton, busy && styles.saveDisabled]}>
        {busy ? <ActivityIndicator color={colors.brandBlue} /> : <Text style={styles.passwordButtonText}>Rehber Seçimini Aç</Text>}
      </Pressable>
    </View>
  );
}

// Şifre değiştirme bölümü (Convex Auth changePassword action'ı üzerinden).
function PasswordSection() {
  const changePassword = useChangePasswordAction();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const nextRef = useRef<NativeTextInput>(null);
  const confirmRef = useRef<NativeTextInput>(null);

  const submit = async () => {
    setError('');
    setDone(false);
    if (!current) { setError('Mevcut şifreni gir.'); return; }
    const policyError = changePasswordPolicyError(current, next);
    if (policyError) { setError(policyError); return; }
    if (next !== confirm) { setError('Yeni şifreler eşleşmiyor.'); return; }
    setBusy(true);
    try {
      const result = await changePassword({ currentPassword: current, newPassword: next });
      if (!result.ok) { setError(result.error); return; }
      setCurrent(''); setNext(''); setConfirm(''); setDone(true);
    } catch (e) {
      setError(errorMessage(e, 'Şifre değiştirilemedi. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = current.length > 0 && next.length > 0 && confirm.length > 0 && !busy;

  return (
    <View style={styles.passwordSection}>
      <Text style={styles.sectionTitle}>Şifre Değiştir</Text>
      <PasswordField label="MEVCUT ŞİFRE" value={current} onChangeText={(t) => { setCurrent(t); setDone(false); }} placeholder="Mevcut şifren" autoComplete="current-password" textContentType="password" returnKeyType="next" onSubmitEditing={() => nextRef.current?.focus()} />
      <PasswordField ref={nextRef} label="YENİ ŞİFRE" value={next} onChangeText={(t) => { setNext(t); setDone(false); }} placeholder="Yeni şifre" autoComplete="new-password" textContentType="newPassword" returnKeyType="next" onSubmitEditing={() => confirmRef.current?.focus()} />
      <PasswordRequirements password={next} />
      <PasswordField ref={confirmRef} label="YENİ ŞİFRE (TEKRAR)" value={confirm} onChangeText={(t) => { setConfirm(t); setDone(false); }} placeholder="Yeni şifreyi tekrar gir" autoComplete="new-password" textContentType="newPassword" returnKeyType="done" onSubmitEditing={() => { void submit(); }} />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {done ? <Text style={styles.success}>Şifren güncellendi.</Text> : null}
      <Pressable accessibilityRole="button" disabled={!canSubmit} onPress={submit} style={[styles.passwordButton, !canSubmit && styles.saveDisabled]}>
        {busy ? <ActivityIndicator color={colors.brandBlue} /> : <Text style={styles.passwordButtonText}>Şifreyi Güncelle</Text>}
      </Pressable>
    </View>
  );
}

// Kurtarma kodunu yenileme. Kodunu kaybeden oyuncunun tek çıkışı budur; mevcut
// şifre doğrulanmadan yeni kod verilmez.
function RecoveryCodeSection() {
  const regenerate = useAction(api.accountRecovery.regenerate);
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState<string | null>(null);

  const submit = async () => {
    setError('');
    if (!current) { setError('Mevcut şifreni gir.'); return; }
    setBusy(true);
    try {
      let result = await regenerate({ currentPassword: current });
      if (!result.ok && authChallengeRequired(result.error)) {
        const verification = await obtainAuthVerification('recovery-regenerate');
        result = await regenerate({ currentPassword: current, ...verification });
      }
      if (!result.ok) { setError(result.error); return; }
      setCurrent('');
      setCode(result.recoveryCode);
    } catch (e) {
      setError(errorMessage(e, 'Kurtarma kodu yenilenemedi. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.passwordSection}>
      <Text style={styles.sectionTitle}>Kurtarma Kodu</Text>
      <Text style={styles.recoveryHint}>
        Şifreni unutursan hesabına yalnızca kurtarma kodunla dönebilirsin. Kodunu
        kaybettiysen buradan yenisini alabilirsin; eski kod geçersiz olur.
      </Text>
      {code ? (
        <RecoveryCodeCard code={code} />
      ) : (
        <>
          <PasswordField label="MEVCUT ŞİFRE" value={current} onChangeText={setCurrent} placeholder="Mevcut şifren" autoComplete="current-password" textContentType="password" returnKeyType="done" onSubmitEditing={() => { void submit(); }} />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy || !current} onPress={submit} style={[styles.passwordButton, (busy || !current) && styles.saveDisabled]}>
            {busy ? <ActivityIndicator color={colors.brandBlue} /> : <Text style={styles.passwordButtonText}>Yeni Kod Oluştur</Text>}
          </Pressable>
        </>
      )}
    </View>
  );
}

function PasswordField({ label, ...inputProps }: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput {...inputProps} secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.input} placeholderTextColor={colors.subtle} />
      </View>
    </View>
  );
}

function Field({ label, prefix, ...inputProps }: React.ComponentProps<typeof TextInput> & { label: string; prefix?: string }) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrap}>
        {prefix && <Text style={styles.prefix}>{prefix}</Text>}
        <TextInput {...inputProps} style={styles.input} placeholderTextColor={colors.subtle} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  fieldGroup: { marginBottom: spacing.lg },
  label: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, marginBottom: 6 },
  inputWrap: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
  prefix: { color: colors.brandBlue, fontSize: 13, fontWeight: '700' },
  input: { flex: 1, minHeight: 48, color: colors.text, fontSize: 13, paddingHorizontal: 4, paddingVertical: spacing.sm },
  saveButton: { minHeight: 50, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.45 },
  saveText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 10, lineHeight: 15, marginBottom: spacing.sm },
  success: { color: colors.success, fontSize: 10, lineHeight: 15, marginBottom: spacing.sm, fontWeight: '700' },
  recoveryHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginBottom: spacing.md },
  passwordSection: { marginTop: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginBottom: spacing.md },
  hint: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.md },
  passwordButton: { minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  passwordButtonText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
});
