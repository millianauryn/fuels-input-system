import { PhotoSlotSchema } from '@catat/shared';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function BerandaScreen() {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View className="flex-1 items-center justify-center gap-gutter-sm bg-light-background px-page-margin">
        <Text className="font-title text-title-md text-navy-header">Beranda</Text>
        <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
          Ringkasan kendaraan dan riwayat pengisian menyusul.
        </Text>
        <Text className="font-mono text-mono-md text-light-on-surface-variant">
          {PhotoSlotSchema.options.length} jenis foto: {PhotoSlotSchema.options.join(' · ')}
        </Text>
      </View>
    </SafeAreaView>
  );
}
