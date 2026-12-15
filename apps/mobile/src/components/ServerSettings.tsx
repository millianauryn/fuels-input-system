// Pengaturan alamat server API (build trial): tampil hanya bila
// EXPO_PUBLIC_ALLOW_SERVER_CONFIG=1. Dipakai di layar login dan menu akun.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import {
  ALLOW_SERVER_CONFIG,
  getApiBaseUrl,
  normalizeServerUrl,
  useServerConfigStore,
} from '../store/serverConfig';

export default function ServerSettings() {
  const setBaseUrl = useServerConfigStore((s) => s.setBaseUrl);
  const resetBaseUrl = useServerConfigStore((s) => s.reset);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(() => getApiBaseUrl());
  const [error, setError] = useState<string | null>(null);

  if (!ALLOW_SERVER_CONFIG) return null;

  const save = () => {
    const normalized = normalizeServerUrl(url);
    if (!normalized) {
      setError('Alamat server tidak valid (http:// atau https://).');
      return;
    }
    setBaseUrl(normalized);
    setUrl(normalized);
    setError(null);
  };

  const reset = async () => {
    await resetBaseUrl();
    setUrl(getApiBaseUrl());
    setError(null);
  };

  return (
    <View className="gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Pengaturan Server"
        onPress={() => setOpen((value) => !value)}
        className="flex-row items-center justify-between gap-gutter-sm active:opacity-60"
      >
        <View className="flex-row items-center gap-gutter-sm">
          <Ionicons name="server-outline" size={18} color="#64748B" />
          <Text className="font-label text-label-md text-navy-header">Pengaturan Server</Text>
        </View>
        <Text
          numberOfLines={1}
          className="flex-1 text-right font-mono text-label-sm text-light-on-surface-variant"
        >
          {getApiBaseUrl()}
        </Text>
      </Pressable>

      {open ? (
        <View className="gap-gutter-sm">
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://contoh.trycloudflare.com"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Alamat Server"
            className="min-h-11 rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface"
          />
          {error ? (
            <Text accessibilityRole="alert" className="font-body text-body-sm text-light-error">
              {error}
            </Text>
          ) : null}
          <View className="flex-row gap-gutter-sm">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Simpan Server"
              onPress={save}
              className="flex-1 items-center rounded bg-light-primary px-gutter-md py-gutter-sm active:opacity-90"
            >
              <Text className="font-label text-label-md text-light-on-primary">Simpan</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reset Server"
              onPress={() => void reset()}
              className="flex-1 items-center rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm active:bg-light-surface-container-low"
            >
              <Text className="font-label text-label-md text-light-on-surface">Reset</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
