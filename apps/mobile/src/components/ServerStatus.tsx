// Indikator koneksi mobile ↔ server (ping /config, tanpa kirim data).
// Satu chip kecil: hijau = terhubung, merah = server tak terjangkau,
// abu-abu = offline / sedang memeriksa. Ketuk untuk cek ulang.
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useServerHealth } from '../hooks/useServerHealth';
import { serverHealthLabel, type ServerHealthStatus } from '../lib/display';

const TONE: Record<
  ServerHealthStatus,
  { container: string; dot: string; text: string; iconColor: string }
> = {
  checking: {
    container: 'border-light-outline-variant bg-light-surface-container-low',
    dot: 'bg-light-outline',
    text: 'text-light-on-surface-variant',
    iconColor: '#64748B',
  },
  online: {
    container: 'border-emerald-border bg-emerald-tint',
    dot: 'bg-emerald-brand',
    text: 'text-on-emerald-tint',
    iconColor: '#047857',
  },
  offline: {
    container: 'border-light-outline-variant bg-light-surface-container-low',
    dot: 'bg-light-outline',
    text: 'text-light-on-surface-variant',
    iconColor: '#64748B',
  },
  unreachable: {
    container: 'border-light-error bg-light-surface-container-lowest',
    dot: 'bg-light-error',
    text: 'text-light-error',
    iconColor: '#DC2626',
  },
};

export default function ServerStatus() {
  const { status, latencyMs, check } = useServerHealth();
  const tone = TONE[status];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Status server: ${serverHealthLabel(status, latencyMs)}. Ketuk untuk cek ulang.`}
      onPress={check}
      className={`flex flex-row items-center gap-1.5 self-start rounded-full border px-2.5 py-1 active:opacity-80 ${tone.container}`}
    >
      <View className={`h-2 w-2 rounded-full ${tone.dot}`} />
      <Text className={`font-label text-label-sm ${tone.text}`} numberOfLines={1}>
        {serverHealthLabel(status, latencyMs)}
      </Text>
      {status === 'checking' ? (
        <ActivityIndicator size="small" color={tone.iconColor} />
      ) : (
        <Ionicons name="refresh-outline" size={12} color={tone.iconColor} />
      )}
    </Pressable>
  );
}
