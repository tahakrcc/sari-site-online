import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, radius, spacing } from '@/constants/theme';
import { usePlayerStore } from '@/store/player';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export default function EditProfileScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const updateProfile = useMutation(api.players.updateProfile);
  const [displayName, setDisplayName] = useState(player.displayName);
  const [username, setUsername] = useState(player.username);
  const [city, setCity] = useState(player.city);

  const canSave = displayName.trim().length >= 2 && city.trim().length >= 2;

  const save = async () => {
    if (!canSave) return;
    await updateProfile({ displayName: displayName.trim(), city: city.trim() });
    router.back();
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <MarketHeader title="Profili Düzenle" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarPreview}><Text style={styles.avatarText}>{player.avatarInitials}</Text></View>
        <Text style={styles.note}>Profil fotoğrafı yükleme, dosya depolama bağlantısı kurulduğunda eklenecek.</Text>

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
        <Field label="ŞEHİR" value={city} onChangeText={setCity} placeholder="İstanbul" maxLength={30} />

        <Pressable disabled={!canSave} onPress={save} style={[styles.saveButton, !canSave && styles.saveDisabled]}>
          <Text style={styles.saveText}>Değişiklikleri Kaydet</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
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
  avatarPreview: { width: 72, height: 72, alignSelf: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: '#B9CFDB', backgroundColor: '#EDF4F7', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.brandBlue, fontSize: 18, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.xl },
  fieldGroup: { marginBottom: spacing.lg },
  label: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.7, marginBottom: 6 },
  inputWrap: { height: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
  prefix: { color: colors.brandBlue, fontSize: 13, fontWeight: '700' },
  input: { flex: 1, height: '100%', color: colors.text, fontSize: 13, paddingHorizontal: 4 },
  saveButton: { height: 50, marginTop: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.brandBlue, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.45 },
  saveText: { color: colors.surface, fontSize: 12, fontWeight: '700' },
});
