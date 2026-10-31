import { Redirect } from 'expo-router';

// Preserve old notification/deep links without exposing the removed history screen.
export default function EventsScreen() {
  return <Redirect href="/inventory" />;
}
