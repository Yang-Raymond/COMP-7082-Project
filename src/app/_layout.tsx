import AppShell from '@/components/AppShell';
import { stopOrphanedBackgroundUpdates } from '@/services/backgroundLocation';
import { useEffect } from 'react';

export default function RootLayout() {
  // Turn off GPS left running by a recording from before the app was killed or reloaded
  useEffect(() => {
    stopOrphanedBackgroundUpdates();
  }, []);

  return <AppShell />;
}