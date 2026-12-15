// Layar input pengisian BBM: form KM, liter, biaya, dan 3 bukti foto.
// Simpan ke antrean lokal lewat saveRefuel, lalu buka detail record.
import type { PhotoSlot, RefuelInput } from '@catat/shared';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import KeyboardSafeArea from '../../src/components/KeyboardSafeArea';
import PhotoSlotField from '../../src/components/PhotoSlot';
import { getLocalRefuels } from '../../src/db/client';
import {
  fmtKm,
  formatThousandsInput,
  jarakTempuh,
  nextRefuelAt,
  parseDecimalInput,
  parseIntInput,
  uuid4,
  validateRefuelForm,
} from '../../src/form/refuelForm';
import { useAuthStore } from '../../src/store/auth';
import { saveRefuel, getExpectedKmStart, getPreviousEndPhotoUri, syncNow } from '../../src/sync/engine';

const PHOTO_ERROR_KEYS: Record<PhotoSlot, string> = {
  start: 'photoStart',
  end: 'photoEnd',
  receipt: 'photoReceipt',
};

/** Titik lokasi saat input; izin ditolak/GPS mati → null, pengisian tetap tersimpan. */
async function readLocation(): Promise<{ latitude: number | null; longitude: number | null }> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { latitude: null, longitude: null };
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch {
    return { latitude: null, longitude: null };
  }
}

export default function InputScreen() {
  const router = useRouter();
  const vehicle = useAuthStore((s) => s.vehicle);

  const [kmStart, setKmStart] = useState('');
  const [kmEnd, setKmEnd] = useState('');
  const [liters, setLiters] = useState('');
  const [cost, setCost] = useState('');
  const [photos, setPhotos] = useState<Partial<Record<PhotoSlot, string>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Masuk layar: field dikosongkan, lalu KM awal diisi KM akhir pengisian
  // sebelumnya (atau 0 untuk akun baru / tanpa data).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setKmStart('');
      setKmEnd('');
      setLiters('');
      setCost('');
      setPhotos({});
      setErrors({});
      void getExpectedKmStart().then((km) => {
        if (active) setKmStart(String(km));
      });
      // Foto KM awal = foto KM akhir pengisian sebelumnya; tetap bisa diganti.
      const previousEndPhoto = getPreviousEndPhotoUri();
      if (previousEndPhoto) setPhotos({ start: previousEndPhoto });
      return () => {
        active = false;
      };
    }, []),
  );

  const kmStartNumber = parseIntInput(kmStart);
  const kmEndNumber = parseIntInput(kmEnd);
  const litersNumber = parseDecimalInput(liters);
  const jarak = jarakTempuh(kmStartNumber, kmEndNumber);
  const efficiency = litersNumber > 0 && jarak > 0 ? (jarak / litersNumber).toFixed(1).replace('.', ',') : null;
  const liveCalcText = `Jarak Tempuh: ${fmtKm(jarak)}${efficiency ? ` • Estimasi: ${efficiency} km/L` : ''}`;

  const setPhoto = (slot: PhotoSlot, uri: string) => {
    setPhotos((current) => ({ ...current, [slot]: uri }));
    setErrors((current) => {
      const next = { ...current };
      delete next[PHOTO_ERROR_KEYS[slot]];
      return next;
    });
  };

  const onSubmit = async () => {
    if (saving) return;
    if (!vehicle) {
      Alert.alert(
        'Belum ada mobil',
        'Akun ini belum ditugaskan kendaraan. Hubungi admin untuk penugasan.',
      );
      return;
    }
    const values = {
      kmStart: kmStartNumber,
      kmEnd: kmEndNumber,
      liters: litersNumber,
      cost: parseIntInput(cost),
      photoStart: photos.start,
      photoEnd: photos.end,
      photoReceipt: photos.receipt,
    };
    const result = validateRefuelForm(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const id = uuid4();
      // Lokasi diambil setelah validasi lolos supaya izin tidak diminta untuk
      // input yang bakal ditolak.
      const location = await readLocation();
      // FIFO sync memakai refuel_at: jaga urutan terhadap record lokal terakhir.
      const lastRefuelAt = getLocalRefuels(1)[0]?.refuelAt ?? null;
      const input: RefuelInput = {
        id,
        vehicleId: vehicle.id,
        kmStart: kmStartNumber,
        kmEnd: values.kmEnd,
        liters: values.liters,
        cost: values.cost,
        refuelAt: nextRefuelAt(lastRefuelAt, new Date()),
        latitude: location.latitude,
        longitude: location.longitude,
      };
      await saveRefuel(input, {
        start: photos.start!,
        end: photos.end!,
        receipt: photos.receipt!,
      });
      void syncNow();
      setKmStart('');
      setKmEnd('');
      setLiters('');
      setCost('');
      setPhotos({});
      router.push(`/detail/${id}`);
    } catch (err) {
      Alert.alert('Gagal menyimpan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (key: string) =>
    errors[key] ? <Text className="font-body text-body-sm text-light-error">{errors[key]}</Text> : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
      <View className="bg-navy-header px-page-margin py-gutter-md">
        <View className="flex flex-row items-center justify-between gap-gutter-sm">
          <Text className="font-headline text-title-md text-on-navy-header">Input Pengisian BBM</Text>
          {vehicle ? (
            <View className="flex shrink flex-row items-center gap-1 rounded-full border border-light-outline/30 bg-navy-badge px-2.5 py-1">
              <Ionicons name="car-outline" size={14} color="#059669" />
              <Text className="font-label text-label-sm text-on-navy-badge" numberOfLines={1}>
                {vehicle.plateNumber} • {vehicle.brand}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <KeyboardSafeArea>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex flex-col gap-gutter-lg px-page-margin pb-gutter-xl pt-gutter-lg">
            {!vehicle ? (
              <View className="flex flex-row items-center gap-gutter-sm rounded-md border border-amber-border bg-amber-tint p-gutter-md">
                <Ionicons name="alert-circle-outline" size={18} color="#92400E" />
                <Text className="flex-1 font-body text-body-sm text-on-amber-tint">
                  Belum ada mobil yang ditugaskan.
                </Text>
              </View>
            ) : null}

            {/* Data Odometer */}
            <View className="flex flex-col gap-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm">
              <View className="flex flex-row items-center justify-between gap-gutter-sm">
                <View className="flex flex-row items-center gap-gutter-sm">
                  <Ionicons name="speedometer-outline" size={18} color="#0F172A" />
                  <Text className="font-title text-title-md text-navy-header">Data Odometer</Text>
                </View>
                <Text className="font-label text-label-sm text-light-on-surface-variant">Wajib diisi</Text>
              </View>

              <View className="flex flex-row items-start gap-gutter-md">
                <View className="flex flex-1 flex-col gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">KM Awal</Text>
                  <View
                    className={`flex flex-row items-center rounded border bg-light-surface-container-lowest px-gutter-md py-gutter-sm ${
                      errors.kmStart ? 'border-light-error' : 'border-light-outline-variant'
                    }`}
                  >
                    <TextInput
                      value={kmStart}
                      onChangeText={setKmStart}
                      keyboardType="number-pad"
                      placeholder="Contoh: 45.900"
                      placeholderTextColor="#64748B"
                      className="flex-1 p-0 font-mono text-mono-md text-light-on-surface"
                    />
                    <Text className="font-label text-label-md text-light-on-surface-variant pl-1.5">km</Text>
                  </View>
                  {fieldError('kmStart')}
                </View>

                <View className="flex flex-1 flex-col gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">
                    KM Akhir
                  </Text>
                  <View
                    className={`flex flex-row items-center rounded border bg-light-surface-container-lowest px-gutter-md py-gutter-sm ${
                      errors.kmEnd ? 'border-light-error' : 'border-light-outline-variant'
                    }`}
                  >
                    <TextInput
                      value={kmEnd}
                      onChangeText={setKmEnd}
                      keyboardType="number-pad"
                      placeholder="Contoh: 45.950"
                      placeholderTextColor="#64748B"
                      className="flex-1 p-0 font-mono text-mono-md text-light-on-surface"
                    />
                    <Text className="font-label text-label-md text-light-on-surface-variant pl-1.5">km</Text>
                  </View>
                  {fieldError('kmEnd')}
                </View>
              </View>

              <View className="flex flex-row items-center justify-center gap-gutter-sm rounded-full border border-emerald-border bg-emerald-tint px-gutter-md py-gutter-sm">
                <Ionicons name="analytics" size={16} color="#065F46" />
                <Text
                  testID="live-calc-text"
                  className="text-center font-label text-label-md text-on-emerald-tint"
                >
                  {liveCalcText}
                </Text>
              </View>
            </View>

            <PhotoSlotField
              label="Foto Kilometer Awal"
              hint="Angka odometer sebelum mengisi BBM."
              value={photos.start}
              onPick={(uri) => setPhoto('start', uri)}
              disabled={saving}
            />
            {fieldError('photoStart')}

            <PhotoSlotField
              label="Foto Kilometer Akhir"
              hint="Angka odometer setelah mengisi BBM."
              value={photos.end}
              onPick={(uri) => setPhoto('end', uri)}
              disabled={saving}
            />
            {fieldError('photoEnd')}

            {/* Volume & Biaya BBM */}
            <View className="flex flex-col gap-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm">
              <View className="flex flex-row items-center gap-gutter-sm">
                <Ionicons name="water-outline" size={18} color="#0F172A" />
                <Text className="font-title text-title-md text-navy-header">Volume & Biaya BBM</Text>
              </View>

              <View className="flex flex-row items-start gap-gutter-md">
                <View className="flex flex-1 flex-col gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">Jumlah Liter</Text>
                  <View
                    className={`flex flex-row items-center rounded border bg-light-surface-container-lowest px-gutter-md py-gutter-sm ${
                      errors.liters ? 'border-light-error' : 'border-light-outline-variant'
                    }`}
                  >
                    <TextInput
                      value={liters}
                      onChangeText={setLiters}
                      keyboardType="decimal-pad"
                      placeholder="32,15"
                      placeholderTextColor="#64748B"
                      className="flex-1 p-0 font-mono text-mono-md text-light-on-surface"
                    />
                    <Text className="font-label text-label-md text-light-on-surface-variant pl-1.5">
                      Liter
                    </Text>
                  </View>
                  {fieldError('liters')}
                </View>

                <View className="flex flex-1 flex-col gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">Total Biaya</Text>
                  <View
                    className={`flex flex-row items-center rounded border bg-light-surface-container-lowest px-gutter-md py-gutter-sm ${
                      errors.cost ? 'border-light-error' : 'border-light-outline-variant'
                    }`}
                  >
                    <Text className="font-label text-label-md text-light-on-surface-variant pr-1.5">Rp</Text>
                    <TextInput
                      value={cost}
                      onChangeText={(text) => setCost(formatThousandsInput(text))}
                      keyboardType="number-pad"
                      placeholder="321.500"
                      placeholderTextColor="#64748B"
                      className="flex-1 p-0 font-mono text-mono-md text-light-on-surface"
                    />
                  </View>
                  {fieldError('cost')}
                </View>
              </View>
            </View>

            <PhotoSlotField
              label="Foto Struk Pengisian"
              hint="Struk dari SPBU."
              value={photos.receipt}
              onPick={(uri) => setPhoto('receipt', uri)}
              disabled={saving}
            />
            {fieldError('photoReceipt')}
          </View>
        </ScrollView>

        <View className="border-t border-light-outline-variant bg-light-surface-container-lowest px-page-margin pb-gutter-sm pt-gutter-md">
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void onSubmit()}
            className={`flex w-full flex-row items-center justify-center gap-2 rounded px-gutter-lg py-gutter-md ${
              saving ? 'bg-light-surface-container' : 'bg-light-primary active:opacity-90'
            }`}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="save-outline" size={18} color="#FFFFFF" />
            )}
            <Text className="font-label text-label-lg text-light-on-primary">
              Simpan Data Pengisian
            </Text>
          </Pressable>
        </View>
      </KeyboardSafeArea>
    </SafeAreaView>
  );
}
