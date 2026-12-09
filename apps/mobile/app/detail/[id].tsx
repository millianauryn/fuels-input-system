import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function DetailPengisianScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View className="flex-1 items-center justify-center gap-gutter-sm bg-light-background px-page-margin">
        <Text className="font-title text-title-md text-navy-header">Detail Pengisian</Text>
        <Text className="font-mono text-mono-md text-light-on-surface-variant">ID: {id}</Text>
        <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
          Rincian pengisian BBM menyusul.
        </Text>
      </View>
    </SafeAreaView>
  );
}
