// Combobox dengan pencarian: input teks + daftar opsi yang difilter.
// Dipakai filter Kendaraan/Driver di halaman riwayat BBM.
import { useState } from 'react';

export type SearchableOption = { value: string; label: string };

export default function SearchableSelect({
  id,
  value,
  options,
  onChange,
  placeholder,
  inputClassName,
}: {
  id: string;
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  placeholder: string;
  inputClassName: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((option) => option.value === value);
  const term = query.trim().toLowerCase();
  const filtered = term
    ? options.filter((option) => option.label.toLowerCase().includes(term))
    : options;

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="relative">
      <div className="relative z-20">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          autoComplete="off"
          value={open ? query : (selected?.label ?? '')}
          placeholder={open && selected ? selected.label : placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              setQuery('');
            }
          }}
          className={`${inputClassName} pr-9`}
        />
        <span
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-light-on-surface-variant"
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-body-lg">
            {open ? 'search' : 'arrow_drop_down'}
          </span>
        </span>
      </div>

      {open ? (
        <>
          {/* Klik di luar menutup daftar tanpa memilih. */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden="true" />
          <ul
            id={`${id}-listbox`}
            role="listbox"
            className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded border border-light-outline-variant bg-light-surface-container-lowest py-1 shadow-lg"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                Tidak ada kendaraan/driver yang cocok.
              </li>
            ) : (
              filtered.map((option) => (
                <li key={option.value || 'all'} role="option" aria-selected={option.value === value}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(option.value);
                    }}
                    className={`w-full px-3 py-2 text-left font-body text-body-sm hover:bg-light-surface-container-low ${
                      option.value === value
                        ? 'bg-light-surface-container-low font-semibold text-light-on-surface'
                        : 'text-light-on-surface'
                    }`}
                  >
                    {option.label}
                  </button>
                </li>
              ))
            )}
          </ul>
        </>
      ) : null}
    </div>
  );
}
