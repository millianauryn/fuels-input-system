import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ProfilScreen() {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      <View className="flex-1 items-center justify-center gap-gutter-sm bg-light-background px-page-margin">
        <Text className="font-title text-title-md text-navy-header">Profil Mobil</Text>
        <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
          Data kendaraan dan akun driver menyusul.
        </Text>
      </View>
    </SafeAreaView>
  );
}
