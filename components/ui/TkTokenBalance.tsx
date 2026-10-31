import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { useSafeRouter } from '@/lib/navigation';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

const coin = require('@/assets/images/currencies/tk-token.png');
const seal = require('@/assets/images/currencies/tk-weekly-seal.png');

export function TkTokenBalance({ enabled = true, variant }: { enabled?: boolean; variant: 'home' | 'profile' }) {
  const router = useSafeRouter();
  const wallet = useQuery(api.tkShop.summary, enabled ? {} : 'skip');

  if (!wallet) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${wallet.balance.toLocaleString(runtimeLocaleTag())} TK Jetonu. Koleksiyon mağazasını aç`}
      onPress={() => router.push('/tk-shop')}
      style={({ pressed }) => [
        styles.shell,
        variant === 'home' ? styles.home : styles.profile,
        pressed && styles.pressed,
      ]}
    >
      <Image source={coin} style={variant === 'home' ? styles.homeCoin : styles.profileCoin} resizeMode="contain" />
      <View style={styles.copy}>
        <Text style={styles.label}>TK JETONU</Text>
        <Text style={styles.value}>{wallet.balance.toLocaleString(runtimeLocaleTag())}</Text>
      </View>
      {wallet.seals > 0 ? <View style={styles.seal}><Image source={seal} style={styles.sealImage} resizeMode="contain" /><Text style={styles.sealText}>{wallet.seals}</Text></View> : null}
      <AppIcon name="right" size={13} color="#FFDE8C" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#B98A2D',
    backgroundColor: '#112925',
  },
  home: { minHeight: 44, marginHorizontal: 16, marginTop: 6, paddingHorizontal: 10 },
  profile: { minHeight: 48, marginTop: 12, paddingHorizontal: 10, borderRadius: 6 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
  homeCoin: { width: 34, height: 34 },
  profileCoin: { width: 38, height: 38 },
  copy: { flex: 1, marginLeft: 7 },
  label: { color: '#D6AD55', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  value: { color: '#FFF4D6', fontSize: 15, fontWeight: '900', marginTop: 1 },
  seal: { marginRight: 9, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 10, backgroundColor: '#243B34', flexDirection: 'row', alignItems: 'center' },
  sealImage: { width: 22, height: 22 },
  sealText: { color: '#FFF1C8', fontSize: 10, fontWeight: '900', marginLeft: 2 },
});
