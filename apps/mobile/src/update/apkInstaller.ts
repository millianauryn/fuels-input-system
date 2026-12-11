// APK diunduh di dalam aplikasi lalu diserahkan ke PackageInstaller Android.
// Pengguna harus mengetuk Install di konfirmasi Android, dan memberi izin
// "pasang aplikasi tak dikenal" sekali per perangkat jika diminta.
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';

const APK_MIME = 'application/vnd.android.package-archive';
const ACTION_INSTALL_PACKAGE = 'android.intent.action.INSTALL_PACKAGE';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

export async function downloadAndInstallApk(url: string): Promise<void> {
  if (Platform.OS !== 'android') throw new Error('Instalasi APK hanya tersedia di Android');
  if (!url.trim()) throw new Error('URL pembaruan kosong');

  const cacheDirectory = FileSystem.cacheDirectory;
  if (!cacheDirectory) throw new Error('Cache aplikasi tidak tersedia');

  const directory = `${cacheDirectory}apk-updates/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });

  const localUri = `${directory}catat-bbm-update-${Date.now()}.apk`;
  await FileSystem.downloadAsync(url, localUri);
  const contentUri = await FileSystem.getContentUriAsync(localUri);

  await IntentLauncher.startActivityAsync(ACTION_INSTALL_PACKAGE, {
    data: contentUri,
    type: APK_MIME,
    flags: FLAG_GRANT_READ_URI_PERMISSION,
    extra: { 'android.intent.extra.RETURN_RESULT': true },
  });
}

export async function openInstallUnknownAppsSettings(packageName = 'id.catatbbm'): Promise<void> {
  await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.MANAGE_UNKNOWN_APP_SOURCES, {
    data: `package:${packageName}`,
  });
}
