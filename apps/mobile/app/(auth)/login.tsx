import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
      <View className="flex-1 items-center justify-center gap-gutter-sm bg-light-background px-page-margin">
        <Text className="font-title text-title-md text-navy-header">Masuk Akun Driver</Text>
        <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
          Form login menyusul.
        </Text>
      </View>
    </SafeAreaView>
  );
}
