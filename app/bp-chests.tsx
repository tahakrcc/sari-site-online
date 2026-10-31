import { useEffect } from 'react';
import { useSafeRouter } from '@/lib/navigation';

export default function ChestInventoryRedirect() {
  const router = useSafeRouter();
  useEffect(() => { router.dismissTo('/tk-shop'); }, [router]);
  return null;
}
