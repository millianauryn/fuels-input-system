import { expect, test } from 'bun:test';
import { abiArg, parseDevices, pickSerial } from './install-android.mjs';

test('parses adb devices output', () => {
  const output = `List of devices attached
emulator-5554\tdevice product:sdk_gphone64_x86_64
J7AXGF012748A4N\tdevice
offline-device\toffline`;
  expect(parseDevices(output)).toEqual(['emulator-5554', 'J7AXGF012748A4N']);
});

test('picks requested serial when available', () => {
  expect(pickSerial(['emulator-5554', 'J7AXGF012748A4N'], 'J7AXGF012748A4N')).toBe('J7AXGF012748A4N');
});

test('picks only device automatically', () => {
  expect(pickSerial(['J7AXGF012748A4N'], undefined)).toBe('J7AXGF012748A4N');
});

test('requires explicit serial when multiple devices', () => {
  expect(() => pickSerial(['emulator-5554', 'J7AXGF012748A4N'], undefined)).toThrow('multiple devices');
});

test('maps Android ABI to Gradle architecture', () => {
  expect(abiArg('arm64-v8a')).toBe('arm64-v8a');
  expect(abiArg('x86_64')).toBe('x86_64');
  expect(abiArg('armeabi-v7a')).toBe('armeabi-v7a');
  expect(abiArg('unknown')).toBeNull();
});
