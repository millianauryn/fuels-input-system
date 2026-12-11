import type { StyleProp, ViewStyle } from 'react-native';

export function keyboardSpacerStyle(height: number): StyleProp<ViewStyle> {
  return { height: Math.max(0, height) };
}
