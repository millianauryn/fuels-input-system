import { expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const actualReact = require('react') as typeof import('react');
type ReactElement = import('react').ReactElement;

mock.module('react', () => ({
  ...actualReact,
  default: actualReact,
  useState: (initial: unknown) => [initial, () => undefined],
}));

mock.module('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Alert: { alert: () => undefined },
  Image: 'Image',
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
}));
mock.module('@expo/vector-icons', () => ({ Ionicons: () => null }));
mock.module('expo-image-picker', () => ({
  launchCameraAsync: async () => ({ canceled: true, assets: [] }),
  launchImageLibraryAsync: async () => ({ canceled: true, assets: [] }),
  requestCameraPermissionsAsync: async () => ({ granted: true }),
  requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
}));
mock.module('../images/compress', () => ({ compressImage: async (uri: string) => uri }));

function elements(node: unknown, found: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) elements(child, found);
    return found;
  }
  if (!actualReact.isValidElement(node)) return found;
  found.push(node);
  const props = node.props as { children?: unknown };
  elements(props.children, found);
  return found;
}

test('picked photo renders enlarged un-cropped accessible preview', async () => {
  const { default: PhotoSlot } = await import('./PhotoSlot');
  const tree = PhotoSlot({ label: 'Foto Struk Pengisian', value: 'file:///tmp/foto.jpg', onPick: () => undefined });
  const rendered = elements(tree);
  const image = rendered.find((node) => node.type === 'Image');

  expect(rendered.some((node) => node.type === 'View' && String((node.props as { className?: string }).className ?? '').includes('h-24 w-32'))).toBe(true);
  expect((image?.props as { source?: { uri?: string } } | undefined)?.source?.uri).toBe('file:///tmp/foto.jpg');
  expect((image?.props as { resizeMode?: string } | undefined)?.resizeMode).toBe('contain');
  expect((image?.props as { accessibilityLabel?: string } | undefined)?.accessibilityLabel).toBe('Foto Struk Pengisian');
});

test('empty photo slot renders no image preview', async () => {
  const { default: PhotoSlot } = await import('./PhotoSlot');
  const rendered = elements(PhotoSlot({ label: 'Foto Kilometer Awal', onPick: () => undefined }));

  expect(rendered.some((node) => node.type === 'Image')).toBe(false);
});
