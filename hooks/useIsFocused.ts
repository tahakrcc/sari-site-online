import { useState, useEffect } from 'react';
import { useNavigation } from 'expo-router';

export function useIsFocused() {
  const navigation = useNavigation();
  
  const [isFocused, setIsFocused] = useState(() => {
    if (navigation && typeof navigation.isFocused === 'function') {
      return navigation.isFocused();
    }
    return true; // Varsayılan olarak true yapıyoruz ki null durumunda renderlansın
  });

  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') {
      return;
    }

    const unsubscribeFocus = navigation.addListener('focus', () => setIsFocused(true));
    const unsubscribeBlur = navigation.addListener('blur', () => setIsFocused(false));

    if (typeof navigation.isFocused === 'function') {
      const current = navigation.isFocused();
      setIsFocused((prev) => (prev !== current ? current : prev));
    }

    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation]);

  return isFocused;
}
