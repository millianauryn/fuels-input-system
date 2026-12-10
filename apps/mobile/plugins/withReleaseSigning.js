// Expo config plugin: inject `release` signingConfig into generated android/app/build.gradle
// hanya ketika env CATAT_RELEASE_STORE_FILE di-set. Keystore TIDAK di-commit.
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_SIGNING = `        release {
            storeFile file(findProperty('catatReleaseStoreFile') ?: 'release.keystore')
            storePassword findProperty('catatReleaseStorePassword') ?: ''
            keyAlias findProperty('catatReleaseKeyAlias') ?: ''
            keyPassword findProperty('catatReleaseKeyPassword') ?: ''
        }
`;

const RELEASE_TYPE_OLD = `release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`;

const RELEASE_TYPE_NEW = `release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.release`;

module.exports = function withReleaseSigning(config) {
  if (!process.env.CATAT_RELEASE_STORE_FILE) return config;
  return withAppBuildGradle(config, (mod) => {
    let src = mod.modResults.contents;
    if (src.includes('catatReleaseStoreFile')) return mod; // idempotent
    if (!src.includes(RELEASE_TYPE_OLD)) throw new Error('withReleaseSigning: release signingConfig anchor tidak ditemukan');
    src = src.replace('signingConfigs {\n        debug {', `signingConfigs {\n${RELEASE_SIGNING}        debug {`);
    src = src.replace(RELEASE_TYPE_OLD, RELEASE_TYPE_NEW);
    mod.modResults.contents = src;
    return mod;
  });
};
