'use client';

import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactElement,
} from 'react';
import { Store, CreditCard, Mail, Shield, Bell, Megaphone, Palette, Banknote, CheckCircle2, Copy, Image as ImageIcon } from 'lucide-react';

import { cn } from '@/utils/cn';

/** A panel's real save, registered with the page so the header button can
 *  trigger it. */
export type SettingsSaver = () => Promise<void>;

/** Registers a tab's real save with the page and returns its own
 *  un-register function, so several panels can register at once. */
export type RegisterSaver = (fn: SettingsSaver) => () => void;

/** Registers `save` with the header button while keeping the values it reads
 *  fresh — read `ref.current`, not the state, inside `save`. */
export function useSettingsSaver<T>(
  registerSaver: RegisterSaver,
  values: T,
  save: () => Promise<void>,
  /** A panel that cannot read its settings must not offer the header save. */
  enabled = true,
) {
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!enabled) return;
    return registerSaver(() => saveRef.current());
  }, [registerSaver, enabled]);
  return valuesRef;
}

export type SettingsTab =
  | 'announcement'
  | 'banner'
  | 'appearance'
  | 'store'
  | 'vat'
  | 'payment'
  | 'email'
  | 'security'
  | 'notifications';

/**
 * The same nine sections, grouped the way staff work: routine shop settings
 * first, technical and security settings second. Grouping is presentation only —
 * every tab, saver and endpoint is unchanged.
 */
export const TAB_GROUPS: {
  id: 'everyday' | 'advanced';
  label: string;
  hint: string;
  tabs: SettingsTab[];
}[] = [
  {
    id: 'everyday',
    label: 'งานประจำวัน',
    hint: 'ข้อมูลร้าน การขาย และหน้าร้าน',
    tabs: ['store', 'vat', 'payment', 'announcement', 'banner', 'appearance'],
  },
  {
    id: 'advanced',
    label: 'ขั้นสูงและความปลอดภัย',
    hint: 'อีเมล ความปลอดภัย และการแจ้งเตือน',
    tabs: ['email', 'security', 'notifications'],
  },
];

export const TABS: { id: SettingsTab; label: string; icon: typeof Store }[] = [
  { id: 'announcement', label: 'แถบประกาศ', icon: Megaphone },
  { id: 'banner', label: 'แบนเนอร์หน้าแรก', icon: ImageIcon },
  { id: 'appearance', label: 'ธีมและแอนิเมชัน', icon: Palette },
  { id: 'store', label: 'ร้านค้า', icon: Store },
  { id: 'vat', label: 'ภาษีมูลค่าเพิ่ม', icon: Banknote },
  { id: 'payment', label: 'การชำระเงิน', icon: CreditCard },
  { id: 'email', label: 'อีเมล', icon: Mail },
  { id: 'security', label: 'ความปลอดภัย', icon: Shield },
  { id: 'notifications', label: 'การแจ้งเตือน', icon: Bell },
];

// ─── Shared Components ────────────────────────────────────

export function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line-subtle bg-surface p-6">
      <div className="mb-6">
        <h2 className="text-lg font-semibold text-fg">{title}</h2>
        <p className="mt-1 text-sm text-fg-placeholder">{subtitle}</p>
      </div>
      <div className="space-y-5">{children}</div>
    </div>
  );
}

/**
 * One labelled form field, with the label genuinely associated to its control.
 *
 * The previous version rendered a bare `<label>` next to the input: screen
 * readers heard an unlabelled edit box, and a click on "รหัสผ่านปัจจุบัน" did
 * not focus anything. The id, hint and error wiring now live here so every
 * settings panel inherits it, including fields that add their own error after
 * the server answers. `hint`/`error` are announced through `aria-describedby`;
 * an error is also `role="alert"` so it is not silent.
 */
export function Field({
  label,
  hint,
  error,
  required = false,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: React.ReactNode;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = `settings-field-${reactId}`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<HTMLAttributes<HTMLElement>>, {
        id,
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        ...(error ? { 'aria-invalid': true } : {}),
      })
    : children;

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-fg-muted">
        {label}
        {required && (
          <span className="ml-1 text-fg-error" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {control}
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-fg-placeholder">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-fg-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function ToggleSwitch({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!enabled)}
      className={cn(
        'relative h-6 w-11 flex-shrink-0 rounded-full transition-colors',
        enabled ? 'bg-peach-500' : 'bg-clay-300',
      )}
      role="switch"
      aria-checked={enabled}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform',
          enabled ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </button>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      onClick={handleCopy}
      className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-fg-placeholder hover:bg-surface hover:text-fg"
      title="คัดลอก"
    >
      {copied ? <CheckCircle2 size={14} className="text-fg-success" /> : <Copy size={14} />}
    </button>
  );
}
