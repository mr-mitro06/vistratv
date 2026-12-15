import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export interface DropdownOption {
  id: string;
  label: string;
  meta?: string;
  icon?: React.ReactNode;
  active?: boolean;
  onSelect: () => void;
}

interface GlassDropdownProps {
  label: string;
  icon?: React.ReactNode;
  options: DropdownOption[];
  align?: 'left' | 'right';
  variant?: 'capsule' | 'standalone';
  buttonClassName?: string;
  menuWidthClass?: string;
  active?: boolean;
}

export function GlassDropdown({
  label,
  icon,
  options,
  align = 'left',
  variant = 'capsule',
  buttonClassName = '',
  menuWidthClass = 'w-56',
  active = false
}: GlassDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-tv-focusable="true"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 active:scale-95 cursor-pointer ${
          active || open
            ? 'glass-pill-active'
            : variant === 'standalone'
              ? 'glass-pill-idle'
              : 'text-white/75 hover:text-white hover:bg-white/[0.08] border border-transparent'
        } ${buttonClassName}`}
      >
        {icon}
        <span className="truncate">{label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute top-[calc(100%+8px)] z-50 ${
              align === 'right' ? 'right-0' : 'left-0'
            } ${menuWidthClass} max-h-80 overflow-y-auto no-scrollbar rounded-2xl liquid-glass-elevated p-1.5 flex flex-col gap-0.5`}
          >
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  opt.onSelect();
                }}
                className={`w-full px-3 py-2 rounded-xl text-left text-[13px] font-medium flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                  opt.active
                    ? 'glass-pill-active border-transparent'
                    : 'text-white/80 hover:text-white hover:bg-white/[0.1]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {opt.icon}
                  <span className="truncate">{opt.label}</span>
                </span>
                {opt.meta && (
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      opt.active ? 'opacity-70' : 'text-white/55'
                    }`}
                  >
                    {opt.meta}
                  </span>
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
