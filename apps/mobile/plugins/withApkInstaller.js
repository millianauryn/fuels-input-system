// Expo config plugin: wire Android FileSystemFileProvider + package-installer intents
// untuk in-app APK updater. Tidak mengaktifkan silent install; sistem Android
// tetap meminta konfirmasi pengguna + izin "pasang aplikasi tak dikenal".
const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

function ensureArray(obj, key) {
  obj[key] = obj[key] ?? [];
  return obj[key];
}

function injectAndroidShim(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const packageName = config.android?.package ?? 'id.catatbbm';
      const projectRoot = mod.modRequest.platformProjectRoot;
      const javaPath = path.join(projectRoot, 'app', 'src', 'main', 'java', ...packageName.split('.'));
      fs.mkdirSync(javaPath, { recursive: true });
      const shim = `package ${packageName};

import androidx.core.content.FileProvider;

public class FileSystemFileProvider extends FileProvider {}
`;
      fs.writeFileSync(path.join(javaPath, 'FileSystemFileProvider.java'), shim);
      return mod;
    },
  ]);
}

function injectManifest(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const application = ensureArray(manifest, 'application')[0];
    if (!application) throw new Error('withApkInstaller: application tidak ditemukan');

    const providers = ensureArray(application, 'provider');

    // expo-file-system ships a `.FileSystemFileProvider` registration pointing at
    // app package; replace it with app-level shim that actually exists.
    for (let i = providers.length - 1; i >= 0; i--) {
      const name = providers[i]?.$?.['android:name'];
      if (name === 'expo.modules.filesystem.FileSystemFileProvider') providers.splice(i, 1);
      // remove my earlier injected app provider to avoid duplicates; re-add cleanly
      if (name === '.FileSystemFileProvider' || name === '${packageName}.FileSystemFileProvider') providers.splice(i, 1);
    }

    providers.push({
      $: {
        'android:name': '.FileSystemFileProvider',
        'android:authorities': '${applicationId}.FileSystemFileProvider',
        'android:exported': 'false',
        'android:grantUriPermissions': 'true',
      },
      'meta-data': [
        {
          $: {
            'android:name': 'android.support.FILE_PROVIDER_PATHS',
            'android:resource': '@xml/file_system_provider_paths',
          },
        },
      ],
    });

    const queries = ensureArray(manifest, 'queries');
    const queriesObj = queries[0] ?? {};
    queries[0] = queriesObj;

    const intents = ensureArray(queriesObj, 'intent');
    const intentExists = (actionName) =>
      intents.some((i) => i?.action?.[0]?.$?.['android:name'] === actionName);

    if (!intentExists('android.intent.action.INSTALL_PACKAGE')) {
      intents.push({
        action: [{ $: { 'android:name': 'android.intent.action.INSTALL_PACKAGE' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'application/vnd.android.package-archive' } }],
      });
    }
    if (!intentExists('android.settings.MANAGE_UNKNOWN_APP_SOURCES')) {
      intents.push({ action: [{ $: { 'android:name': 'android.settings.MANAGE_UNKNOWN_APP_SOURCES' } }] });
    }

    return mod;
  });
}

module.exports = function withApkInstaller(config) {
  return injectAndroidShim(injectManifest(config));
};
