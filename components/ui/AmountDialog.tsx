import { AppModal as Modal } from '@/components/ui/AppModal';
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { LocalizedTextInput as TextInput } from "@/components/ui/LocalizedTextInput";
import { KeyboardSafeForm } from '@/components/ui/keyboard-safe-layout';

import { colors, spacing } from "@/constants/theme";
import { formatPrice } from "@/data/mock";
import { errorMessage } from '@/lib/errors';

type Props = {
  visible: boolean;
  title: string;
  hint?: string;
  initial?: number;
  cta?: string;
  onSubmit: (amount: number) => Promise<void> | void;
  onClose: () => void;
};

export function AmountDialog({
  visible,
  title,
  hint,
  initial,
  cta = "Kaydet",
  onSubmit,
  onClose,
}: Props) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wasVisible = useRef(false);

  useEffect(() => {
    if (visible && !wasVisible.current) {
      setValue(initial !== undefined ? String(initial) : "");
      setError("");
    }
    wasVisible.current = visible;
  }, [visible, initial]);

  const submit = async () => {
    if (busy) return;
    const amount = Number(value);
    if (!amount || amount <= 0) {
      setError("Geçerli bir tutar girin.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(amount);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <KeyboardSafeForm
          contentPadding={false}
          containerStyle={styles.modalSafe}
          contentContainerStyle={styles.modalContent}
          safeAreaEdges={['top', 'left', 'right', 'bottom']}
          showKeyboardToolbar
        >
        <View style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
          <TextInput
            accessibilityLabel={title}
            value={value}
            onChangeText={(t) => setValue(t.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            returnKeyType="done"
            onSubmitEditing={submit}
            placeholder="0"
            placeholderTextColor={colors.subtle}
            style={styles.input}
          />
          <Text style={styles.preview}>
            {value ? formatPrice(Number(value)) : " "}
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vazgeç"
              disabled={busy}
              onPress={onClose}
              style={[styles.button, styles.cancel, busy && styles.disabled]}
            >
              <Text style={styles.cancelText}>Vazgeç</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cta}
              disabled={busy}
              onPress={submit}
              style={[styles.button, styles.ok]}
            >
              <Text style={styles.okText}>{busy ? "…" : cta}</Text>
            </Pressable>
          </View>
        </View>
        </KeyboardSafeForm>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  modalSafe: { flex: 1 },
  modalContent: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  sheet: {
    width: "100%",
    maxWidth: 420,
    padding: spacing.lg,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  title: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  hint: { color: colors.muted, fontSize: 9, lineHeight: 14, marginTop: 4 },
  input: {
    minHeight: 50,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    fontSize: 18,
    fontWeight: "800",
  },
  preview: {
    minHeight: 14,
    color: colors.brandBlue,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 5,
  },
  error: { color: colors.danger, fontSize: 9, marginTop: spacing.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  button: {
    flex: 1, flexBasis: 140, minWidth: 0,
    minHeight: 44,
    paddingVertical: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  cancel: { borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  ok: { backgroundColor: colors.brandBlue },
  okText: { color: colors.surface, fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.5 },
});
