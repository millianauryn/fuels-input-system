import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api';
import { groupBranchesByArea, validateUserForm, userErrorMessage, type BranchOption, type UserFormErrors, type UserFormValues, type UserRow } from '../user';

// Modal tambah/edit user: validasi client dulu, lalu POST/PATCH.
// Edit tidak menampilkan hash; password kosong = tidak dikirim (tidak diubah).
// Error server (USERNAME_TAKEN dsb.) tampil inline; NETWORK_ERROR/DB_ERROR
// menambah tombol Coba Lagi yang mengulang submit.

const EMPTY_FORM: UserFormValues = {
  name: '',
  username: '',
  password: '',
  role: 'driver',
  branch: '',
  area: '',
  branches: [],
  allBranches: false,
};

const fromUser = (u: UserRow): UserFormValues => ({
  name: u.name,
  username: u.username,
  password: '',
  role: u.role,
  branch: u.branch ?? '',
  area: u.area ?? '',
  branches: u.branches ?? [],
  allBranches: u.allBranches ?? false,
});

const INPUT_CLASS =
  'w-full px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-md placeholder:text-light-outline focus:outline-none focus:ring-2 focus:ring-light-secondary';
const MONO_INPUT_CLASS = `${INPUT_CLASS} font-mono text-mono-sm`;
const ERROR_TEXT_CLASS = 'font-label text-label-sm text-light-error';

function FieldError({ message }: { message: string | undefined }) {
  return message ? <p className={ERROR_TEXT_CLASS}>{message}</p> : null;
}

export default function UserFormModal({
  user,
  branchOptions,
  onClose,
  onSaved,
}: {
  user: UserRow | null; // null → mode tambah
  branchOptions: BranchOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<UserFormValues>(() => (user ? fromUser(user) : EMPTY_FORM));
  const [errors, setErrors] = useState<UserFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverCode, setServerCode] = useState<string | null>(null);

  const setField = (field: keyof UserFormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  const save = async () => {
    setSubmitting(true);
    setServerError(null);
    setServerCode(null);
    // Username di-trim (ruling Task 3); password dikirim mentah, tanpa trim.
    const body: Record<string, unknown> = {
      name: form.name.trim(),
      username: form.username.trim(),
      role: form.role,
      branch: form.branch.trim(),
      area: form.area.trim(),
      // Hanya dipakai server untuk role observer.
      branches: form.branches,
      allBranches: form.allBranches,
    };
    if (form.password !== '') body.password = form.password;
    try {
      if (user) await apiFetch(`/admin/users/${user.id}`, { method: 'PATCH', body });
      else await apiFetch('/admin/users', { method: 'POST', body });
      onSaved();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setServerCode(code);
      setServerError(userErrorMessage(code));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const errs = validateUserForm(form, user === null);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    void save();
  };

  const retryable = serverCode === 'NETWORK_ERROR' || serverCode === 'DB_ERROR';

  return (
    <div className="fixed inset-0 z-50 bg-sidebar-navy/70 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-form-title"
        className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-xl flex flex-col max-h-[calc(100dvh-2rem)]"
      >
        <header className="shrink-0 flex items-start justify-between gap-gutter-md px-6 py-4 border-b border-light-outline-variant">
          <div>
            <h2 id="user-form-title" className="font-headline text-headline-sm text-light-on-surface">
              {user ? 'Edit User' : 'Tambah User Baru'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Username dipakai untuk login aplikasi mobile dan dashboard web.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup modal"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0"
          >
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {serverError && (
          <div role="alert" className="mx-6 mt-4 flex items-start gap-gutter-sm p-3.5 rounded bg-light-error-container text-light-on-error-container">
            <span className="material-symbols-outlined text-headline-sm shrink-0" aria-hidden="true">
              error
            </span>
            <p className="font-body text-body-sm flex-1">{serverError}</p>
            {retryable && (
              <button
                type="button"
                onClick={() => void save()}
                disabled={submitting}
                className="font-label text-label-md underline underline-offset-2 disabled:opacity-60"
              >
                Coba Lagi
              </button>
            )}
          </div>
        )}

        <form id="user-form" onSubmit={handleSubmit} noValidate className="min-h-0 flex-1 overscroll-contain p-6 overflow-y-auto grid grid-cols-1 gap-gutter-md scroll-p-4">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="user-name" className="font-label text-label-md text-light-on-surface">
              Nama
            </label>
            <input id="user-name" type="text" value={form.name} onChange={setField('name')} className={INPUT_CLASS} />
            <FieldError message={errors.name} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="user-username" className="font-label text-label-md text-light-on-surface">
              Username
            </label>
            <input
              id="user-username"
              type="text"
              inputMode="tel"
              value={form.username}
              onChange={setField('username')}
              className={MONO_INPUT_CLASS}
            />
            <FieldError message={errors.username} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="user-password" className="font-label text-label-md text-light-on-surface">
              Kata Sandi
            </label>
            <input
              id="user-password"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={setField('password')}
              placeholder={user ? 'Kosongkan jika tidak diubah' : 'Minimal 6 karakter'}
              className={INPUT_CLASS}
            />
            <FieldError message={errors.password} />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="user-role" className="font-label text-label-md text-light-on-surface">
              Role
            </label>
            <select id="user-role" value={form.role} onChange={setField('role')} className={INPUT_CLASS}>
              <option value="driver">Driver</option>
              <option value="observer">Observer</option>
              <option value="superadmin">Super Admin</option>
            </select>
            <FieldError message={errors.role} />
          </div>

          {form.role === 'observer' ? (
            <div className="flex flex-col gap-2 rounded border border-light-outline-variant bg-light-surface-container-low p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface">Akses Cabang</span>
                <label htmlFor="observer-all-branches" className="flex items-center gap-1.5 font-label text-label-sm text-light-on-surface">
                  <input
                    id="observer-all-branches"
                    type="checkbox"
                    className="h-3.5 w-3.5"
                    checked={form.allBranches}
                    onChange={(e) => setForm((f) => ({ ...f, allBranches: e.target.checked }))}
                  />
                  Semua cabang
                </label>
              </div>
              {form.allBranches ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Observer dapat melihat seluruh cabang.
                </p>
              ) : branchOptions.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Belum ada cabang. Isi cabang pada driver dulu.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {groupBranchesByArea(branchOptions).map((group) => (
                    <div key={group.area} className="flex flex-col gap-1">
                      <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                        {group.area}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {group.branches.map((branch) => {
                          const checked = form.branches.includes(branch);
                          return (
                            <label
                              key={branch}
                              className={`flex max-w-full cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-label text-label-sm ${
                                checked
                                  ? 'border-emerald bg-emerald-tint text-on-emerald-tint'
                                  : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface'
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="sr-only"
                                checked={checked}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    branches: e.target.checked
                                      ? [...f.branches, branch]
                                      : f.branches.filter((item) => item !== branch),
                                  }))
                                }
                              />
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                {checked ? 'check_box' : 'check_box_outline_blank'}
                              </span>
                              <span className="truncate">{branch}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="user-branch" className="font-label text-label-md text-light-on-surface">
                  Cabang
                </label>
                <input
                  id="user-branch"
                  type="text"
                  value={form.branch}
                  onChange={setField('branch')}
                  placeholder="PT PULAU BARU JAYA"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="user-area" className="font-label text-label-md text-light-on-surface">
                  Area / Region
                </label>
                <input
                  id="user-area"
                  type="text"
                  value={form.area}
                  onChange={setField('area')}
                  placeholder="KALIMANTAN SELATAN"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          )}
        </form>

        <footer className="shrink-0 flex items-center justify-end gap-gutter-sm px-6 py-4 bg-light-surface-container-low border-t border-light-outline-variant rounded-b-md">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low transition-colors duration-state-change"
          >
            <span className="font-label text-label-lg">Batal</span>
          </button>
          <button
            type="submit"
            form="user-form"
            disabled={submitting}
            className="px-4 py-2 rounded bg-emerald text-on-emerald hover:bg-emerald-container hover:text-on-emerald-container transition-colors duration-state-change disabled:opacity-60 disabled:pointer-events-none"
          >
            <span className="font-label text-label-lg">{submitting ? 'Menyimpan…' : 'Simpan'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
