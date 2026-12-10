// Gerbang pembaruan: blokir hanya jika server menyatakan build native terlalu
// lama; gagal cek konfigurasi = fail-open (offline tetap bisa pakai app).
// OTA self-hosted dicek terpisah dan tidak pernah memblokir.
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Pressable,
  Text,
  View,
} from 'react-native';
import { apiFetch } from '../api/client';
import { needsForcedUpdate, versionFromSources, type AppConfig } from '../update/gate';

export default function UpdateGate({ children }: { children: ReactNode }) {
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  const [otaAvailable, setOtaAvailable] = useState(false);
  const [otaDismissed, setOtaDismissed] = useState(false);
  const [applying, setApplying] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const checking = useRef(false);

  // Nomor build native tidak berubah selama app berjalan. Manifest native
  // didahulukan: nilainya dari binary terpasang, bukan konfigurasi OTA.
  const currentVersion = versionFromSources({
    platform: Constants.platform,
    expoConfig: Constants.expoConfig,
  });

  const checkOta = useCallback(async () => {
    // Development / Expo Go: expo-updates nonaktif dan API-nya menolak.
    if (__DEV__ || !Updates.isEnabled) return;
    try {
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) setOtaAvailable(true);
    } catch (err) {
      console.warn('[update] cek OTA gagal', err);
    }
  }, []);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const config = await apiFetch<AppConfig>('/config');
      setCfg(config);
      // Build terlalu lama: update native yang menang, OTA tidak berguna.
      if (needsForcedUpdate(currentVersion, config)) return;
      await checkOta();
    } catch (err) {
      // Offline / server bermasalah: app tetap dirender (fail-open).
      console.warn('[update] cek konfigurasi gagal', err);
    } finally {
      checking.current = false;
    }
  }, [checkOta, currentVersion]);

  useEffect(() => {
    void check();
  }, [check]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => sub.remove();
  }, [check]);

  const applyOta = async () => {
    if (applying) return;
    setApplying(true);
    try {
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch (err) {
      console.warn('[update] gagal memasang OTA', err);
    } finally {
      setApplying(false);
    }
  };

  const forced = cfg !== null && needsForcedUpdate(currentVersion, cfg);
  if (forced && cfg) {
    const canDownload = cfg.apkUrl.trim().length > 0;
    return (
      <View className="flex-1 items-center justify-center gap-gutter-lg bg-light-background px-page-margin">
        <Ionicons name="cloud-download-outline" size={48} color="#047857" />
        <Text className="text-center font-headline text-headline-lg text-navy-header">
          Harus update untuk melanjutkan
        </Text>
        <Text className="text-center font-body text-body-md text-light-on-surface-variant">
          Versi aplikasi ini sudah tidak didukung. Unduh pembaruan terbaru untuk melanjutkan.
        </Text>
        <Text className="text-center font-body text-body-sm text-light-outline">
          Versi terpasang: build {currentVersion} · minimum: {cfg.minNativeVersion}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Unduh Pembaruan"
          disabled={!canDownload}
          onPress={() => {
            setDownloadError(false);
            Linking.openURL(cfg.apkUrl).catch((err: unknown) => {
              console.warn('[update] gagal membuka tautan APK', err);
              setDownloadError(true);
            });
          }}
          className={`w-full flex-row items-center justify-center gap-2 rounded bg-light-primary px-gutter-lg py-gutter-md ${
            canDownload ? 'active:opacity-90' : 'opacity-50'
          }`}
        >
          <Ionicons name="download-outline" size={18} color="#FFFFFF" />
          <Text className="font-label text-label-lg text-light-on-primary">Unduh Pembaruan</Text>
        </Pressable>
        {canDownload ? null : (
          <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
            Hubungi admin untuk tautan pembaruan.
          </Text>
        )}
        {downloadError ? (
          <Text className="text-center font-body text-body-sm text-light-error">
            Gagal membuka tautan unduhan.
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View className="flex-1">
      {children}
      {otaAvailable && !otaDismissed ? (
        <View className="absolute inset-x-0 bottom-0 border-t border-light-outline-variant bg-light-surface-container-lowest px-page-margin py-gutter-md shadow-lg">
          <View className="flex-row items-center gap-gutter-sm">
            <Ionicons name="cloud-download-outline" size={18} color="#047857" />
            <Text className="flex-1 font-label text-label-md text-navy-header">
              Update tersedia
            </Text>
          </View>
          <View className="mt-gutter-sm flex-row gap-gutter-sm">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Muat Ulang"
              disabled={applying}
              onPress={applyOta}
              className={`flex-1 flex-row items-center justify-center gap-2 rounded bg-light-primary px-gutter-md py-gutter-sm ${
                applying ? 'opacity-50' : 'active:opacity-90'
              }`}
            >
              {applying ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
              )}
              <Text className="font-label text-label-md text-light-on-primary">Muat Ulang</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nanti"
              disabled={applying}
              onPress={() => setOtaDismissed(true)}
              className="items-center justify-center rounded border border-light-outline-variant px-gutter-md py-gutter-sm active:opacity-90"
            >
              <Text className="font-label text-label-md text-light-on-surface-variant">Nanti</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
