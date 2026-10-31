import { AppModal as Modal } from '@/components/ui/AppModal';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, shadow, spacing } from '@/constants/theme';
import { AppAlertRequest, subscribeToAppAlerts } from '@/lib/localizedAlert';
import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

type AlertTone = 'success' | 'danger' | 'warning' | 'info';

function alertTone(request: AppAlertRequest): AlertTone {
  const text = `${request.title} ${request.message ?? ''}`;
  if (request.buttons.some((button) => button.style === 'destructive')) return 'warning';
  if (/yayınlandı|tamamlandı|başarılı|alındı|eklendi|kopyalandı|güncellendi/iu.test(text)) return 'success';
  if (/başarısız|hata|yüklenemedi|bulunamadı|tamamlanamadı|yayınlanamadı|alınamadı|bağlan/iu.test(text)) return 'danger';
  if (/uyarı|emin misin|onay|ücret|yetersiz|dolu|kaldır|iptal|çıkış/iu.test(text)) return 'warning';
  return 'info';
}

const toneStyles: Record<AlertTone, { color: string; soft: string; label: string; icon: AppIconName }> = {
  success: { color: colors.success, soft: colors.successSoft, label: 'İŞLEM TAMAMLANDI', icon: 'verified' },
  danger: { color: colors.danger, soft: '#FFF2F2', label: 'BİR SORUN OLUŞTU', icon: 'warning' },
  warning: { color: colors.primaryDark, soft: '#FFF9DE', label: 'DİKKAT', icon: 'warning' },
  info: { color: colors.brandBlue, soft: colors.infoSoft, label: 'SARI ARABA', icon: 'info' },
};

export function AppAlertHost() {
  const [queue, setQueue] = useState<AppAlertRequest[]>([]);

  useEffect(() => subscribeToAppAlerts((request) => {
    setQueue((current) => [...current, request]);
  }), []);

  const request = queue[0];
  if (!request) return null;

  const tone = alertTone(request);
  const appearance = toneStyles[tone];
  const dismiss = () => {
    setQueue((current) => current.slice(1));
    request.options?.onDismiss?.();
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (request.options?.cancelable === true) dismiss();
      }}
    >
      <ModalScrollArea style={styles.overlay}>
        {request.options?.cancelable === true ? (
          <Pressable
            accessibilityLabel="Uyarıyı kapat"
            onPress={dismiss}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={[styles.dialog, { borderTopColor: appearance.color }]} accessibilityRole="alert">
          <View style={[styles.icon, { borderColor: appearance.color, backgroundColor: appearance.soft }]}>
            <AppIcon
              name={appearance.icon}
              size={24}
              color={appearance.color}
            />
          </View>
          <Text style={[styles.eyebrow, { color: appearance.color }]}>
            {appearance.label}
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
                    setQueue((current) => current.slice(1));
                    button.onPress?.();
                  }}
                  style={[
                    styles.button,
                    request.buttons.length > 2 && { flexBasis: 'auto', flexGrow: 0 },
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
      </ModalScrollArea>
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
    borderRadius: radius.lg,
    ...shadow,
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
  eyebrow: {
    color: colors.brandBlue,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: spacing.lg,
  },
  title: { color: colors.ink, fontSize: 20, fontWeight: '900', lineHeight: 26, marginTop: 4 },
  message: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  actionsStacked: { flexDirection: 'column' },
  button: {
    flexGrow: 1,
    flexBasis: 0,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  cancelButton: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  primaryButton: { backgroundColor: colors.brandBlue },
  destructiveButton: { backgroundColor: colors.danger },
  buttonText: { fontSize: 12, fontWeight: '900', textAlign: 'center' },
  cancelButtonText: { color: colors.ink },
  primaryButtonText: { color: colors.surface },
});
