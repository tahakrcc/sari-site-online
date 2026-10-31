import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { Component, ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { reportAppError } from '@/lib/operationalReporter';
import { BrandMark } from '@/components/ui/BrandMark';

type Props = { children: ReactNode };
type State = { hasError: boolean };

// Kök hata sınırı: bir ekran render sırasında beklenmedik bir hata fırlatırsa
// uygulamanın tümü çökmez; kullanıcıya kurtarma ekranı gösterilir. Mağaza
// dağıtımında tek bir render hatasının uygulamayı kapatmasını önler.
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    reportAppError('render-boundary', error, 'render');
  }

  private reset = () => this.setState({ hasError: false });

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={styles.screen}>
        <BrandMark size={72} />
        <Text style={styles.title}>Bir sorun oluştu</Text>
        <Text style={styles.body}>
          Beklenmeyen bir hata nedeniyle bu ekran yüklenemedi. Tekrar denemek için aşağıdaki
          düğmeye dokun.
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Tekrar dene" onPress={this.reset} style={styles.button}>
          <Text style={styles.buttonText}>TEKRAR DENE</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.background },
  title: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: spacing.lg },
  body: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: spacing.sm, maxWidth: 320 },
  button: { marginTop: spacing.xl, paddingHorizontal: spacing.xl, minHeight: 48, paddingVertical: 12, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  buttonText: { color: colors.surface, fontSize: 13, fontWeight: '900', letterSpacing: 0.5 },
});
