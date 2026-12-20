import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
];

const WEEKDAY_SHORT_SAT_FIRST = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
const WEEKDAY_FULL = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت'
];

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const formatIsoDate = (year: number, monthZeroBased: number, day: number): string =>
  `${year}-${pad2(monthZeroBased + 1)}-${pad2(day)}`;

export const parseIsoDate = (iso: string): { year: number; month: number; day: number } | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
};

const formatArabicButtonLabel = (iso: string): string => {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso || 'اختر التاريخ';
  const dateObj = new Date(parsed.year, parsed.month, parsed.day);
  if (Number.isNaN(dateObj.getTime())) return iso;
  const dayName = WEEKDAY_FULL[dateObj.getDay()];
  return `${dayName}، ${parsed.day} ${ARABIC_MONTHS[parsed.month]} ${parsed.year}`;
};

export interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

export const buildMonthGridSatFirst = (year: number, monthZeroBased: number): CalendarCell[] => {
  const firstOfMonth = new Date(year, monthZeroBased, 1);
  // JS getDay(): 0=Sun..6=Sat -> map Sat(6)=>0, Sun(0)=>1, ..., Fri(5)=>6
  const startOffset = (firstOfMonth.getDay() + 1) % 7;
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();
  const prevMonthDate = new Date(year, monthZeroBased, 0);
  const daysInPrevMonth = prevMonthDate.getDate();
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();

  const nextMonthDate = new Date(year, monthZeroBased + 1, 1);
  const nextYear = nextMonthDate.getFullYear();
  const nextMonth = nextMonthDate.getMonth();

  const cells: CalendarCell[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    cells.push({
      iso: formatIsoDate(prevYear, prevMonth, d),
      day: d,
      inCurrentMonth: false
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: formatIsoDate(year, monthZeroBased, d),
      day: d,
      inCurrentMonth: true
    });
  }

  const remaining = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
  for (let d = 1; d <= remaining; d++) {
    cells.push({
      iso: formatIsoDate(nextYear, nextMonth, d),
      day: d,
      inCurrentMonth: false
    });
  }

  return cells;
};

export interface ArabicDatePickerProps {
  value: string;
  onChange: (nextDate: string) => void;
  activeDates?: string[];
  todayDate?: string;
  variant?: 'dark' | 'light';
  ariaLabel?: string;
}

export const ArabicDatePicker: React.FC<ArabicDatePickerProps> = ({
  value,
  onChange,
  activeDates = [],
  todayDate,
  variant = 'dark',
  ariaLabel = 'اختيار التاريخ'
}) => {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null);

  const initialParsed = parseIsoDate(value) ||
    (todayDate ? parseIsoDate(todayDate) : null) || {
      year: new Date().getFullYear(),
      month: new Date().getMonth(),
      day: new Date().getDate()
    };

  const [viewYear, setViewYear] = useState(initialParsed.year);
  const [viewMonth, setViewMonth] = useState(initialParsed.month);

  useEffect(() => {
    if (!open) return;
    const p = parseIsoDate(value);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [open, value]);

  const activeDateSet = useMemo(() => new Set(activeDates), [activeDates]);
  const latestActiveDate = useMemo(() => {
    if (!activeDates.length) return null;
    const sorted = [...activeDates].sort((a, b) => b.localeCompare(a));
    return sorted[0] || null;
  }, [activeDates]);

  const cells = useMemo(
    () => buildMonthGridSatFirst(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const yearOptions = useMemo(() => {
    const years = new Set<number>([viewYear, initialParsed.year - 1, initialParsed.year, initialParsed.year + 1, initialParsed.year + 2]);
    for (const d of activeDates) {
      const p = parseIsoDate(d);
      if (p) years.add(p.year);
    }
    return Array.from(years).sort((a, b) => a - b);
  }, [activeDates, initialParsed.year, viewYear]);

  const updatePopoverPosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popoverWidth = 296;
    const popoverHeight = 360;
    const margin = 8;

    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popoverWidth - margin);
    }
    if (left < margin) left = margin;

    let top = rect.bottom + 8;
    if (top + popoverHeight > window.innerHeight - margin && rect.top > popoverHeight + margin) {
      top = rect.top - popoverHeight - 8;
    }

    setPopoverCoords({ top, left });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleScrollOrResize = () => updatePopoverPosition();

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(y => y - 1);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(y => y + 1);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const selectDate = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const buttonClasses =
    variant === 'dark'
      ? 'inline-flex items-center justify-between gap-2.5 bg-white/10 hover:bg-white/20 border border-white/25 rounded-xl px-3.5 py-2 text-xs font-bold text-white transition-colors cursor-pointer min-w-[205px]'
      : 'inline-flex items-center justify-between gap-2.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 transition-colors cursor-pointer min-w-[205px] shadow-2xs';

  return (
    <div className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(prev => !prev)}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={buttonClasses}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <Calendar className={`w-4 h-4 shrink-0 ${variant === 'dark' ? 'text-indigo-200' : 'text-indigo-600'}`} />
          <span className="truncate">{formatArabicButtonLabel(value)}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''} ${
            variant === 'dark' ? 'text-indigo-200' : 'text-slate-400'
          }`}
        />
      </button>

      {open &&
        popoverCoords &&
        createPortal(
          <div
            ref={popoverRef}
            dir="rtl"
            role="dialog"
            aria-label="تقويم اختيار التاريخ"
            style={{ top: popoverCoords.top, left: popoverCoords.left }}
            className="fixed z-[1000] w-[296px] rounded-2xl bg-white border border-slate-200 shadow-2xl p-3.5 text-slate-800 select-none"
          >
            <div className="flex items-center justify-between gap-1.5 mb-3">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="الشهر السابق"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5 flex-1 justify-center">
                <select
                  aria-label="اختيار الشهر"
                  value={viewMonth}
                  onChange={e => setViewMonth(Number(e.target.value))}
                  className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {ARABIC_MONTHS.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="اختيار السنة"
                  value={viewYear}
                  onChange={e => setViewYear(Number(e.target.value))}
                  className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                >
                  {yearOptions.map(y => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={goNextMonth}
                aria-label="الشهر التالي"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1.5">
              {WEEKDAY_SHORT_SAT_FIRST.map(dayLabel => (
                <div
                  key={dayLabel}
                  className="h-7 flex items-center justify-center text-[11px] font-bold text-slate-400"
                >
                  {dayLabel}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {cells.map(cell => {
                const isSelected = cell.iso === value;
                const isToday = Boolean(todayDate && cell.iso === todayDate);
                const hasActivity = activeDateSet.has(cell.iso);

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => selectDate(cell.iso)}
                    title={hasActivity ? `${cell.iso} (به شغل مسجل)` : cell.iso}
                    className={`relative h-9 rounded-xl flex flex-col items-center justify-center text-xs font-mono transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white font-black shadow-sm'
                        : isToday
                        ? 'ring-1.5 ring-indigo-500 text-indigo-700 bg-indigo-50/70 font-bold hover:bg-indigo-100'
                        : cell.inCurrentMonth
                        ? 'text-slate-800 hover:bg-slate-100 font-semibold'
                        : 'text-slate-300 hover:bg-slate-50 font-normal'
                    }`}
                  >
                    <span className="leading-none">{cell.day}</span>
                    {hasActivity && (
                      <span
                        aria-hidden="true"
                        className={`w-1 h-1 rounded-full mt-0.5 ${
                          isSelected ? 'bg-white' : cell.inCurrentMonth ? 'bg-emerald-500' : 'bg-emerald-300'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                {todayDate && (
                  <button
                    type="button"
                    onClick={() => selectDate(todayDate)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold transition-colors cursor-pointer"
                  >
                    اليوم
                  </button>
                )}
                {latestActiveDate && latestActiveDate !== todayDate && (
                  <button
                    type="button"
                    onClick={() => selectDate(latestActiveDate)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold transition-colors cursor-pointer"
                  >
                    آخر يوم نشط
                  </button>
                )}
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                به شغل
              </span>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
