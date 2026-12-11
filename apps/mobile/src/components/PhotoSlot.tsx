// Kartu bukti foto: tombol Kamera / Pilih File, pratinjau thumbnail, dan badge terunggah.
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, Text, View } from 'react-native';
import { compressImage } from '../images/compress';

export type PhotoSlotProps = {
  label: string;
  hint?: string;
  value?: string;
  onPick: (uri: string) => void;
  disabled?: boolean;
};

export default function PhotoSlot({ label, hint, value, onPick, disabled }: PhotoSlotProps) {
  const [busy, setBusy] = useState(false);
  const locked = disabled || busy;

  const pick = async (source: 'camera' | 'library') => {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Izin diperlukan',
        source === 'camera' ? 'Akses kamera diperlukan.' : 'Akses galeri diperlukan.',
      );
      return;
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;

    setBusy(true);
    try {
      onPick(await compressImage(asset.uri, asset.width, asset.height));
    } catch {
      Alert.alert('Gagal memproses foto', 'Coba pilih foto lain.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="flex flex-col gap-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md shadow-sm">
      <View className="flex flex-row items-center justify-between gap-gutter-sm">
        <Text className="flex-1 font-title text-title-sm text-navy-header">{label}</Text>
        {value ? (
          <View className="flex flex-row items-center gap-1 rounded-full border border-emerald-border bg-emerald-tint px-2.5 py-0.5">
            <Ionicons name="checkmark-circle" size={14} color="#065F46" />
            <Text className="font-label text-label-sm text-on-emerald-tint">Terunggah</Text>
          </View>
        ) : null}
      </View>

      {value ? (
        <View className="flex flex-row items-center gap-gutter-md rounded border border-dashed border-emerald-brand bg-light-surface-container-low p-gutter-sm">
          <View className="h-24 w-32 overflow-hidden rounded-sm border border-light-outline-variant">
            <Image
              source={{ uri: value }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="contain"
              accessibilityLabel={label}
            />
          </View>
          <View className="flex-1 flex flex-col gap-0.5">
            <Text className="font-label text-label-md text-navy-header" numberOfLines={1}>
              Foto siap diunggah
            </Text>
            {hint ? (
              <Text className="font-body text-body-sm text-light-on-surface-variant">{hint}</Text>
            ) : null}
          </View>
        </View>
      ) : hint ? (
        <Text className="font-body text-body-sm text-light-on-surface-variant">{hint}</Text>
      ) : null}

      <View className="flex flex-row gap-gutter-sm">
        <Pressable
          accessibilityRole="button"
          disabled={locked}
          onPress={() => void pick('camera')}
          className={`flex-1 flex flex-row items-center justify-center gap-1.5 rounded px-gutter-md py-gutter-sm ${
            locked ? 'bg-light-surface-container' : 'bg-light-primary active:opacity-90'
          }`}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="camera-outline" size={18} color={locked ? '#475569' : '#FFFFFF'} />
          )}
          <Text className={`font-label text-label-md ${locked ? 'text-light-on-surface-variant' : 'text-light-on-primary'}`}>
            Kamera
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={locked}
          onPress={() => void pick('library')}
          className="flex-1 flex flex-row items-center justify-center gap-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm active:bg-light-surface-container-low"
        >
          <Ionicons name="folder-open-outline" size={18} color="#475569" />
          <Text className="font-label text-label-md text-light-on-surface">Pilih File</Text>
        </Pressable>
      </View>
    </View>
  );
}
