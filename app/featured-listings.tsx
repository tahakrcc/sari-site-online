import { FlatList, Pressable, View, ActivityIndicator } from 'react-native';
import { useIsFocused, usePathname } from 'expo-router';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { ListingCard } from '@/components/ui/ListingCard';
import { useShowcaseListings } from '@/hooks/useMarketData';
import { useSafeRouter } from '@/lib/navigation';
import { colors } from '@/constants/theme';

export default function FeaturedListingsScreen() {
  const router = useSafeRouter();
  const focused = useIsFocused();
  const pathname = usePathname();
  const feed = useShowcaseListings('promoted', focused || pathname.startsWith('/listing/'));
  return <ScreenSafeArea style={{ flex: 1, backgroundColor: colors.background }}>
    <MarketHeader title="Öne Çıkan İlanlar" compact onBack={() => router.back()} />
    <FlatList data={feed.items} keyExtractor={item => item.id}
      renderItem={({ item }) => <ListingCard listing={item} horizontal onPress={() => router.push(`/listing/${item.id}`)} />}
      onEndReached={() => feed.loadMore()} onEndReachedThreshold={0.5}
      ListEmptyComponent={<View style={{ padding: 24 }}><Text>{feed.isLoading ? 'İlanlar yükleniyor…' : 'Şu an öne çıkan ilan bulunmuyor.'}</Text></View>}
      ListFooterComponent={feed.isLoadingMore ? <ActivityIndicator /> : feed.canLoadMore
        ? <Pressable accessibilityRole="button" onPress={feed.loadMore} style={{ padding: 20 }}><Text>Daha fazla ilan</Text></Pressable> : null}
    />
  </ScreenSafeArea>;
}
