// Area konten keyboard-safe. Edge-to-edge (SDK 54) membuat Android tidak lagi
// mengecilkan window saat keyboard muncul (adjustResize diabaikan), jadi semua
// platform memakai spacer setinggi keyboard agar konten tetap bisa discroll.
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, View } from 'react-native';
import { keyboardSpacerStyle } from './keyboardSpacer';

type KeyboardSafeAreaProps = {
  children: ReactNode;
  className?: string;
};

export default function KeyboardSafeArea({ children, className }: KeyboardSafeAreaProps) {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return (
    <View className={className ?? 'flex-1'} style={{ minHeight: 0 }}>
      {children}
      {keyboardHeight > 0 ? (
        <View
          className="shrink-0 border-t border-light-outline-variant bg-light-surface-container-low"
          style={keyboardSpacerStyle(keyboardHeight)}
        />
      ) : null}
    </View>
  );
}
