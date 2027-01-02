// Combobox dengan pencarian: input teks + daftar opsi yang difilter.
// Dipakai filter Kendaraan/Driver di halaman riwayat BBM.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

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
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Panel diposisikan fixed via portal ke <body>: panel absolut di dalam
  // grid/section mana pun akan selalu kalah lukisan dari baris berikutnya
  // dalam section yang sama, seberapa pun z-index ancestor dinaikkan.
  const [panelStyle, setPanelStyle] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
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

  // Hanya satu dropdown terbuka dalam satu waktu: membuka yang ini
  // menutup semua SearchableSelect lain (termasuk via Tab/fokus keyboard).
  const openList = () => {
    window.dispatchEvent(new CustomEvent<string>('catatbbm-searchable-open', { detail: id }));
    setOpen(true);
  };

  const placePanel = () => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPanelStyle({ top: r.bottom + 4, left: r.left, width: r.width });
  };

  // Panel fixed (portal) harus mengikuti input saat halaman di-scroll/di-resize.
  useLayoutEffect(() => {
    if (!open) return;
    placePanel();
    const onMove = () => placePanel();
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  useEffect(() => {
    const onOtherOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) setOpen(false);
    };
    window.addEventListener('catatbbm-searchable-open', onOtherOpen);
    return () => window.removeEventListener('catatbbm-searchable-open', onOtherOpen);
  }, [id]);

  // Klik/fokus di luar komponen ini menutupnya (pengganti overlay layar penuh
  // lama, yang membuat dua dropdown bisa terbuka bersamaan dan butuh dua klik).
  // focusin ikut menangani Tab keluar: Tab tetap jalan normal, daftarnya tutup.
  useEffect(() => {
    if (!open) return;
    const onOutside = (e: Event) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={open ? 'relative z-30' : 'relative'}>
      <div className="relative">
        <input
          ref={inputRef}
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
            openList();
          }}
          onFocus={() => {
            openList();
            setQuery('');
          }}
          onKeyDown={(e) => {
            // Escape menutup dan mengembalikan teks ke label terpilih; Tab
            // menutup lalu membiarkan navigasi keyboard jalan normal.
            if (e.key === 'Escape' || e.key === 'Tab') {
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

      {open && panelStyle
        ? createPortal(
            <ul
              id={`${id}-listbox`}
              role="listbox"
              style={{ top: panelStyle.top, left: panelStyle.left, width: panelStyle.width }}
              className="fixed z-50 max-h-60 overflow-y-auto rounded border border-light-outline-variant bg-light-surface-container-lowest py-1 shadow-lg"
            >
            {filtered.length === 0 ? (
              <li className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                Tidak ada opsi yang cocok.
              </li>
            ) : (
              filtered.map((option) => (
                <li key={option.value || 'all'} role="option" aria-selected={option.value === value}>
                  <button
                    type="button"
                    tabIndex={-1}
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
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}
