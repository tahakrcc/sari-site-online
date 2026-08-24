import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useAction } from 'convex/react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocationPicker } from '@/components/ui/LocationPicker';
import { colors, radius, spacing } from '@/constants/theme';
import { useChangePasswordAction, useResetTutorialMutation, useUpdatePreferencesMutation, useUpdateProfileMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { AppLocale, useLocale } from '@/providers/LocaleProvider';
import { GuideScrollView, GuideTarget } from '@/components/tutorial/GuideTargets';
import { changePasswordPolicyError, MIN_PASSWORD_LENGTH } from '@/shared/passwordPolicy';
import { RecoveryCodeCard } from '@/components/auth/RecoveryCode';
import { api } from '@/convex/_generated/api';
import { normalizeUsername, usernamePolicyError } from '@/shared/usernamePolicy';

export default function EditProfileScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const updateProfile = useUpdateProfileMutation();
  const updatePreferences = useUpdatePreferencesMutation();
  const { locale, selectLocale } = useLocale();
  const [selectedLocale, setSelectedLocale] = useState<AppLocale>(locale);
  const [displayName, setDisplayName] = useState(player.displayName);
  const [username, setUsername] = useState(player.username);
  const [city, setCity] = useState(player.city);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const canSave = displayName.trim().length >= 2 && usernamePolicyError(username) === null && city.trim().length >= 2;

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
      setError(saveError instanceof Error ? saveError.message : 'Profil kaydedilemedi. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <MarketHeader title="Profili Düzenle" compact onBack={() => router.back()} />
      <GuideScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Field label="GALERİ / PROFİL ADI" value={displayName} onChangeText={setDisplayName} placeholder="TK Motors" maxLength={32} />
        <Field
          label="KULLANICI ADI"
          value={username}
          onChangeText={(value) => setUsername(value.replace(/[^a-zA-Z0-9_]/g, ''))}
          placeholder="tkmotors"
          autoCapitalize="none"
          maxLength={20}
          prefix="@"
        />
        <LocationPicker label="ŞEHİR" value={city} onChange={setCity} provinceOnly placeholder="İl seç" />

        <Text style={styles.label}>OYUN DİLİ / GAME LANGUAGE</Text>
        <GuideTarget id="profile.edit.language"><View style={styles.languages}>
          <Pressable onPress={() => setSelectedLocale('tr')} style={[styles.language, selectedLocale === 'tr' && styles.languageActive]}><Text style={[styles.languageText, selectedLocale === 'tr' && styles.languageTextActive]}>Türkçe</Text></Pressable>
          <Pressable onPress={() => setSelectedLocale('en')} style={[styles.language, selectedLocale === 'en' && styles.languageActive]}><Text style={[styles.languageText, selectedLocale === 'en' && styles.languageTextActive]}>English</Text></Pressable>
        </View></GuideTarget>

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <GuideTarget id="profile.edit.save"><Pressable accessibilityRole="button" disabled={!canSave || busy} onPress={save} style={[styles.saveButton, (!canSave || busy) && styles.saveDisabled]}>
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.saveText}>Değişiklikleri Kaydet</Text>}
        </Pressable></GuideTarget>

        <PasswordSection />
      <RecoveryCodeSection />
        <TutorialSection onReset={() => router.replace('/')} />
      </GuideScrollView>
    </KeyboardAvoidingView>
  );
}

// İlk-ziyaret rehberini yeniden başlatır (tamamlanan adımları sıfırlar) ve ana sayfaya döner.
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
      <Text style={styles.hint}>İlk-ziyaret rehberini baştan gösterir; her sayfada tanıtım adımları yeniden açılır.</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={restart} style={[styles.passwordButton, busy && styles.saveDisabled]}>
        {busy ? <ActivityIndicator color={colors.brandBlue} /> : <Text style={styles.passwordButtonText}>Rehberi Yeniden Başlat</Text>}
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
      setError(e instanceof Error ? e.message : 'Şifre değiştirilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = current.length > 0 && next.length > 0 && confirm.length > 0 && !busy;

  return (
    <View style={styles.passwordSection}>
      <Text style={styles.sectionTitle}>Şifre Değiştir</Text>
      <PasswordField label="MEVCUT ŞİFRE" value={current} onChangeText={(t) => { setCurrent(t); setDone(false); }} placeholder="Mevcut şifren" />
      <PasswordField label="YENİ ŞİFRE" value={next} onChangeText={(t) => { setNext(t); setDone(false); }} placeholder={`En az ${MIN_PASSWORD_LENGTH} karakter, harf ve rakam`} />
      <PasswordField label="YENİ ŞİFRE (TEKRAR)" value={confirm} onChangeText={(t) => { setConfirm(t); setDone(false); }} placeholder="Yeni şifreyi tekrar gir" />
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
      const result = await regenerate({ currentPassword: current });
      if (!result.ok) { setError(result.error); return; }
      setCurrent('');
      setCode(result.recoveryCode);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kurtarma kodu yenilenemedi.');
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
          <PasswordField label="MEVCUT ŞİFRE" value={current} onChangeText={setCurrent} placeholder="Mevcut şifren" />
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
  inputWrap: { height: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
  prefix: { color: colors.brandBlue, fontSize: 13, fontWeight: '700' },
  input: { flex: 1, height: '100%', color: colors.text, fontSize: 13, paddingHorizontal: 4 },
  saveButton: { height: 50, marginTop: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.45 },
  saveText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 10, lineHeight: 15, marginBottom: spacing.sm },
  success: { color: colors.success, fontSize: 10, lineHeight: 15, marginBottom: spacing.sm, fontWeight: '700' },
  languages: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }, language: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, languageActive: { borderColor: colors.brandBlue, backgroundColor: '#EDF5F8' }, languageText: { color: colors.muted, fontSize: 10, fontWeight: '800' }, languageTextActive: { color: colors.brandBlue },
  recoveryHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginBottom: spacing.md },
  passwordSection: { marginTop: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginBottom: spacing.md },
  hint: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: spacing.md },
  passwordButton: { height: 48, marginTop: spacing.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  passwordButtonText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
});
