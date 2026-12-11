// Modal buka kunci edit profil: kode akses 6 digit divalidasi ke server
// sebelum form edit ditampilkan. Kode yang valid diserahkan ke pemanggil.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { apiFetch } from '../api/client';
import { isSixDigitCode } from '../profile/unlock';

export type CodeUnlockModalProps = {
  visible: boolean;
  vehicleId: string;
  onCancel: () => void;
  onValidated: (code: string) => void;
  onError: (message: string) => void;
  onSubmit?: () => void;
};

function errorMessage(code?: string): string {
  switch (code) {
    case 'CODE_INVALID':
      return 'Kode salah atau kedaluwarsa.';
    case 'NETWORK_ERROR':
      return 'Koneksi bermasalah. Coba lagi.';
    case 'DB_ERROR':
      return 'Server bermasalah.';
    default:
      return 'Gagal.';
  }
}

export default function CodeUnlockModal({
  visible,
  vehicleId,
  onCancel,
  onValidated,
  onError,
  onSubmit,
}: CodeUnlockModalProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Setiap kali modal dibuka, mulai dari kode kosong.
  useEffect(() => {
    if (visible) {
      setCode('');
      setError(null);
      setSubmitting(false);
    }
  }, [visible]);

  const submit = async () => {
    if (submitting) return;
    if (!isSixDigitCode(code)) {
      setError('Masukkan 6 digit kode.');
      return;
    }
    onSubmit?.();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/profile-codes/validate', {
        method: 'POST',
        body: { code, vehicleId },
      });
      onValidated(code);
    } catch (err) {
      const message = errorMessage((err as { code?: string }).code);
      setError(message);
      onError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        className="flex-1 bg-navy-header/60 p-page-margin"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 24 }}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        >
          <View className="w-full max-w-sm flex-col gap-gutter-lg rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-xl shadow-lg">
          <View className="flex-col items-center gap-gutter-sm">
            <View className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-border bg-amber-tint">
              <Ionicons name="shield-checkmark" size={22} color="#92400E" />
            </View>
            <Text className="text-center font-headline text-title-md text-navy-header">
              Otorisasi Super Admin
            </Text>
            <Text className="text-center font-body text-body-sm text-light-on-surface-variant">
              Masukkan 6 digit kode akses dari Super Admin untuk membuka kunci pengeditan data
              kendaraan.
            </Text>
          </View>

          <TextInput
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="6 digit"
            placeholderTextColor="#64748B"
            editable={!submitting}
            autoFocus
            accessibilityLabel="Kode akses 6 digit"
            className={`rounded border bg-light-surface-container-lowest px-gutter-md py-gutter-md text-center font-mono text-mono-md text-navy-header ${
              error ? 'border-light-error' : 'border-light-outline-variant'
            }`}
          />

          {error ? (
            <Text className="text-center font-body text-body-sm text-light-error">{error}</Text>
          ) : null}

          <View className="flex flex-row items-center justify-end gap-gutter-sm">
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={onCancel}
              className="rounded px-gutter-md py-gutter-sm active:bg-light-surface-container-low"
            >
              <Text className="font-label text-label-md text-light-on-surface-variant">Batal</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => void submit()}
              className={`flex flex-row items-center gap-1.5 rounded px-gutter-md py-gutter-sm ${
                submitting ? 'bg-light-surface-container' : 'bg-light-primary active:opacity-90'
              }`}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="lock-open" size={16} color="#FFFFFF" />
              )}
              <Text className="font-label text-label-md text-light-on-primary">Buka Kunci</Text>
            </Pressable>
          </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
