import { AppModal as Modal } from '@/components/ui/AppModal';
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useAuthActions } from "@convex-dev/auth/react";

import { KeyboardSafeForm } from "@/components/ui/keyboard-safe-layout";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";
import { AppIcon } from "@/components/ui/AppIcon";
import { colors, radius, spacing } from "@/constants/theme";
import { useDeleteAccountMutation } from "@/hooks/api";
import { errorMessage } from '@/lib/errors';

const DELETE_CONFIRMATION = "HESABIMI SİL";
const ACCESSIBLE_DANGER = "#C43C3C";

export function AccountDeletionDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { signOut } = useAuthActions();
  const deleteAccount = useDeleteAccountMutation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");

  useEffect(() => {
    if (!visible) {
      setBusy(false);
      setError("");
      setConfirmation("");
    }
  }, [visible]);

  const close = () => {
    if (!busy) onClose();
  };

  const confirmDeleteAccount = async () => {
    if (busy || confirmation !== DELETE_CONFIRMATION) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccount({ confirm: DELETE_CONFIRMATION });
      await signOut();
    } catch (cause) {
      setError(errorMessage(cause, "Hesap silinemedi. Lütfen tekrar dene."));
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <KeyboardSafeForm
          contentPadding={false}
          containerStyle={styles.modalSafe}
          contentContainerStyle={styles.modalContent}
          safeAreaEdges={["top", "left", "right", "bottom"]}
          showKeyboardToolbar
        >
          <View style={styles.dialog}>
            <View style={styles.icon}>
              <AppIcon name="warning" size={24} color={ACCESSIBLE_DANGER} />
            </View>
            <Text style={styles.title}>Hesabını silmek istediğine emin misin?</Text>
            <Text selectable style={styles.message}>
              Aktif ilanların hemen kapanır ve yeniden açılmaz. Hesabını 30 gün içinde tekrar giriş yapıp onaylayarak kurtarabilirsin. Bu sürenin sonunda profilin anonimleştirilir, mesajlarda “Hesap kaldırıldı” görünür ve araçların silinmeden sistemin arşiv havuzuna taşınır.
            </Text>
            <Text style={styles.confirmPrompt}>
              Devam etmek için kutucuğa <Text style={styles.confirmPhrase}>{DELETE_CONFIRMATION}</Text> yazın:
            </Text>
            <TextInput
              accessibilityLabel="Hesap silme onay metni"
              style={styles.confirmInput}
              value={confirmation}
              onChangeText={setConfirmation}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => { void confirmDeleteAccount(); }}
              placeholder={DELETE_CONFIRMATION}
              placeholderTextColor={colors.subtle}
            />
            {error ? <Text selectable accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hesap silmeyi iptal et"
                disabled={busy}
                onPress={close}
                style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
              >
                <Text style={styles.cancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hesabı kalıcı olarak sil"
                accessibilityState={{ disabled: busy || confirmation !== DELETE_CONFIRMATION }}
                disabled={busy || confirmation !== DELETE_CONFIRMATION}
                onPress={() => { void confirmDeleteAccount(); }}
                style={({ pressed }) => [
                  styles.confirm,
                  confirmation !== DELETE_CONFIRMATION && styles.confirmDisabled,
                  pressed && styles.pressed,
                ]}
              >
                {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.confirmText}>Hesabı Sil</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardSafeForm>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.62)" },
  modalSafe: { flex: 1 },
  modalContent: { flexGrow: 1, justifyContent: "center", padding: spacing.lg },
  dialog: { width: "100%", maxWidth: 420, alignSelf: "center", padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.sm },
  icon: { width: 48, height: 48, alignSelf: "center", alignItems: "center", justifyContent: "center", borderRadius: 24, backgroundColor: "#FFF0F0" },
  title: { marginTop: spacing.md, color: colors.ink, fontSize: 16, fontWeight: "900", textAlign: "center" },
  message: { marginTop: spacing.sm, color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: "center" },
  confirmPrompt: { marginTop: spacing.md, color: colors.ink, fontSize: 10, textAlign: "center" },
  confirmPhrase: { fontWeight: "900" },
  confirmInput: { marginTop: spacing.sm, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, color: colors.ink, textAlign: "center", fontSize: 12, fontWeight: "700" },
  error: { marginTop: spacing.sm, color: ACCESSIBLE_DANGER, fontSize: 9, lineHeight: 14, textAlign: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  cancel: { flex: 1, flexBasis: 140, minWidth: 0, minHeight: 48, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.muted, fontSize: 10, fontWeight: "800" },
  confirm: { flex: 1, flexBasis: 140, minWidth: 0, minHeight: 48, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", backgroundColor: ACCESSIBLE_DANGER },
  confirmDisabled: { opacity: 0.5 },
  confirmText: { color: colors.surface, fontSize: 9, fontWeight: "900" },
  pressed: { opacity: 0.7 },
});
