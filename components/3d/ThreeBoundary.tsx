import { Component, ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';

// 3D (expo-gl / three) render'ı bir cihazda/sürümde başarısız olursa TÜM uygulamayı
// çökertmesin diye kullanılan hata sınırı. Başarısızlıkta sade bir yer tutucu gösterir.
// r3f Canvas'ını SARMALAMAK için kullanılır: <ThreeBoundary><Canvas/></ThreeBoundary>.
export class ThreeBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode; label?: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    /* sessiz: 3D kritik değil, uygulama çalışmaya devam etmeli */
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <View style={styles.fallback}>
        <Text style={styles.text}>{this.props.label ?? '3D önizleme kullanılamıyor'}</Text>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DDE3E7', padding: 12 },
  text: { color: colors.muted, fontSize: 10, fontWeight: '700', textAlign: 'center' },
});
