// Build + install APK lokal lewat kabel/adb. Updater in-app tetap dipertahankan.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidRoot = join(mobileRoot, 'android');
const apkPath = join(androidRoot, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const activity = 'id.catatbbm/.MainActivity';

export function parseDevices(output) {
  return String(output ?? '')
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const match = line.match(/^(\S+)\s+device\b/);
      return match ? match[1] : null;
    })
    .filter(Boolean);
}

export function pickSerial(serials, requested) {
  if (requested) {
    if (!serials.includes(requested)) throw new Error(`device ${requested} not found`);
    return requested;
  }
  if (serials.length === 0) throw new Error('no device connected');
  if (serials.length > 1) throw new Error('multiple devices; pass --device <serial>');
  return serials[0];
}

export function abiArg(abi) {
  const map = {
    'arm64-v8a': 'arm64-v8a',
    x86_64: 'x86_64',
    'armeabi-v7a': 'armeabi-v7a',
    x86: 'x86',
  };
  return map[String(abi ?? '').trim()] ?? null;
}

function args(argv) {
  const parsed = { device: undefined, abi: undefined, noLaunch: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--device') parsed.device = argv[++i];
    else if (argv[i] === '--abi') parsed.abi = argv[++i];
    else if (argv[i] === '--no-launch') parsed.noLaunch = true;
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  return parsed;
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: options.cwd ?? mobileRoot,
    encoding: 'utf8',
    stdio: options.stdio ?? 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${commandArgs.join(' ')} failed (${result.status})`);
  return result.stdout ?? '';
}

function main() {
  const options = args(process.argv.slice(2));

  if (!existsSync(androidRoot)) {
    throw new Error('android project missing; run: bunx expo prebuild --platform android');
  }

  const devicesOutput = run('adb', ['devices'], { stdio: 'pipe' });
  const serial = pickSerial(parseDevices(devicesOutput), options.device);
  const detectedAbi = run('adb', ['-s', serial, 'shell', 'getprop', 'ro.product.cpu.abi'], { stdio: 'pipe' });
  const architecture = abiArg(options.abi ?? detectedAbi);
  if (!architecture) throw new Error(`unsupported ABI: ${(options.abi ?? detectedAbi).trim()}`);

  const gradleArgs = ['assembleRelease', `-PreactNativeArchitectures=${architecture}`];
  if (process.platform === 'win32') {
    run('cmd.exe', ['/c', 'gradlew.bat', ...gradleArgs], { cwd: androidRoot });
  } else {
    run('./gradlew', gradleArgs, { cwd: androidRoot });
  }
  if (!existsSync(apkPath)) throw new Error(`APK missing: ${apkPath}`);

  run('adb', ['-s', serial, 'install', '-r', apkPath]);
  if (serial.startsWith('emulator-')) run('adb', ['-s', serial, 'reverse', 'tcp:3000', 'tcp:3003']);
  if (!options.noLaunch) run('adb', ['-s', serial, 'shell', 'am', 'start', '-n', activity]);

  console.log(`[install-android] installed on ${serial} (${architecture})`);
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(`[install-android] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
