import { expect, test } from 'bun:test';
import { keyboardSpacerStyle } from './keyboardSpacer';

test('keyboard spacer reserves keyboard height', () => {
  expect(keyboardSpacerStyle(321)).toEqual({ height: 321 });
  expect(keyboardSpacerStyle(0)).toEqual({ height: 0 });
});
