// Beranda driver: kartu kendaraan, aksi cepat input, badge antrean sinkron,
// dan riwayat pengisian lokal terbaru. Data dimuat ulang setiap layar fokus.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import SyncBadge from '../../src/components/SyncBadge';
import {
  getFailedCount,
  getLocalRefuelCount,
  getLocalRefuels,
  getPendingCount,
  type RefuelRow,
} from '../../src/db/client';
import { fmtKm, fmtLiter, fmtRp, jarakTempuh } from '../../src/form/refuelForm';
import { fmtDateTime, fmtKmPerLiter, fmtNumber } from '../../src/lib/display';
import { useAuthStore } from '../../src/store/auth';
import { resetSyncForRetry, syncNow } from '../../src/sync/engine';
import type { SyncStatus } from '../../src/sync/planner';

type BerandaData = { rows: RefuelRow[]; pending: number; failed: number };

const EMPTY_DATA: BerandaData = { rows: [], pending: 0, failed: 0 };

const SYNC_CHIP: Record<
  SyncStatus,
  { label: string; className: string; textClassName: string }
> = {
  synced: {
    label: 'Tersinkron',
    className: 'border-emerald-border bg-emerald-tint',
    textClassName: 'text-on-emerald-tint',
  },
  pending: {
    label: 'Menunggu',
    className: 'border-amber-border bg-amber-tint',
    textClassName: 'text-on-amber-tint',
  },
  failed: {
    label: 'Gagal',
    className: 'border-light-error bg-light-surface-container-lowest',
    textClassName: 'text-light-error',
  },
};

export default function BerandaScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const vehicle = useAuthStore((s) => s.vehicle);
  const [data, setData] = useState<BerandaData>(EMPTY_DATA);
  const [retrying, setRetrying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Riwayat lengkap: 5 record per halaman, tidak ada yang dihapus.
  const PAGE_SIZE = 5;
  const [page, setPage] = useState(0);
  const [totalHistory, setTotalHistory] = useState(0);

  const reload = useCallback(() => {
    setData({
      rows: getLocalRefuels(PAGE_SIZE, page * PAGE_SIZE),
      pending: getPendingCount(),
      failed: getFailedCount(),
    });
    setTotalHistory(getLocalRefuelCount());
  }, [page]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Sync hanya saat layar difokuskan, bukan setiap ganti halaman riwayat.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Antrean dikirim di belakang; badge/riwayat diperbarui setelah selesai.
      void syncNow().finally(() => {
        if (active) reloadRef.current();
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await resetSyncForRetry();
      await syncNow();
      reload();
    } finally {
      setRetrying(false);
    }
  };

  // Tarik ke bawah: kirim ulang antrean lalu muat ulang riwayat.
  const onRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await syncNow();
    } finally {
      reload();
      setRefreshing(false);
    }
  };

  const lastRefuel = data.rows.find((row) => row.syncStatus !== 'failed') ?? null;
  const lastKm = lastRefuel?.kmEnd ?? vehicle?.initialKm ?? 0;
  const recent = data.rows;
  const totalPages = Math.max(1, Math.ceil(totalHistory / PAGE_SIZE));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
      <View className="border-b border-light-outline-variant bg-light-surface-container-lowest px-page-margin py-gutter-md">
        <View className="flex flex-row items-center justify-between gap-gutter-sm">
          <View className="flex min-w-0 flex-col">
            <Text className="font-headline text-title-md text-navy-header" numberOfLines={1}>
              Halo, {user?.name ?? 'Driver'}
            </Text>
            <Text className="font-body text-body-sm text-light-on-surface-variant">
              {user?.role === 'driver' ? 'Driver Operasional' : 'Super Admin'}
            </Text>
          </View>
          {vehicle ? (
            <View className="flex shrink flex-row items-center gap-1 rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 py-1">
              <Ionicons name="car-outline" size={14} color="#047857" />
              <Text className="font-label text-label-sm text-navy-header" numberOfLines={1}>
                {vehicle.plateNumber} • {vehicle.brand}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <FlatList
        style={{ flex: 1 }}
        data={recent}
        keyExtractor={(row) => row.id}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={
          <View className="flex flex-col gap-gutter-lg px-page-margin pb-gutter-md pt-gutter-lg">
          {vehicle ? (
            <View className="flex flex-col gap-gutter-md rounded-lg bg-navy-header p-gutter-lg">
              <View className="flex flex-row items-center justify-between gap-gutter-sm">
                <View className="rounded bg-light-surface-container-lowest px-2.5 py-0.5">
                  <Text className="font-mono text-label-md text-navy-header">
                    {vehicle.plateNumber}
                  </Text>
                </View>
                <View className="flex flex-row items-center gap-1.5 rounded-full border border-light-outline/30 bg-navy-badge px-2.5 py-0.5">
                  <View className="h-2 w-2 rounded-full bg-emerald-brand" />
                  <Text className="font-label text-label-sm" style={{ color: '#34D399' }}>
                    Unit Aktif
                  </Text>
                </View>
              </View>

              <View className="flex flex-col gap-0.5">
                <Text className="font-headline text-headline-lg text-on-navy-header">
                  {vehicle.brand} {vehicle.vehicleType}
                </Text>
                <Text className="font-body text-body-sm text-on-navy-badge">
                  Tahun {vehicle.year} • {vehicle.transmission === 'manual' ? 'Manual' : 'Matic'}
                  {vehicle.notes ? ` • ${vehicle.notes}` : ''}
                </Text>
              </View>

              <View className="flex flex-row items-center justify-between gap-gutter-sm border-t border-light-outline/30 pt-gutter-md">
                <Text className="font-body text-body-sm text-on-navy-badge">
                  KM Terakhir Tercatat: {fmtKm(lastKm)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/profil')}
                  className="flex shrink-0 flex-row items-center gap-0.5"
                >
                  <Text className="font-label text-label-md" style={{ color: '#34D399' }}>
                    Detail Profil
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color="#34D399" />
                </Pressable>
              </View>
            </View>
          ) : (
            <View className="flex flex-row items-center gap-gutter-sm rounded-md border border-amber-border bg-amber-tint p-gutter-md">
              <Ionicons name="alert-circle-outline" size={18} color="#92400E" />
              <Text className="flex-1 font-body text-body-sm text-on-amber-tint">
                Belum ada mobil yang ditugaskan.
              </Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/input')}
            className="flex flex-row items-center justify-between gap-gutter-md rounded-md bg-light-primary p-gutter-lg active:opacity-90"
          >
            <View className="flex min-w-0 flex-row items-center gap-gutter-md">
              <View className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-light-on-primary/15">
                <Ionicons name="add" size={24} color="#FFFFFF" />
              </View>
              <View className="flex min-w-0 flex-col">
                <Text className="font-headline text-title-md text-light-on-primary">
                  + Catat Pengisian BBM
                </Text>
                <Text className="font-body text-body-sm text-emerald-tint" numberOfLines={1}>
                  Input KM akhir, liter, biaya & foto struk
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          </Pressable>

          <SyncBadge
            pending={data.pending}
            failed={data.failed}
            retrying={retrying}
            onRetry={() => void retry()}
          />

          <View className="flex flex-col gap-gutter-md">
            <View className="flex flex-row items-center justify-between gap-gutter-sm">
              <Text className="font-title text-title-md text-navy-header">
                Riwayat Pengisian BBM
              </Text>
            </View>

          </View>
          </View>
        }
        ListEmptyComponent={
          <View className="px-page-margin">
            <View className="flex flex-col items-center gap-gutter-sm rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg">
              <Ionicons name="document-text-outline" size={24} color="#64748B" />
              <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
                Belum ada pengisian BBM tercatat.
              </Text>
            </View>
          </View>
        }
        renderItem={({ item: row }) => {
          const distance = jarakTempuh(row.kmStart, row.kmEnd);
          const efficiency = fmtKmPerLiter(distance, row.liters);
          const chip = SYNC_CHIP[row.syncStatus];
          return (
            <View className="px-page-margin">
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(`/detail/${row.id}`)}
                className="flex flex-col gap-gutter-sm rounded-md border border-light-surface-container bg-light-surface-container-lowest p-gutter-md active:border-emerald-brand"
              >
                <View className="flex flex-row items-center justify-between gap-gutter-sm">
                  <View className="flex min-w-0 flex-row items-center gap-1.5">
                    <Ionicons name="calendar-outline" size={16} color="#475569" />
                    <Text
                      className="font-title text-title-sm text-navy-header"
                      numberOfLines={1}
                    >
                      {fmtDateTime(new Date(row.refuelAt))}
                    </Text>
                  </View>
                  <View
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 ${chip.className}`}
                  >
                    <Text className={`font-label text-label-sm ${chip.textClassName}`}>
                      {chip.label}
                    </Text>
                  </View>
                </View>

                <View className="flex flex-row items-center justify-between gap-gutter-sm">
                  <Text className="font-mono text-body-md text-navy-header">
                    KM {fmtNumber(row.kmStart)} → {fmtNumber(row.kmEnd)}
                  </Text>
                  <View className="shrink-0 rounded bg-light-surface-container-low px-2 py-0.5">
                    <Text className="font-label text-label-sm text-navy-header">
                      +{fmtNumber(distance)} km
                    </Text>
                  </View>
                </View>

                <View className="flex flex-row items-center justify-between gap-gutter-sm border-t border-light-surface-container-low pt-gutter-xs">
                  <Text className="font-body text-body-sm text-light-on-surface-variant">
                    {fmtLiter(row.liters)} • {fmtRp(row.cost)}
                  </Text>
                  {efficiency ? (
                    <View className="shrink-0 rounded-full bg-emerald-tint px-2 py-0.5">
                      <Text className="font-label text-label-sm text-on-emerald-tint">
                        {efficiency}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            </View>
          );
        }}
        ListFooterComponent={
          totalHistory > PAGE_SIZE ? (
            <View className="mt-gutter-md px-page-margin">
              <View className="flex flex-row items-center justify-between gap-gutter-sm rounded-md border border-light-surface-container bg-light-surface-container-lowest px-gutter-md py-gutter-sm">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Halaman sebelumnya"
                  disabled={page === 0}
                  onPress={() => setPage((p) => Math.max(0, p - 1))}
                  className={`rounded p-1.5 ${
                    page === 0 ? 'opacity-40' : 'active:bg-light-surface-container-low'
                  }`}
                >
                  <Ionicons name="chevron-back" size={20} color="#0F172A" />
                </Pressable>
                <Text className="font-body text-body-sm text-light-on-surface-variant">
                  Page {page + 1} of {totalPages}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Halaman berikutnya"
                  disabled={page >= totalPages - 1}
                  onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className={`rounded p-1.5 ${
                    page >= totalPages - 1 ? 'opacity-40' : 'active:bg-light-surface-container-low'
                  }`}
                >
                  <Ionicons name="chevron-forward" size={20} color="#0F172A" />
                </Pressable>
              </View>
            </View>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}
