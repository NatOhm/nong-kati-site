'use client';

import { useId, useState } from 'react';
import { cn } from '@/utils/cn';
import { isValidEmail } from '@/lib/pricing';
import { TaxInvoiceToggle } from './TaxInvoiceToggle';
import { ConsentCheckbox } from './ConsentCheckbox';

export interface ContactFormData {
  email: string;
  phone: string;
  requiresTaxInvoice: boolean;
  taxInvoiceName: string;
  taxInvoiceTaxId: string;
  tosAccepted: boolean;
  marketingOptIn: boolean;
}

export interface ContactFormProps {
  defaultValues?: Partial<ContactFormData>;
  readOnlyEmail?: boolean;
  /** Store-wide switch (SiteSetting 'tax_invoice'); false hides the request UI. */
  taxInvoiceEnabled?: boolean;
  onSubmit: (data: ContactFormData) => void;
  loading?: boolean;
}

/**
 * 05-components.md §5.2 — Contact Form (Checkout Step 1).
 * Email (required), phone (optional), tax invoice toggle, consent checkboxes.
 */
export function ContactForm({
  defaultValues,
  readOnlyEmail = false,
  taxInvoiceEnabled = true,
  onSubmit,
  loading = false,
}: ContactFormProps): React.JSX.Element {
  const [email, setEmail] = useState(defaultValues?.email ?? '');
  const [phone, setPhone] = useState(defaultValues?.phone ?? '');
  const [requiresTaxInvoice, setRequiresTaxInvoice] = useState(
    defaultValues?.requiresTaxInvoice ?? false,
  );
  const [taxInvoiceName, setTaxInvoiceName] = useState(defaultValues?.taxInvoiceName ?? '');
  const [taxInvoiceTaxId, setTaxInvoiceTaxId] = useState(defaultValues?.taxInvoiceTaxId ?? '');
  const [tosAccepted, setTosAccepted] = useState(defaultValues?.tosAccepted ?? false);
  const [marketingOptIn, setMarketingOptIn] = useState(defaultValues?.marketingOptIn ?? false);

  interface FormErrors {
    email?: string;
    tos?: string;
    taxInvoiceName?: string;
    taxInvoiceTaxId?: string;
  }

  const [errors, setErrors] = useState<FormErrors>({});

  /* a11y gate (duplicate-ID): checkout may briefly mount twin forms during
   * soft navigation — ids must be unique per instance (useId). */
  const uid = useId();
  const emailId = `${uid}-email`;
  const emailErrorId = `${uid}-email-error`;
  const phoneId = `${uid}-phone`;
  const tosId = `${uid}-tos`;
  const tosErrorId = `${uid}-tos-error`;
  const marketingId = `${uid}-marketing`;

  const validate = (): boolean => {
    const newErrors: FormErrors = {};

    if (!email || !isValidEmail(email)) {
      newErrors.email = 'กรุณากรอกอีเมลที่ถูกต้อง';
    }

    if (!tosAccepted) {
      newErrors.tos = 'กรุณายอมรับเงื่อนไขการใช้งาน';
    }

    if (taxInvoiceEnabled && requiresTaxInvoice) {
      if (!taxInvoiceName.trim()) {
        newErrors.taxInvoiceName = 'กรุณากรอกชื่อหรือชื่อบริษัท';
      }
      if (!/^\d{13}$/.test(taxInvoiceTaxId)) {
        newErrors.taxInvoiceTaxId = 'เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      onSubmit({
        email,
        phone,
        // When the store cannot issue them, never send a request it must drop.
        requiresTaxInvoice: taxInvoiceEnabled && requiresTaxInvoice,
        taxInvoiceName: taxInvoiceEnabled ? taxInvoiceName : '',
        taxInvoiceTaxId: taxInvoiceEnabled ? taxInvoiceTaxId : '',
        tosAccepted,
        marketingOptIn,
      });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Email */}
      <div>
        <label htmlFor={emailId} className="mb-1 block text-sm font-medium text-fg-secondary">
          อีเมล *
        </label>
        <input
          id={emailId}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={readOnlyEmail}
          autoComplete="email"
          required
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? emailErrorId : undefined}
          placeholder="kaem@example.com"
          className={cn(
            'w-full rounded-md border bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500',
            errors.email ? 'border-crimson-500' : 'border-line',
            readOnlyEmail && 'cursor-not-allowed opacity-70',
          )}
        />
        {errors.email && (
          <p id={emailErrorId} role="alert" className="mt-1 text-xs text-fg-error">
            {errors.email}
          </p>
        )}
      </div>

      {/* Phone */}
      <div>
        <label htmlFor={phoneId} className="mb-1 block text-sm font-medium text-fg-secondary">
          เบอร์โทรศัพท์ (LINE)
          <span className="ml-1 text-fg-placeholder">(ไม่บังคับ)</span>
        </label>
        <input
          id={phoneId}
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="tel"
          placeholder="0812345678"
          className="w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-fg placeholder:text-fg-placeholder focus:ring-2 focus:ring-peach-500"
        />
      </div>

      {/* Tax Invoice Toggle — hidden entirely while the store has it switched off */}
      {taxInvoiceEnabled && (
        <TaxInvoiceToggle
          enabled={requiresTaxInvoice}
          onToggle={setRequiresTaxInvoice}
          value={{
            name: taxInvoiceName,
            taxId: taxInvoiceTaxId,
          }}
          onChange={(val) => {
            setTaxInvoiceName(val.name);
            setTaxInvoiceTaxId(val.taxId);
          }}
          errors={{
            name: errors.taxInvoiceName,
            taxId: errors.taxInvoiceTaxId,
          }}
        />
      )}

      {/* Consent Checkboxes */}
      <div className="space-y-3">
        <ConsentCheckbox
          id={tosId}
          label={
            <>
              ยอมรับ {/* /legal/… — the old /terms and /privacy paths 404ed (audit #1). */}
              <a
                href="/legal/terms-of-service"
                className="text-fg-brand underline hover:no-underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                เงื่อนไขการใช้งาน
              </a>{' '}
              และ{' '}
              <a
                href="/legal/privacy-policy"
                className="text-fg-brand underline hover:no-underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                นโยบายความเป็นส่วนตัว
              </a>{' '}
              *
            </>
          }
          checked={tosAccepted}
          onChange={setTosAccepted}
          required
          invalid={Boolean(errors.tos)}
          describedBy={errors.tos ? tosErrorId : undefined}
        />
        {errors.tos && (
          <p id={tosErrorId} role="alert" className="text-xs text-fg-error">
            {errors.tos}
          </p>
        )}

        <ConsentCheckbox
          id={marketingId}
          label="รับข่าวสารและโปรโมชัน"
          checked={marketingOptIn}
          onChange={setMarketingOptIn}
        />
      </div>

      {/* Submit */}
      <button
        type="submit"
        disabled={loading}
        className={cn(
          'w-full rounded-md px-5 py-3 text-base font-semibold transition-colors',
          loading
            ? 'cursor-wait bg-clay-300 text-fg-placeholder'
            : 'bg-peach-500 text-white shadow-clay-sm hover:bg-peach-400',
        )}
      >
        {/* Package C: "ดำเนินการต่อ" did not say continue to WHAT. The order is
            created by this press and the payment question follows, so the
            button names the next step. Behaviour is unchanged — same submit,
            same order creation. */}
        {loading ? 'กำลังดำเนินการ...' : 'ดำเนินการต่อ — ไปชำระเงิน'}
      </button>
    </form>
  );
}
