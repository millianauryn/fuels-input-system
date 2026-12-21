// Profil kendaraan driver: data baca-saja, buka kunci dengan kode Super Admin,
// lalu edit field yang diizinkan server. Data dimuat ulang setiap layar fokus.
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useReducer, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiFetch } from '../../src/api/client';
import CodeUnlockModal from '../../src/components/CodeUnlockModal';
import KeyboardSafeArea from '../../src/components/KeyboardSafeArea';
import ServerSettings from '../../src/components/ServerSettings';
import ServerStatus from '../../src/components/ServerStatus';
import { fmtKm } from '../../src/form/refuelForm';
import {
  changedFields,
  INITIAL_UNLOCK_STATE,
  toProfileFields,
  unlockReducer,
  validateProfileForm,
  type ProfileFieldValues,
} from '../../src/profile/unlock';
import { useAuthStore, type AuthUser, type VehicleCard } from '../../src/store/auth';

type MeResponse = { user: AuthUser; vehicle: VehicleCard | null };

const APP_VERSION = Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '—';

function saveErrorMessage(code?: string): string {
  switch (code) {
    case 'FIELD_FORBIDDEN':
      return 'Field ini tidak boleh diubah.';
    case 'PLATE_TAKEN':
      return 'Nomor polisi sudah dipakai kendaraan lain.';
    case 'DRIVER_TAKEN':
      return 'Driver sudah memegang kendaraan lain.';
    case 'VALIDATION_ERROR':
      return 'Data tidak valid. Periksa kembali isian.';
    case 'FORBIDDEN':
      return 'Akses ditolak.';
    case 'NETWORK_ERROR':
      return 'Koneksi bermasalah. Coba lagi.';
    case 'DB_ERROR':
      return 'Server bermasalah.';
    default:
      return 'Gagal menyimpan profil.';
  }
}

function Spec({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <View className="flex w-full flex-row items-start gap-gutter-sm">
      <Ionicons name={icon} size={18} color="#047857" style={{ marginTop: 2 }} />
      <View className="flex min-w-0 flex-col">
        <Text className="font-label text-label-sm text-light-on-surface-variant">{label}</Text>
        <Text
          className={`${mono ? 'font-mono' : 'font-title'} text-title-sm text-navy-header`}
          numberOfLines={2}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  multiline = false,
  placeholder,
  error,
  secure = false,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  keyboardType?: 'default' | 'number-pad';
  multiline?: boolean;
  placeholder?: string;
  error?: string;
  secure?: boolean;
}) {
  return (
    <View className="flex flex-col gap-1.5">
      <Text className="font-label text-label-md text-navy-header">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        multiline={multiline}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor="#64748B"
        accessibilityLabel={label}
        className={`rounded border bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface ${
          error ? 'border-light-error' : 'border-light-outline-variant'
        } ${multiline ? 'min-h-[72px]' : ''}`}
        style={multiline ? { textAlignVertical: 'top' } : undefined}
      />
      {error ? <Text className="font-body text-body-sm text-light-error">{error}</Text> : null}
    </View>
  );
}

export default function ProfilScreen() {
  const router = useRouter();
  const vehicle = useAuthStore((s) => s.vehicle);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwNotice, setPwNotice] = useState<string | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);

  const [unlock, dispatch] = useReducer(unlockReducer, INITIAL_UNLOCK_STATE);
  const [modalVisible, setModalVisible] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileFieldValues | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Segarkan kartu kendaraan dari server; offline tetap memakai data store.
      void apiFetch<MeResponse>('/me')
        .then((me) => {
          if (active) useAuthStore.setState({ user: me.user, vehicle: me.vehicle });
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, []),
  );

  const setField = <K extends keyof ProfileFieldValues>(
    key: K,
    value: ProfileFieldValues[K],
  ) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setDirty(true);
  };

  const openEdit = () => {
    if (!vehicle) return;
    // Setelah CODE_INVALID, isian lama dipertahankan; jangan timpa dengan data server.
    if (!dirty || !form) setForm(toProfileFields(vehicle));
    setSaveError(null);
    setNotice(null);
    setFieldErrors({});
    dispatch({ type: 'SUBMIT' });
    setModalVisible(true);
  };

  const cancelModal = () => {
    setModalVisible(false);
    dispatch({ type: 'CANCEL' });
  };

  const onValidated = (validCode: string) => {
    setCode(validCode);
    setModalVisible(false);
    dispatch({ type: 'SUCCESS' });
  };

  const onCodeError = (message: string) => {
    dispatch({ type: 'FAILURE', message });
  };

  const cancelEdit = () => {
    dispatch({ type: 'RELOCK' });
    setCode(null);
    setDirty(false);
    setFieldErrors({});
    setForm(vehicle ? toProfileFields(vehicle) : null);
    setSaveError(null);
  };

  const save = async () => {
    if (!vehicle || !form || !code || saving) return;
    // Server menerima string kosong: field wajib dicek di sini dulu.
    const errors = validateProfileForm(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const patch = changedFields(toProfileFields(vehicle), form);
    if (Object.keys(patch).length === 0) {
      setSaveError('Tidak ada perubahan.');
      return;
    }

    setSaving(true);
    setSaveError(null);
    setNotice(null);
    try {
      const updated = await apiFetch<VehicleCard>(`/vehicles/${vehicle.id}`, {
        method: 'PATCH',
        body: { ...patch, code },
      });
      useAuthStore.setState({ vehicle: updated });
      setForm(toProfileFields(updated));
      setFieldErrors({});
      setCode(null);
      setDirty(false);
      dispatch({ type: 'RELOCK' });
      setNotice('Profil tersimpan.');
    } catch (err) {
      const errCode = (err as { code?: string }).code;
      if (errCode === 'CODE_INVALID') {
        // Kode sekali-pakai sudah hangus: kunci lagi, isian tetap.
        setCode(null);
        dispatch({ type: 'RELOCK' });
        setSaveError('Kode tidak berlaku lagi. Buat kode baru dari admin.');
      } else {
        setSaveError(saveErrorMessage(errCode));
      }
    } finally {
      setSaving(false);
    }
  };

  const unlocked = unlock.status === 'unlocked';

  const changePassword = async () => {
    if (pwSaving) return;
    setPwError(null);
    setPwNotice(null);
    if (newPassword.length < 6) {
      setPwError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Konfirmasi kata sandi tidak sama.');
      return;
    }
    setPwSaving(true);
    try {
      await apiFetch('/me/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwNotice('Kata sandi berhasil diubah.');
    } catch (err) {
      const errCode = (err as { code?: string }).code;
      setPwError(
        errCode === 'WRONG_PASSWORD'
          ? 'Kata sandi lama salah.'
          : errCode === 'VALIDATION_ERROR'
            ? 'Kata sandi baru minimal 6 karakter.'
            : errCode === 'NETWORK_ERROR'
              ? 'Koneksi bermasalah. Coba lagi.'
              : 'Gagal mengubah kata sandi.',
      );
    } finally {
      setPwSaving(false);
    }
  };

  const doLogout = async () => {
    await logout();
    router.replace('/(auth)/login');
  };
  const lockedBadge =
    unlock.status === 'validating'
      ? { icon: 'hourglass-outline' as const, label: 'Memeriksa Kode', className: 'bg-amber-tint border-amber-border', text: 'text-on-amber-tint' }
      : unlocked
        ? { icon: 'lock-open' as const, label: 'Terbuka • Mode Edit', className: 'bg-emerald-tint border-emerald-border', text: 'text-on-emerald-tint' }
        : { icon: 'lock-closed' as const, label: 'Terkunci • Mode Baca', className: 'bg-amber-tint border-amber-border', text: 'text-on-amber-tint' };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
      <View className="bg-navy-header px-page-margin py-gutter-md">
        <View className="flex flex-row items-center justify-between gap-gutter-sm">
          <View className="flex min-w-0 flex-col">
            <Text className="font-headline text-title-md text-on-navy-header">Profil Mobil</Text>
            <Text className="font-body text-body-sm text-on-navy-badge">
              Informasi & Profil Kendaraan
            </Text>
          </View>
          <View
            className={`flex shrink-0 flex-row items-center gap-1 rounded-full border px-2.5 py-1 ${lockedBadge.className}`}
          >
            <Ionicons name={lockedBadge.icon} size={12} color={unlocked ? '#065F46' : '#92400E'} />
            <Text className={`font-label text-label-sm ${lockedBadge.text}`}>
              {lockedBadge.label}
            </Text>
          </View>
        </View>
        {/* Koneksi ke server bisa dicek tanpa mengirim data pengisian. */}
        <View className="mt-gutter-sm">
          <ServerStatus />
        </View>
      </View>

      <KeyboardSafeArea>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex flex-col gap-gutter-lg px-page-margin pb-gutter-xl pt-gutter-lg">
            {notice ? (
              <View className="flex flex-row items-center gap-gutter-sm rounded-md border border-emerald-border bg-emerald-tint p-gutter-md">
                <Ionicons name="checkmark-circle-outline" size={18} color="#065F46" />
                <Text className="flex-1 font-body text-body-sm text-on-emerald-tint">{notice}</Text>
              </View>
            ) : null}
            {saveError ? (
              <View className="flex flex-row items-center gap-gutter-sm rounded-md border border-light-error bg-light-surface-container-lowest p-gutter-md">
                <Ionicons name="alert-circle-outline" size={18} color="#DC2626" />
                <Text className="flex-1 font-body text-body-sm text-light-error">{saveError}</Text>
              </View>
            ) : null}

            {/* Kartu akun: nama user, cabang, dan area (vertikal). */}
            <View className="flex flex-col gap-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg">
              <View className="flex flex-row items-start gap-gutter-md">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-emerald-tint">
                  <Ionicons name="person" size={22} color="#065F46" />
                </View>
                <View className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Text className="font-title text-title-sm text-navy-header" numberOfLines={2}>
                    {user?.name ?? 'Pengguna'}
                  </Text>
                  <Text className="font-body text-body-sm text-light-on-surface-variant" numberOfLines={2}>
                    {user?.branch || 'Cabang belum diisi'}
                  </Text>
                  <Text className="font-body text-body-sm text-light-on-surface-variant" numberOfLines={2}>
                    {user?.area || 'Area belum diisi'}
                  </Text>
                  <Text className="font-label text-label-sm text-light-on-surface-variant" numberOfLines={1}>
                    @{user?.username ?? '-'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Menu akun"
                  hitSlop={8}
                  onPress={() => setMenuVisible(true)}
                  className="h-9 w-9 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-lowest active:bg-light-surface-container-low"
                >
                  <Ionicons name="ellipsis-vertical" size={18} color="#0F172A" />
                </Pressable>
              </View>
            </View>

            {!vehicle ? (
              <View className="flex flex-col items-center gap-gutter-sm rounded-md border border-amber-border bg-amber-tint p-gutter-lg">
                <Ionicons name="car-outline" size={24} color="#92400E" />
                <Text className="text-center font-title text-title-sm text-on-amber-tint">
                  Belum ada mobil yang ditugaskan.
                </Text>
                <Text className="text-center font-body text-body-sm text-on-amber-tint">
                  Hubungi admin untuk penugasan kendaraan.
                </Text>
              </View>
            ) : unlocked && form ? (
              <View className="flex flex-col gap-gutter-md rounded-md border border-emerald-border bg-light-surface-container-lowest p-gutter-lg">
                <View className="flex flex-row items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
                  <Text className="font-title text-title-md text-navy-header">Edit Profil</Text>
                  <View className="flex flex-row items-center gap-1 rounded-full border border-emerald-border bg-emerald-tint px-2.5 py-0.5">
                    <Ionicons name="key-outline" size={12} color="#065F46" />
                    <Text className="font-label text-label-sm text-on-emerald-tint">Terbuka</Text>
                  </View>
                </View>

                <Field
                  label="No. Polisi"
                  value={form.plateNumber}
                  onChangeText={(text) => setField('plateNumber', text)}
                  placeholder="DA 8192 PB"
                  error={fieldErrors.plateNumber}
                />
                <Field
                  label="Merk Kendaraan"
                  value={form.brand}
                  onChangeText={(text) => setField('brand', text)}
                  placeholder="Mitsubishi"
                  error={fieldErrors.brand}
                />
                <Field
                  label="Tahun Pembuatan"
                  value={form.year}
                  onChangeText={(text) => setField('year', text)}
                  keyboardType="number-pad"
                  placeholder="2023"
                  error={fieldErrors.year}
                />
                <Field
                  label="Nomor Rangka"
                  value={form.chassisNumber}
                  onChangeText={(text) => setField('chassisNumber', text)}
                  placeholder="MHML300P2023884910"
                  error={fieldErrors.chassisNumber}
                />
                <Field
                  label="Jenis Kendaraan"
                  value={form.vehicleType}
                  onChangeText={(text) => setField('vehicleType', text)}
                  placeholder="Pick Up Bak Terbuka"
                  error={fieldErrors.vehicleType}
                />

                <View className="flex flex-col gap-1.5">
                  <Text className="font-label text-label-md text-navy-header">Transmisi</Text>
                  <View className="flex flex-row gap-gutter-sm">
                    {(['manual', 'matic'] as const).map((option) => (
                      <Pressable
                        key={option}
                        accessibilityRole="button"
                        onPress={() => setField('transmission', option)}
                        className={`flex-1 items-center rounded border px-gutter-md py-gutter-sm ${
                          form.transmission === option
                            ? 'border-emerald-brand bg-emerald-tint'
                            : 'border-light-outline-variant bg-light-surface-container-lowest'
                        }`}
                      >
                        <Text
                          className={`font-label text-label-md ${
                            form.transmission === option
                              ? 'text-on-emerald-tint'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          {option === 'manual' ? 'Manual' : 'Matic'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <Field
                  label="Keterangan Mobil"
                  value={form.notes}
                  onChangeText={(text) => setField('notes', text)}
                  multiline
                  placeholder="Catatan unit"
                  error={fieldErrors.notes}
                />

                <View className="flex flex-col gap-gutter-sm border-t border-light-outline-variant pt-gutter-md">
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving}
                    onPress={() => void save()}
                    className={`flex w-full flex-row items-center justify-center gap-2 rounded px-gutter-lg py-gutter-md ${
                      saving ? 'bg-light-surface-container' : 'bg-light-primary active:opacity-90'
                    }`}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="save-outline" size={18} color="#FFFFFF" />
                    )}
                    <Text className="font-label text-label-lg text-light-on-primary">
                      Simpan Perubahan
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving}
                    onPress={cancelEdit}
                    className="flex w-full items-center rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-md active:bg-light-surface-container-low"
                  >
                    <Text className="font-label text-label-lg text-light-on-surface-variant">
                      Batal
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View className="flex flex-col gap-gutter-lg rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg">
                  <View className="flex flex-row items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
                    <View className="flex min-w-0 flex-col gap-1.5">
                      <Text className="font-headline text-headline-lg text-navy-header">
                        {vehicle.brand} {vehicle.vehicleType}
                      </Text>
                      <View className="flex flex-row flex-wrap items-center gap-gutter-sm">
                        <View className="rounded bg-navy-header px-2.5 py-0.5">
                          <Text className="font-mono text-label-md text-on-navy-header">
                            {vehicle.plateNumber}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <View
                      className={`flex shrink-0 flex-row items-center gap-1 rounded-full border px-2.5 py-0.5 ${
                        vehicle.active === false
                          ? 'border-light-outline-variant bg-light-surface-container-low'
                          : 'border-emerald-border bg-emerald-tint'
                      }`}
                    >
                      <Ionicons
                        name={vehicle.active === false ? 'close-circle' : 'checkmark-circle'}
                        size={12}
                        color={vehicle.active === false ? '#475569' : '#065F46'}
                      />
                      <Text
                        className={`font-label text-label-sm ${
                          vehicle.active === false
                            ? 'text-light-on-surface-variant'
                            : 'text-on-emerald-tint'
                        }`}
                      >
                        {vehicle.active === false ? 'Nonaktif' : 'Aktif'}
                      </Text>
                    </View>
                  </View>

                  <View className="flex flex-col gap-gutter-md">
                    <Spec icon="car-outline" label="Merk Kendaraan" value={vehicle.brand} />
                    <Spec icon="calendar-outline" label="Tahun Pembuatan" value={String(vehicle.year)} />
                    <Spec icon="pricetag-outline" label="No. Polisi" value={vehicle.plateNumber} mono />
                    <Spec icon="person-outline" label="Nama Driver" value={user?.name ?? 'Driver'} />
                    <Spec
                      icon="qr-code-outline"
                      label="Nomor Rangka"
                      value={vehicle.chassisNumber}
                      mono
                    />
                    <Spec icon="bus-outline" label="Jenis Kendaraan" value={vehicle.vehicleType} />
                    <Spec
                      icon="settings-outline"
                      label="Transmisi"
                      value={vehicle.transmission === 'manual' ? 'Manual' : 'Matic'}
                    />
                  </View>

                  <View className="flex flex-col gap-1 rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md">
                    <Text className="font-label text-label-md text-navy-header">
                      Keterangan Mobil
                    </Text>
                    <Text className="font-body text-body-sm text-light-on-surface-variant">
                      {vehicle.notes || '-'}
                    </Text>
                  </View>

                  <View className="flex flex-col gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md">
                    <View className="flex flex-row items-center justify-between gap-gutter-sm">
                      <Text className="font-label text-label-sm text-light-on-surface-variant">
                        KM Awal
                      </Text>
                      <Text className="font-mono text-label-md text-navy-header">
                        {fmtKm(vehicle.initialKm)}
                      </Text>
                    </View>
                    <View className="flex flex-row items-center justify-between gap-gutter-sm">
                      <Text className="font-label text-label-sm text-light-on-surface-variant">
                        ID Driver
                      </Text>
                      <Text className="flex-1 text-right font-mono text-label-sm text-navy-header" numberOfLines={1}>
                        {vehicle.driverId ?? '—'}
                      </Text>
                    </View>
                    <View className="flex flex-row items-center justify-between gap-gutter-sm">
                      <Text className="font-label text-label-sm text-light-on-surface-variant">
                        Status Unit
                      </Text>
                      <Text className="font-label text-label-md text-navy-header">
                        {vehicle.active === false ? 'Nonaktif' : 'Aktif'}
                      </Text>
                    </View>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={openEdit}
                  className="flex w-full flex-row items-center justify-center gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-md active:bg-light-surface-container-low"
                >
                  <Ionicons name="key-outline" size={18} color="#047857" />
                  <Text className="font-label text-label-lg text-navy-header">Edit Profil</Text>
                </Pressable>

                {unlock.status === 'error' && unlock.message ? (
                  <Text className="text-center font-body text-body-sm text-light-error">
                    {unlock.message}
                  </Text>
                ) : null}
              </>
            )}

            <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
              Catat BBM v{APP_VERSION}
            </Text>
          </View>
        </ScrollView>
      </KeyboardSafeArea>

      {/* Menu akun: ikon titik tiga → ubah kata sandi / keluar. */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable className="flex-1 justify-end bg-black/40" onPress={() => setMenuVisible(false)}>
          <KeyboardSafeArea className="flex-1 justify-end">
          <Pressable className="flex flex-col gap-gutter-sm rounded-t-xl bg-light-surface-container-lowest p-gutter-lg">
            <Text className="text-center font-title text-title-md text-navy-header">
              Menu Akun
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMenuVisible(false);
                setPwError(null);
                setPwNotice(null);
                setPasswordModalVisible(true);
              }}
              className="flex flex-row items-center gap-gutter-sm rounded border border-light-outline-variant px-gutter-md py-gutter-md active:bg-light-surface-container-low"
            >
              <Ionicons name="key-outline" size={18} color="#047857" />
              <Text className="font-label text-label-lg text-navy-header">Ubah Kata Sandi</Text>
            </Pressable>
            <ServerSettings />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMenuVisible(false);
                void doLogout();
              }}
              className="flex flex-row items-center gap-gutter-sm rounded border border-light-error px-gutter-md py-gutter-md active:bg-light-surface-container-low"
            >
              <Ionicons name="log-out-outline" size={18} color="#DC2626" />
              <Text className="font-label text-label-lg text-light-error">Keluar Akun</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMenuVisible(false)}
              className="flex items-center rounded px-gutter-md py-gutter-sm active:bg-light-surface-container-low"
            >
              <Text className="font-label text-label-lg text-light-on-surface-variant">Batal</Text>
            </Pressable>
          </Pressable>
          </KeyboardSafeArea>
        </Pressable>
      </Modal>

      {/* Pop-up form ganti kata sandi. */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/40"
          onPress={() => setPasswordModalVisible(false)}
        >
          <KeyboardSafeArea className="flex-1 justify-end">
          <Pressable className="flex flex-col gap-gutter-md rounded-t-xl bg-light-surface-container-lowest p-gutter-lg">
            <View className="flex flex-row items-center justify-between">
              <Text className="font-title text-title-md text-navy-header">Ubah Kata Sandi</Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setPasswordModalVisible(false)}
                className="h-8 w-8 items-center justify-center rounded-full active:bg-light-surface-container-low"
              >
                <Ionicons name="close" size={18} color="#0F172A" />
              </Pressable>
            </View>

            {pwNotice ? (
              <View className="flex flex-row items-center gap-gutter-sm rounded border border-emerald-border bg-emerald-tint p-gutter-sm">
                <Ionicons name="checkmark-circle-outline" size={16} color="#065F46" />
                <Text className="flex-1 font-body text-body-sm text-on-emerald-tint">{pwNotice}</Text>
              </View>
            ) : null}
            {pwError ? (
              <View className="flex flex-row items-center gap-gutter-sm rounded border border-light-error bg-light-surface-container-lowest p-gutter-sm">
                <Ionicons name="alert-circle-outline" size={16} color="#DC2626" />
                <Text className="flex-1 font-body text-body-sm text-light-error">{pwError}</Text>
              </View>
            ) : null}

            <Field
              label="Kata Sandi Lama"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Kata sandi saat ini"
              secure
            />
            <Field
              label="Kata Sandi Baru"
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Minimal 6 karakter"
              secure
            />
            <Field
              label="Konfirmasi Kata Sandi Baru"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Ulangi kata sandi baru"
              secure
            />

            <Pressable
              accessibilityRole="button"
              disabled={pwSaving}
              onPress={() => void changePassword()}
              className={`flex w-full flex-row items-center justify-center gap-2 rounded px-gutter-lg py-gutter-md ${
                pwSaving ? 'bg-light-surface-container' : 'bg-light-primary active:opacity-90'
              }`}
            >
              {pwSaving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="save-outline" size={18} color="#FFFFFF" />
              )}
              <Text className="font-label text-label-lg text-light-on-primary">
                Simpan Kata Sandi
              </Text>
            </Pressable>
          </Pressable>
          </KeyboardSafeArea>
        </Pressable>
      </Modal>

      {vehicle ? (
        <CodeUnlockModal
          visible={modalVisible}
          vehicleId={vehicle.id}
          onCancel={cancelModal}
          onValidated={onValidated}
          onError={onCodeError}
          onSubmit={() => dispatch({ type: 'SUBMIT' })}
        />
      ) : null}
    </SafeAreaView>
  );
}
