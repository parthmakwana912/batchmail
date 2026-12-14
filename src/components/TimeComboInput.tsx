import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { formatTimeValueLabel, getTimeDropdownOptions, pad2 } from '../lib/schedule';

interface TimeComboInputProps {
  value: string; // canonical "HH:mm" (24-hour)
  onChange: (nextTime: string) => void;
  ariaLabel?: string;
  size?: 'md' | 'sm';
}

/**
 * Parses flexible user-typed times into canonical 24-hour "HH:mm".
 * Accepts: "6:47 PM", "6:47pm", "06:47 am", "18:47", "7pm", "9:05", "0905", etc.
 */
function parseFlexibleTimeInput(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  // Match "h:mm am/pm" or "h am/pm" or "hh:mm"
  const match = cleaned.match(/^(\d{1,2})(?::(\d{1,2}))?\s*(a|am|p|pm)?$/);
  if (match) {
    let hours = Number(match[1]);
    const minutes = match[2] !== undefined ? Number(match[2]) : 0;
    const meridiem = match[3];

    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
      return null;
    }

    if (meridiem) {
      if (hours < 1 || hours > 12) return null;
      const isPm = meridiem.startsWith('p');
      if (isPm && hours !== 12) hours += 12;
      if (!isPm && hours === 12) hours = 0;
    } else {
      if (hours < 0 || hours > 23) return null;
    }

    return `${pad2(hours)}:${pad2(minutes)}`;
  }

  // Match 4-digit military time like "1845" or "0915"
  const compact = cleaned.match(/^(\d{2})(\d{2})$/);
  if (compact) {
    const hours = Number(compact[1]);
    const minutes = Number(compact[2]);
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return `${pad2(hours)}:${pad2(minutes)}`;
    }
  }

  return null;
}

export function TimeComboInput({
  value,
  onChange,
  ariaLabel = 'Schedule time',
  size = 'md',
}: TimeComboInputProps) {
  const [open, setOpen] = useState(false);
  const [textValue, setTextValue] = useState(() => formatTimeValueLabel(value));
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTextValue(formatTimeValueLabel(value));
  }, [value]);

  const options = useMemo(() => getTimeDropdownOptions(value), [value]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  // Scroll active time slot into view when dropdown opens
  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeBtn = listRef.current.querySelector<HTMLButtonElement>('[data-active="true"]');
    if (activeBtn) {
      activeBtn.scrollIntoView({ block: 'center' });
    }
  }, [open]);

  const commitText = () => {
    const parsed = parseFlexibleTimeInput(textValue);
    if (parsed) {
      onChange(parsed);
      setTextValue(formatTimeValueLabel(parsed));
    } else {
      setTextValue(formatTimeValueLabel(value));
    }
  };

  const heightClass = size === 'sm' ? 'h-8' : 'h-9';

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`fg-input flex ${heightClass} w-full items-center overflow-hidden rounded-lg focus-within:shadow-[3px_3px_0_var(--green)]`}
      >
        <input
          type="text"
          aria-label={ariaLabel}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          value={textValue}
          placeholder="9:00 AM"
          onChange={(e) => setTextValue(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitText();
              setOpen(false);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 font-mono text-xs font-semibold text-[var(--ink)] outline-none placeholder:text-[var(--mute)]"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle time dropdown"
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((prev) => !prev);
          }}
          className="flex h-full w-7 shrink-0 items-center justify-center border-l border-[var(--line-strong)] text-[var(--mute)] transition-colors hover:bg-[var(--row-hover)] hover:text-[var(--ink)]"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label="Time options"
          className="absolute right-0 z-40 mt-1.5 max-h-56 w-full min-w-[138px] overflow-y-auto rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--card)] py-1 shadow-[4px_4px_0_var(--ink)]"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-active={isSelected ? 'true' : undefined}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setTextValue(opt.label);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left font-mono text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'bg-[var(--indigo-soft)] text-[var(--indigo-ink)]'
                    : 'text-[var(--ink)] hover:bg-[var(--row-hover)]'
                }`}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
