import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import KeyboardSafeArea from '../../src/components/KeyboardSafeArea';
import { ApiError } from '../../src/api/client';
import { useAuthStore } from '../../src/store/auth';
import {
  ALLOW_SERVER_CONFIG,
  getApiBaseUrl,
  normalizeServerUrl,
  useServerConfigStore,
} from '../../src/store/serverConfig';

function loginErrorMessage(err: unknown): string {
  const code = err instanceof ApiError ? err.code : 'UNKNOWN';
  switch (code) {
    case 'WRONG_CREDENTIALS':
      return 'Username atau password salah.';
    case 'NETWORK_ERROR':
      return 'Koneksi bermasalah. Periksa jaringan, coba lagi.';
    case 'DB_ERROR':
      return 'Server bermasalah. Coba lagi.';
    default:
      return 'Gagal masuk. Coba lagi.';
  }
}

export default function LoginScreen() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const passwordRef = useRef<TextInputInstance>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setBaseUrl = useServerConfigStore((s) => s.setBaseUrl);
  const resetBaseUrl = useServerConfigStore((s) => s.reset);
  const [showServer, setShowServer] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());
  const [serverError, setServerError] = useState<string | null>(null);

  const saveServer = () => {
    const normalized = normalizeServerUrl(serverUrl);
    if (!normalized) {
      setServerError('Alamat server tidak valid (http:// atau https://).');
      return;
    }
    setBaseUrl(normalized);
    setServerUrl(normalized);
    setServerError(null);
  };

  const resetServer = async () => {
    await resetBaseUrl();
    setServerUrl(getApiBaseUrl());
    setServerError(null);
  };

  const canSubmit = !loading && username.trim().length > 0 && password.length > 0;

  const onSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    setError(null);
    try {
      await login(username, password);
      router.replace('/beranda');
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-light-background">
      <KeyboardSafeArea>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          className="px-page-margin py-gutter-lg"
        >
          <View className="flex-1 gap-gutter-xl">
            <View className="items-center gap-gutter-md rounded-lg bg-navy-header px-gutter-xl py-gutter-xl shadow-sm">
              <View className="flex-row items-center gap-gutter-sm rounded-full border border-light-outline/30 bg-navy-badge px-gutter-md py-gutter-sm">
                <View className="h-8 w-8 items-center justify-center rounded-full bg-light-primary">
                  <Ionicons name="flame" size={18} color="#FFFFFF" />
                </View>
                <View className="h-8 w-8 items-center justify-center rounded-full bg-emerald-tint">
                  <Ionicons name="car" size={18} color="#065F46" />
                </View>
              </View>
              <View className="items-center gap-1">
                <Text className="font-headline text-headline-lg text-on-navy-header">Catat BBM</Text>
                <Text className="font-body text-body-sm text-on-navy-badge">
                  Pencatatan Konsumsi BBM Armada
                </Text>
              </View>
            </View>

            <View className="flex-1 justify-center">
              <View className="gap-gutter-lg rounded-lg border border-light-surface-container bg-light-surface-container-lowest p-gutter-xl shadow-sm">
                <View className="gap-1">
                  <Text className="font-headline text-headline-lg text-navy-header">
                    Masuk Akun Driver
                  </Text>
                  <Text className="font-body text-body-sm text-light-on-surface-variant">
                    Gunakan username yang terdaftar di Data Master.
                  </Text>
                </View>

                {error ? (
                  <View
                    accessibilityRole="alert"
                    className="rounded border border-light-error bg-light-error/10 px-gutter-md py-gutter-sm"
                  >
                    <Text className="font-body text-body-sm text-light-error">{error}</Text>
                  </View>
                ) : null}

                <View className="gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">Username</Text>
                  <View className="min-h-11 flex-row items-center gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm">
                    <Ionicons name="person-outline" size={18} color="#64748B" />
                    <TextInput
                      value={username}
                      onChangeText={(value) => setUsername(value.toUpperCase())}
                      placeholder="Masukkan username"
                      placeholderTextColor="#64748B"
                      keyboardType="default"
                      autoCapitalize="characters"
                      autoCorrect={false}
                      autoComplete="username"
                      accessibilityLabel="Username"
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => passwordRef.current?.focus()}
                      className="w-full min-w-0 flex-1 border-0 bg-transparent p-0 font-body text-body-md text-light-on-surface"
                    />
                  </View>
                </View>

                <View className="gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">Kata Sandi</Text>
                  <View className="min-h-11 flex-row items-center gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm">
                    <Ionicons name="lock-closed-outline" size={18} color="#64748B" />
                    <TextInput
                      ref={passwordRef}
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Masukkan kata sandi"
                      placeholderTextColor="#64748B"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoComplete="current-password"
                      accessibilityLabel="Kata Sandi"
                      returnKeyType="done"
                      onSubmitEditing={onSubmit}
                      className="w-full min-w-0 flex-1 border-0 bg-transparent p-0 font-body text-body-md text-light-on-surface"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      hitSlop={8}
                      onPress={() => setShowPassword((value) => !value)}
                      className="active:opacity-60"
                    >
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color="#64748B"
                      />
                    </Pressable>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Masuk"
                  disabled={!canSubmit}
                  onPress={onSubmit}
                  className={`w-full flex-row items-center justify-center gap-2 rounded bg-light-primary px-gutter-lg py-gutter-md shadow-sm active:opacity-90 ${
                    canSubmit ? '' : 'opacity-50'
                  }`}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Ionicons name="log-in-outline" size={18} color="#FFFFFF" />
                  )}
                  <Text className="font-label text-label-lg text-light-on-primary">Masuk</Text>
                </Pressable>

                {ALLOW_SERVER_CONFIG ? (
                  <View className="gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Pengaturan Server"
                      onPress={() => setShowServer((value) => !value)}
                      className="flex-row items-center justify-between gap-gutter-sm active:opacity-60"
                    >
                      <View className="flex-row items-center gap-gutter-sm">
                        <Ionicons name="server-outline" size={18} color="#64748B" />
                        <Text className="font-label text-label-md text-navy-header">
                          Pengaturan Server
                        </Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        className="flex-1 text-right font-mono text-label-sm text-light-on-surface-variant"
                      >
                        {getApiBaseUrl()}
                      </Text>
                    </Pressable>

                    {showServer ? (
                      <View className="gap-gutter-sm">
                        <TextInput
                          value={serverUrl}
                          onChangeText={setServerUrl}
                          placeholder="https://contoh.trycloudflare.com"
                          placeholderTextColor="#64748B"
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="url"
                          accessibilityLabel="Alamat Server"
                          className="min-h-11 rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface"
                        />
                        {serverError ? (
                          <Text
                            accessibilityRole="alert"
                            className="font-body text-body-sm text-light-error"
                          >
                            {serverError}
                          </Text>
                        ) : null}
                        <View className="flex-row gap-gutter-sm">
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Simpan Server"
                            onPress={saveServer}
                            className="flex-1 items-center rounded bg-light-primary px-gutter-md py-gutter-sm active:opacity-90"
                          >
                            <Text className="font-label text-label-md text-light-on-primary">
                              Simpan
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Reset Server"
                            onPress={() => void resetServer()}
                            className="flex-1 items-center rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm active:bg-light-surface-container-low"
                          >
                            <Text className="font-label text-label-md text-light-on-surface">
                              Reset
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>

            <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
              Akses khusus driver terdaftar • Dikelola oleh Super Admin
            </Text>
          </View>
        </ScrollView>
      </KeyboardSafeArea>
    </SafeAreaView>
  );
}
