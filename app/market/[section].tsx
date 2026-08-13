import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { ClassifiedSectionScreen } from '@/components/ui/ClassifiedSectionScreen';
import { isClassifiedSection } from '@/data/classifieds';

export default function MarketSectionRoute() {
  const { section, category } = useLocalSearchParams<{ section: string; category?: string }>();
  if (!isClassifiedSection(section)) return <View />;
  return <ClassifiedSectionScreen section={section} initialCategory={category} />;
}
