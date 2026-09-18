import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AdminSection, AdminShell } from '@/components/admin/AdminShell';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors, spacing } from '@/constants/theme';
import { useAdminAccessActions, useAdminAccessStatus } from '@/hooks/api';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { errorMessage } from '@/lib/errors';

export default function AdminAccessScreen() {
  const status = useAdminAccessStatus();
  const { generateCode } = useAdminAccessActions();
  const [code, setCode] = useState('');
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const generatedOnEntry = useRef(false);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try { const result = await generateCode({}); setCode(result.code); setExpiresAt(result.expiresAt); }
    catch (error) { Alert.alert('Kod üretilemedi', errorMessage(error, 'Kod üretilemedi. Lütfen tekrar dene.')); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!status?.isPrivileged || generatedOnEntry.current) return;
    generatedOnEntry.current = true;
    void create();
  }, [status?.isPrivileged]);
  if (status === undefined) return <AdminShell title="Yönetici Girişi" loading />;
  if (!status.isPrivileged) return <AdminShell title="Yönetici Girişi" denied />;
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return <AdminShell title="Yönetici Girişi"><AdminSection title="Web paneli giriş kodu" hint="Yeni kod üretildiğinde önceki kod geçersiz olur. Kod tek kullanımlıdır.">
    {code && seconds > 0 ? <View style={styles.codeBox}><Text selectable style={styles.code}>{code.slice(0, 4)} {code.slice(4)}</Text><Text style={styles.remaining}>{seconds} saniye geçerli</Text><Pressable accessibilityLabel="Kodu kopyala" onPress={() => void Clipboard.setStringAsync(code)} style={styles.copy}><Text style={styles.copyText}>KODU KOPYALA</Text></Pressable></View> : <Text style={styles.note}>Aşağıdaki düğme 2 dakika geçerli yeni bir kod oluşturur.</Text>}
    <Pressable accessibilityLabel="Yeni yönetici kodu üret" disabled={busy} onPress={() => void create()} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>{busy ? 'ÜRETİLİYOR…' : 'YENİ 8 HANELİ KOD ÜRET'}</Text></Pressable>
    <Text style={styles.note}>Web panelinde kullanıcı adı ve şifreden sonra bu kodu gir. Başarılı giriş 30 dakika sürer.</Text>
  </AdminSection></AdminShell>;
}
const styles = StyleSheet.create({ codeBox: { alignItems: 'center', padding: spacing.xl, gap: spacing.sm, borderWidth: 1, borderColor: colors.primary, backgroundColor: '#FFFBEA' }, code: { color: colors.ink, fontSize: 30, fontWeight: '900', letterSpacing: 3 }, remaining: { color: colors.muted, fontSize: 10 }, copy: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.ink }, copyText: { color: colors.ink, fontSize: 9, fontWeight: '900' }, primary: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink }, primaryText: { color: colors.surface, fontSize: 10, fontWeight: '900' }, note: { color: colors.muted, fontSize: 10, lineHeight: 16 }, disabled: { opacity: 0.5 } });
