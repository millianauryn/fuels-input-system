# Shared photo preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Enlarge + un-crop shared photo thumbnails for every photo input without changing upload or picking behavior.

**Architecture:** Edit only `apps/mobile/src/components/PhotoSlot.tsx`. `PhotoSlot` already renders `<Image>` when `value`; all current fields inherit this change.

**Tech Stack:** Expo React Native, NativeWind, TypeScript.

**Spec:** `docs/superpowers/specs/2026-12-11-photo-preview-design.md`

## Global Constraints
- Thumbnail `h-16 w-16` → `h-24 w-32`.
- `resizeMode="cover"` → `resizeMode="contain"`.
- `accessibilityLabel={label}` added to `<Image>`.
- No new dependency; no full-screen; no web; no upload/schema change.
- Keep `Foto siap diunggah`, `Terunggah`, hints, buttons, `disabled`, `busy`.
- No test infrastructure added.

## Review Focus
- Empty photo slots remain unchanged.
- Picked photo slots render preview for all three slots.
- `contain` avoids crop; `h-24 w-32` larger but not full-screen.
- Keyboard + order not altered.

---
### Task 1: Enlarge shared thumbnail

**Files:**
- Modify: `apps/mobile/src/components/PhotoSlot.tsx`
- Verify: no unit test added because no component renderer installed; emulator render + full suite.

**Interfaces:**
- `PhotoSlotProps` unchanged.

- [x] Step 1: Confirm current shared `<Image>` thumbnail `h-16 w-16` + `resizeMode="cover"`.
- [x] Step 2: Replace container class `h-16 w-16` → `h-24 w-32`.
- [x] Step 3: Replace `resizeMode="cover"` → `resizeMode="contain"`.
- [x] Step 4: Add `accessibilityLabel={label}`.
- [x] Step 5: Run `git diff --check`.
- [x] Step 6: Run `bun test`.
- [x] Step 7: Run `bunx tsc -p tsconfig.json --noEmit` in `apps/mobile`.
- [x] Step 8: Run `bunx expo export`.
- [x] Step 9: Rebuild + reinstall emulator; verify `android.widget.ImageView` + rendered output as possible.
- [x] Step 10: Commit + push `development`.
