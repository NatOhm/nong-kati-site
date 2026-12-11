'use client';

/**
 * Menu search — find an admin destination by Thai or English name.
 *
 * It searches the SAME model the sidebar renders, pruned to the signed-in
 * role, so a search result can never be a page the server will refuse.
 * Keyboard: Down/Up move, Enter opens, Escape closes. The listbox carries
 * `aria-activedescendant` so focus stays in the input while the active option
 * is announced.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

import { cn } from '@/utils/cn';
import { type AdminRole } from '@/types/auth';
import { searchAdmin3 } from '@/lib/adminWorkspaces';

export interface NavSearchProps {
  role: AdminRole;
  className?: string;
}

export function NavSearch({ role, className }: NavSearchProps): React.JSX.Element {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = (index: number): string => `${listId}-option-${index}`;

  const hits = useMemo(() => searchAdmin3(role, query), [role, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const choose = (index: number): void => {
    const hit = hits[index];
    if (!hit) return;
    setOpen(false);
    setQuery('');
    router.push(hit.destination.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((prev) => (hits.length === 0 ? 0 : (prev + 1) % hits.length));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((prev) => (hits.length === 0 ? 0 : (prev - 1 + hits.length) % hits.length));
      return;
    }
    if (event.key === 'Enter' && open && hits.length > 0) {
      event.preventDefault();
      choose(activeIndex);
    }
  };

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <label htmlFor={`${listId}-input`} className="sr-only">
        ค้นหาเมนู
      </label>
      <div className="relative">
        <Search
          size={15}
          strokeWidth={1.5}
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-placeholder"
        />
        <input
          id={`${listId}-input`}
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && hits[activeIndex] ? optionId(activeIndex) : undefined}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(query.trim().length > 0)}
          onKeyDown={onKeyDown}
          placeholder="ค้นหาเมนู…"
          className="h-[35px] w-full rounded-[8px] border border-line-subtle bg-surface pl-8 pr-3 text-sm text-fg placeholder:text-fg-placeholder focus:border-line-brand focus:outline-none md:w-[170px] lg:w-[215px]"
        />
      </div>

      {open && query.trim().length > 0 && (
        <div className="absolute right-0 top-11 z-30 w-80 overflow-hidden rounded-[12px] border border-line-subtle bg-surface-elevated shadow-clay-lg">
          {hits.length === 0 ? (
            <p className="px-3 py-3 text-sm text-fg-muted" role="status">
              ไม่พบเมนูที่ตรงกับ “{query}”
            </p>
          ) : (
            <ul id={listId} role="listbox" aria-label="ผลการค้นหาเมนู" className="max-h-80 overflow-y-auto py-1">
              {hits.map((hit, index) => (
                <li
                  key={hit.destination.href}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(index);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    'cursor-pointer px-3 py-2 text-sm',
                    index === activeIndex ? 'bg-surface-brand-subtle text-fg-brand' : 'text-fg',
                  )}
                >
                  <span className="block truncate font-medium">{hit.destination.label}</span>
                  <span className="block truncate text-xs text-fg-muted">
                    {hit.workspaceLabel} · {hit.destination.href}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
