// Detail satu pengisian BBM dari database lokal: ringkasan, perhitungan, dan
// 3 bukti foto (server butuh bearer; salinan lokal outbox dipakai saat belum terunggah).
import type { PhotoSlot } from '@catat/shared';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getApiBaseUrl } from '../../src/store/serverConfig';
import { getLocalRefuel, getOutboxPhoto, type RefuelRow } from '../../src/db/client';
import { fmtKm, fmtLiter, fmtRp, jarakTempuh } from '../../src/form/refuelForm';
import {
  fmtDateTime,
  fmtKmPerLiter,
  fmtNumber,
  photoSource,
  type PhotoSource,
} from '../../src/lib/display';
import { SLOT_ORDER, type SyncStatus } from '../../src/sync/planner';
import { useAuthStore } from '../../src/store/auth';

const PHOTO_TITLES: Record<PhotoSlot, string> = {
  start: 'Foto Kilometer Awal',
  end: 'Foto Kilometer Akhir',
  receipt: 'Foto Struk Pengisian BBM',
};

const SYNC_META: Record<
  SyncStatus,
  { label: string; className: string; textClassName: string }
> = {
  synced: {
    label: 'Tersinkron',
    className: 'border-emerald-border bg-emerald-tint',
    textClassName: 'text-on-emerald-tint',
  },
  pending: {
    label: 'Menunggu sinkron',
    className: 'border-amber-border bg-amber-tint',
    textClassName: 'text-on-amber-tint',
  },
  failed: {
    label: 'Gagal sinkronisasi',
    className: 'border-light-error bg-light-surface-container-lowest',
    textClassName: 'text-light-error',
  },
};

function serverPathFor(row: RefuelRow, slot: PhotoSlot): string | null {
  return slot === 'start' ? row.photoStart : slot === 'end' ? row.photoEnd : row.photoReceipt;
}

function photoSubtitle(row: RefuelRow, slot: PhotoSlot): string {
  return slot === 'start' ? fmtKm(row.kmStart) : slot === 'end' ? fmtKm(row.kmEnd) : fmtRp(row.cost);
}

function Metric({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'emerald';
}) {
  const emerald = tone === 'emerald';
  return (
    <View
      className={`flex flex-1 flex-col gap-0.5 rounded border p-gutter-md ${
        emerald
          ? 'border-emerald-border bg-emerald-tint'
          : 'border-light-surface-container bg-light-surface-container-low'
      }`}
    >
      <Text
        className={`font-label text-label-sm ${
          emerald ? 'text-on-emerald-tint' : 'text-light-on-surface-variant'
        }`}
      >
        {label}
      </Text>
      <Text
        className={`font-headline text-title-md ${
          emerald ? 'text-on-emerald-tint' : 'text-navy-header'
        }`}
      >
        {value}
      </Text>
      {sub ? (
        <Text className="font-mono text-body-sm text-light-on-surface-variant">{sub}</Text>
      ) : null}
    </View>
  );
}

export default function DetailPengisianScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const vehicle = useAuthStore((s) => s.vehicle);
  const user = useAuthStore((s) => s.user);

  const [row, setRow] = useState<RefuelRow | null>(null);
  const [localPhotos, setLocalPhotos] = useState<Partial<Record<PhotoSlot, string>>>({});
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState<{
    source: NonNullable<PhotoSource>;
    title: string;
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      const refuel = id ? getLocalRefuel(id) : null;
      setRow(refuel);
      const photos: Partial<Record<PhotoSlot, string>> = {};
      if (refuel) {
        for (const slot of SLOT_ORDER) {
          const outbox = getOutboxPhoto(refuel.id, slot);
          if (outbox) photos[slot] = outbox.localUri;
        }
      }
      setLocalPhotos(photos);
      setLoaded(true);
    }, [id]),
  );

  if (!loaded) {
    return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F8FAFC' }} />;
  }

  if (!row) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
        <View className="flex-1 items-center justify-center gap-gutter-md px-page-margin">
          <Ionicons name="document-text-outline" size={40} color="#475569" />
          <Text className="font-title text-title-md text-navy-header">
            Pengisian tidak ditemukan
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            className="rounded bg-light-primary px-gutter-lg py-gutter-sm active:opacity-90"
          >
            <Text className="font-label text-label-md text-light-on-primary">Kembali</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const distance = jarakTempuh(row.kmStart, row.kmEnd);
  const efficiency = fmtKmPerLiter(distance, row.liters);
  const sync = SYNC_META[row.syncStatus];
  const syncIcon =
    row.syncStatus === 'synced'
      ? 'checkmark-circle'
      : row.syncStatus === 'pending'
        ? 'time-outline'
        : 'alert-circle-outline';
  const photos = SLOT_ORDER.map((slot) => ({
    slot,
    source: photoSource({
      serverPath: serverPathFor(row, slot),
      localUri: localPhotos[slot] ?? null,
      apiUrl: getApiBaseUrl(),
      token,
    }),
  }));
  const attached = photos.filter((photo) => photo.source).length;
  const subtitle = [
    vehicle?.plateNumber,
    [vehicle?.brand, vehicle?.vehicleType].filter(Boolean).join(' '),
    user?.name,
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
      <View className="bg-navy-header px-page-margin py-gutter-md shadow-sm">
        <View className="flex flex-row items-center justify-between gap-gutter-sm">
          <View className="flex min-w-0 flex-row items-center gap-gutter-sm">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              onPress={() => router.back()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-navy-badge"
            >
              <Ionicons name="arrow-back" size={22} color="#F8FAFC" />
            </Pressable>
            <Text className="font-headline text-title-md text-on-navy-header" numberOfLines={1}>
              Detail Pengisian BBM
            </Text>
          </View>
          <View
            className={`flex shrink-0 flex-row items-center gap-1 rounded-full border px-2.5 py-0.5 ${sync.className}`}
          >
            <Ionicons
              name={syncIcon}
              size={14}
              color={
                row.syncStatus === 'failed'
                  ? '#DC2626'
                  : row.syncStatus === 'pending'
                    ? '#92400E'
                    : '#065F46'
              }
            />
            <Text className={`font-label text-label-sm ${sync.textClassName}`}>{sync.label}</Text>
          </View>
        </View>
      </View>

      <ScrollView className="flex-1">
        <View className="flex flex-col gap-gutter-lg px-page-margin pb-gutter-xl pt-gutter-lg">
          <View className="flex flex-col gap-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm">
            <View className="flex flex-col gap-1 border-b border-light-outline-variant pb-gutter-md">
              <Text className="font-label text-label-sm text-light-on-surface-variant">
                Waktu Pengisian
              </Text>
              <Text className="font-headline text-headline-lg text-navy-header">
                {fmtDateTime(new Date(row.refuelAt))}
              </Text>
              {subtitle ? (
                <Text className="font-body text-body-sm text-light-on-surface-variant">
                  {subtitle}
                </Text>
              ) : null}
            </View>

            <View className="flex flex-row gap-gutter-md">
              <Metric
                label="Jarak Tempuh"
                value={`+${fmtNumber(distance)} km`}
                sub={`${fmtNumber(row.kmStart)} → ${fmtNumber(row.kmEnd)}`}
              />
              <Metric label="Efisiensi BBM" value={efficiency ?? '-'} tone="emerald" />
            </View>
            <View className="flex flex-row gap-gutter-md">
              <Metric label="Jumlah Liter" value={fmtLiter(row.liters)} />
              <Metric label="Total Biaya" value={fmtRp(row.cost)} />
            </View>
          </View>

          <View className="flex flex-col gap-gutter-md">
            <View className="flex flex-row items-center justify-between gap-gutter-sm px-1">
              <View className="flex flex-row items-center gap-gutter-sm">
                <Ionicons name="images-outline" size={18} color="#0F172A" />
                <Text className="font-title text-title-md text-navy-header">
                  Bukti Foto Lapangan
                </Text>
              </View>
              <Text className="font-label text-label-sm text-light-on-surface-variant">
                {attached} Foto Terlampir
              </Text>
            </View>

            {photos.map(({ slot, source }) => (
              <View
                key={slot}
                className="flex flex-row items-center justify-between gap-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md shadow-sm"
              >
                <View className="flex min-w-0 flex-row items-center gap-gutter-md">
                  {source ? (
                    <Pressable
                      accessibilityRole="imagebutton"
                      accessibilityLabel={`Perbesar ${PHOTO_TITLES[slot]}`}
                      onPress={() => setPreview({ source, title: PHOTO_TITLES[slot] })}
                      className="h-16 w-16 shrink-0 overflow-hidden rounded-sm border border-light-outline-variant"
                    >
                      <Image source={source} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    </Pressable>
                  ) : (
                    <View className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm border border-dashed border-light-outline-variant bg-light-surface-container-low">
                      <Ionicons name="image-outline" size={22} color="#64748B" />
                    </View>
                  )}
                  <View className="flex min-w-0 flex-col">
                    <Text className="font-title text-title-sm text-navy-header">
                      {PHOTO_TITLES[slot]}
                    </Text>
                    <Text
                      className="font-mono text-body-sm text-light-on-surface-variant"
                      numberOfLines={1}
                    >
                      {photoSubtitle(row, slot)}
                    </Text>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Perbesar ${PHOTO_TITLES[slot]}`}
                  disabled={!source}
                  onPress={() => {
                    if (source) setPreview({ source, title: PHOTO_TITLES[slot] });
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-low"
                >
                  <Ionicons name="expand-outline" size={18} color={source ? '#0F172A' : '#94A3B8'} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={preview !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreview(null)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup pratinjau"
          onPress={() => setPreview(null)}
          className="flex flex-1 items-center justify-center bg-navy-header/80 p-page-margin"
        >
          <View className="w-full max-w-sm overflow-hidden rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg">
            <View className="flex flex-row items-center justify-between bg-navy-header px-gutter-lg py-gutter-md">
              <Text className="font-title text-title-sm text-on-navy-header">
                {preview?.title ?? 'Pratinjau Foto'}
              </Text>
              <Ionicons name="close" size={18} color="#F8FAFC" />
            </View>
            <View className="bg-light-surface-container-low p-gutter-md">
              {preview ? (
                <Image
                  source={preview.source}
                  style={{ width: '100%', height: 320 }}
                  resizeMode="contain"
                />
              ) : null}
            </View>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
