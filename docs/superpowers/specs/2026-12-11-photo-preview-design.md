# Photo preview enhancement design

## Intent
Make picked-photo previews clearly visible in every photo input. User chose **option 2: enlarge shared thumbnail**, not a new full-screen modal.

## Goals
- Keep one shared `apps/mobile/src/components/PhotoSlot.tsx` implementation; all current photo fields inherit.
- Keep showing preview only when `value` exists.
- Increase thumbnail from `h-16 w-16` to `h-24 w-32` (6rem × 8rem).
- Change `resizeMode="cover"` to `resizeMode="contain"` so preview is not cropped.
- Add `accessibilityLabel={label}` to `<Image>`.
- Preserve `Foto siap diunggah`, `Terunggah`, picking, compression, upload, validation, and photo slots.

## Approaches
1. Verify existing preview — no change; rejected by user.
2. **Enlarge shared thumbnail** *(chosen)* — small change; no new state/deps; applies to all photo inputs.
3. Full-screen preview on tap — extra modal/state; out of scope.

## Non-goals
- No full-screen modal.
- No web photo input.
- No server/upload change.
- No change to `compressImage`.
- No new tests infrastructure unless available.

## Constraints
- Source change only in `PhotoSlot.tsx`; no schema/API change.
- Field order + keyboard layout unaffected except slightly taller photo card.
- Keep existing hints, buttons, `disabled`, `busy`.
- Verify typecheck + full test + mobile `expo export`.
- Verify emulator `ImageView` after picking image if possible; cannot inspect image pixels.

## Verification
- `git diff --check`
- `bun test`
- `bunx tsc -p tsconfig.json --noEmit` in `apps/mobile`
- `bunx expo export`
- emulator render check `android.widget.ImageView`.
