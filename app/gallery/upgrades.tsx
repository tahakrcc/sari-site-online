import { Redirect, useLocalSearchParams } from 'expo-router';
// Preserve old links without keeping a separate upgrade page.
export default function GalleryUpgradesRedirect() {
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  return <Redirect href={{ pathname: '/gallery/dashboard', params: focus ? { focus } : {} }} />;
}
