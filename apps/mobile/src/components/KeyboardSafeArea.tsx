// Area konten keyboard-safe. Android `adjustResize` mengecilkan layout;
// iOS memakai spacer, Android memakai pemisah di atas keyboard.
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, View } from 'react-native';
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
          style={keyboardSpacerStyle(Platform.OS === 'ios' ? keyboardHeight : 1)}
        />
      ) : null}
    </View>
  );
}
