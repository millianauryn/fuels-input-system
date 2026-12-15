import '../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { SourceSans3_400Regular } from '@expo-google-fonts/source-sans-3/400Regular';
import { SourceSans3_600SemiBold } from '@expo-google-fonts/source-sans-3/600SemiBold';
import { SourceSans3_700Bold } from '@expo-google-fonts/source-sans-3/700Bold';
import { SourceCodePro_600SemiBold } from '@expo-google-fonts/source-code-pro/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient } from '../src/api/queryClient';
import UpdateGate from '../src/components/UpdateGate';
import { initDb } from '../src/db/client';
import { startSyncTriggers } from '../src/sync/engine';
import { useAuthStore } from '../src/store/auth';
import { useServerConfigStore } from '../src/store/serverConfig';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    SourceSans3_400Regular,
    SourceSans3_600SemiBold,
    SourceSans3_700Bold,
    SourceCodePro_600SemiBold,
  });

  const segments = useSegments();
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const hydrated = useAuthStore((s) => s.hydrated);
  const hydrate = useAuthStore((s) => s.hydrate);
  const refreshMe = useAuthStore((s) => s.refreshMe);
  const serverHydrated = useServerConfigStore((s) => s.hydrated);
  const hydrateServer = useServerConfigStore((s) => s.hydrate);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    // Server dulu: panggilan API (/config, /me, sync) tidak boleh memakai
    // URL default sebelum URL tersimpan selesai dibaca.
    void hydrateServer().then(() => hydrate());
  }, [hydrateServer, hydrate]);

  // Siapkan database lokal + pemicu sync (koneksi kembali, app aktif) setelah
  // URL server siap.
  useEffect(() => {
    if (!serverHydrated) return;
    initDb();
    return startSyncTriggers();
  }, [serverHydrated]);

  // Segarkan kartu kendaraan dari /me saat app dibuka dan setiap kembali aktif.
  useEffect(() => {
    if (!serverHydrated || !hydrated || !token) return;
    void refreshMe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshMe();
    });
    return () => sub.remove();
  }, [serverHydrated, hydrated, token, refreshMe]);

  // Gate auth: belum login → login, sudah login → tabs.
  useEffect(() => {
    if (!hydrated) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!token && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (token && inAuthGroup) {
      router.replace('/beranda');
    }
  }, [hydrated, token, segments, router]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  if (!serverHydrated) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <UpdateGate>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="(auth)/login" />
            <Stack.Screen name="detail/[id]" />
          </Stack>
        </UpdateGate>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
