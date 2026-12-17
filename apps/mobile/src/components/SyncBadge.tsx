// Badge antrean sinkron: jumlah pending, jumlah failed (tidak disembunyikan),
// dan tombol retry manual (Sinkronkan / Coba Sinkronkan Lagi).
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { syncBadgeLabel, type SyncCounts } from '../lib/display';

export type SyncBadgeProps = SyncCounts & {
  retrying?: boolean;
  onRetry?: () => void;
};

export default function SyncBadge({ pending, failed, retrying = false, onRetry }: SyncBadgeProps) {
  const label = syncBadgeLabel({ pending, failed });
  if (!label) return null;
  const hasFailed = failed > 0;

  return (
    <View
      className={`flex flex-col gap-gutter-sm rounded-md border p-gutter-md ${
        hasFailed
          ? 'border-light-error bg-light-surface-container-lowest'
          : 'border-amber-border bg-amber-tint'
      }`}
    >
      <View className="flex flex-row items-center gap-gutter-sm">
        <Ionicons
          name={hasFailed ? 'alert-circle-outline' : 'cloud-offline-outline'}
          size={18}
          color={hasFailed ? '#DC2626' : '#92400E'}
        />
        <Text
          className={`flex-1 font-label text-label-md ${
            hasFailed ? 'text-light-error' : 'text-on-amber-tint'
          }`}
        >
          {label}
        </Text>
      </View>

      {(hasFailed || pending > 0) && onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasFailed ? 'Coba Sinkronkan Lagi' : 'Sinkronkan'}
          disabled={retrying}
          onPress={onRetry}
          className={`flex flex-row items-center justify-center gap-1.5 rounded px-gutter-md py-gutter-sm ${
            retrying ? 'bg-light-surface-container' : 'bg-light-primary active:opacity-90'
          }`}
        >
          {retrying ? (
            <ActivityIndicator size="small" color="#475569" />
          ) : (
            <Ionicons name="sync-outline" size={16} color="#FFFFFF" />
          )}
          <Text
            className={`font-label text-label-md ${
              retrying ? 'text-light-on-surface-variant' : 'text-light-on-primary'
            }`}
          >
            {retrying ? 'Menyinkronkan…' : hasFailed ? 'Coba Sinkronkan Lagi' : 'Sinkronkan'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
