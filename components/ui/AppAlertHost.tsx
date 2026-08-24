import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { AppAlertRequest, subscribeToAppAlerts } from '@/lib/localizedAlert';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

export function AppAlertHost() {
  const [request, setRequest] = useState<AppAlertRequest | null>(null);

  useEffect(() => subscribeToAppAlerts(setRequest), []);

  if (!request) return null;

  const destructive = request.buttons.some((button) => button.style === 'destructive');
  const close = () => {
    setRequest(null);
    request.options?.onDismiss?.();
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (request.options?.cancelable !== false) close();
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.dialog} accessibilityRole="alert">
          <View style={[styles.icon, destructive && styles.iconDestructive]}>
            <AppIcon
              name={destructive ? 'warning' : 'info'}
              size={24}
              color={destructive ? colors.danger : colors.brandBlue}
            />
          </View>
          <Text style={[styles.eyebrow, destructive && styles.eyebrowDestructive]}>
            {destructive ? 'İŞLEM ONAYI' : 'SARI SİTE ONLINE'}
          </Text>
          <Text style={styles.title}>{request.title}</Text>
          {request.message ? <Text style={styles.message}>{request.message}</Text> : null}
          <View style={[styles.actions, request.buttons.length > 2 && styles.actionsStacked]}>
            {request.buttons.map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';
              return (
                <Pressable
                  key={`${button.text ?? 'button'}-${index}`}
                  accessibilityLabel={button.text}
                  onPress={() => {
                    setRequest(null);
                    button.onPress?.();
                  }}
                  style={[
                    styles.button,
                    isCancel ? styles.cancelButton : styles.primaryButton,
                    isDestructive && styles.destructiveButton,
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      isCancel ? styles.cancelButtonText : styles.primaryButtonText,
                    ]}
                  >
                    {(button.text ?? 'Tamam').toLocaleUpperCase('tr-TR')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    padding: spacing.xl,
    borderTopWidth: 4,
    borderTopColor: colors.primary,
    backgroundColor: colors.surface,
  },
  icon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CADCE5',
    backgroundColor: '#F4F8FA',
  },
  iconDestructive: { borderColor: '#E8BABA', backgroundColor: '#FFF5F5' },
  eyebrow: {
    color: colors.brandBlue,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginTop: spacing.lg,
  },
  eyebrowDestructive: { color: colors.danger },
  title: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 4 },
  message: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  actionsStacked: { flexDirection: 'column' },
  button: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  cancelButton: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  primaryButton: { backgroundColor: colors.brandBlue },
  destructiveButton: { backgroundColor: colors.danger },
  buttonText: { fontSize: 10, fontWeight: '900', textAlign: 'center' },
  cancelButtonText: { color: colors.ink },
  primaryButtonText: { color: colors.surface },
});
