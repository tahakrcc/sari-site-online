import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { colors, spacing } from '@/constants/theme';
import { useAdminMfaActions, useAdminMfaStatus } from '@/hooks/api';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

type Enrollment = {
  secret: string;
  otpauthUri: string;
  recoveryCodes: string[];
  expiresAt: number;
};

export default function AdminMfaScreen() {
  const router = useRouter();
  const status = useAdminMfaStatus();
  const { beginEnrollment, confirmEnrollment, verifyChallenge } = useAdminMfaActions();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === undefined) return <AdminShell title="Admin Güvenliği" loading />;
  if (!status.isPrivileged) return <AdminShell title="Admin Güvenliği" denied />;

  const run = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await operation(); }
    catch (error) { Alert.alert('MFA işlemi başarısız', error instanceof Error ? error.message : 'İşlem tamamlanamadı.'); }
    finally { setBusy(false); }
  };

  const start = () => void run(async () => {
    const result = await beginEnrollment({ currentPassword: password });
    setEnrollment(result);
    setPassword('');
    setCode('');
  });

  const confirm = () => void run(async () => {
    await confirmEnrollment({ code });
    // TOTP sırrı ve tek seferlik kurtarma kodları doğrulamadan sonra bellekten silinir.
    setEnrollment(null);
    setCode('');
    Alert.alert('MFA etkin', 'Bu oturum 12 saat boyunca admin işlemleri için doğrulandı.');
  });

  const challenge = () => void run(async () => {
    const result = await verifyChallenge({ code });
    setCode('');
    Alert.alert('Doğrulandı', `Kalan kurtarma kodu: ${result.recoveryCodesRemaining}`);
  });

  return (
    <AdminShell title="Admin Güvenliği">
      <AdminSection title="Zorunlu iki aşamalı doğrulama" hint="Kodlar cihazda saklanmaz. Authenticator uygulamanızdaki 6 haneli kodu veya tek kullanımlık kurtarma kodunu girin.">
        <Text style={styles.status}>{status.role.toUpperCase()} · {status.verified ? 'OTURUM DOĞRULANDI' : status.enabled ? 'DOĞRULAMA GEREKLİ' : 'KURULUM GEREKLİ'}</Text>
        {status.verifiedUntil ? <Text style={styles.hint}>Geçerlilik: {new Date(status.verifiedUntil).toLocaleString('tr-TR')}</Text> : null}
        {status.verified ? (
          <Pressable accessibilityLabel="Yönetim merkezine gir" onPress={() => router.replace('/admin')} style={styles.primary}>
            <Text style={styles.primaryText}>YÖNETİM MERKEZİNE GİR</Text>
          </Pressable>
        ) : status.enabled ? (
          <>
            <TextInput accessibilityLabel="Authenticator veya kurtarma kodu" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="123456 veya ABCD-EFGH" placeholderTextColor={colors.subtle} style={styles.input} />
            <Pressable accessibilityLabel="MFA kodunu doğrula" disabled={busy || code.trim().length < 6} onPress={challenge} style={[styles.primary, (busy || code.trim().length < 6) && styles.disabled]}>
              <Text style={styles.primaryText}>DOĞRULA</Text>
            </Pressable>
            <Text style={styles.hint}>Kurtarma kodları tek kullanımlıktır. Kalan: {status.recoveryCodesRemaining}</Text>
          </>
        ) : enrollment ? (
          <>
            <Text style={styles.warning}>Bu bilgileri şimdi authenticator uygulamana ekle ve kurtarma kodlarını güvenli bir yerde sakla. Onaydan sonra TOTP sırrı tekrar gösterilmez.</Text>
            <Text style={styles.label}>MANUEL KURULUM ANAHTARI</Text>
            <Text selectable style={styles.secret}>{enrollment.secret}</Text>
            <Text style={styles.label}>KURTARMA KODLARI</Text>
            <Text selectable style={styles.codes}>{enrollment.recoveryCodes.join('\n')}</Text>
            <TextInput accessibilityLabel="Authenticator doğrulama kodu" value={code} onChangeText={(value) => setCode(value.replace(/\D/gu, '').slice(0, 6))} keyboardType="number-pad" placeholder="6 haneli kod" placeholderTextColor={colors.subtle} style={styles.input} />
            <Pressable accessibilityLabel="MFA kurulumunu tamamla" disabled={busy || code.length !== 6} onPress={confirm} style={[styles.primary, (busy || code.length !== 6) && styles.disabled]}>
              <Text style={styles.primaryText}>KURULUMU TAMAMLA</Text>
            </Pressable>
          </>
        ) : (
          <>
            <TextInput accessibilityLabel="Mevcut şifre" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="Mevcut şifren" placeholderTextColor={colors.subtle} style={styles.input} />
            <Pressable accessibilityLabel="MFA kurulumunu başlat" disabled={busy || password.length < 1} onPress={start} style={[styles.primary, (busy || password.length < 1) && styles.disabled]}>
              <Text style={styles.primaryText}>AUTHENTICATOR KURULUMUNU BAŞLAT</Text>
            </Pressable>
          </>
        )}
      </AdminSection>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  status: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  hint: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  warning: { color: colors.danger, fontSize: 10, lineHeight: 16, fontWeight: '700' },
  label: { color: colors.subtle, fontSize: 8, fontWeight: '900', marginTop: spacing.sm },
  secret: { color: colors.ink, fontSize: 13, letterSpacing: 1, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  codes: { color: colors.ink, fontSize: 12, lineHeight: 20, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  input: { minHeight: 46, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 12 },
  primary: { minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  primaryText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  disabled: { opacity: 0.5 },
});
