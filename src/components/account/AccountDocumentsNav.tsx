import Link from 'next/link';
import { cn } from '@/utils/cn';

const DOCUMENTS = [
  { id: 'receipt', href: '/account/downloads', label: 'ใบเสร็จรับเงิน' },
  { id: 'invoice', href: '/account/invoices', label: 'ใบกำกับภาษี' },
] as const;

export function AccountDocumentsNav({
  active,
}: {
  active: (typeof DOCUMENTS)[number]['id'];
}): React.JSX.Element {
  return (
    <nav aria-label="เอกสารการซื้อ" className="flex flex-wrap gap-2">
      {DOCUMENTS.map((document) => (
        <Link
          key={document.id}
          href={document.href}
          aria-current={active === document.id ? 'page' : undefined}
          className={cn(
            'rounded-lg border px-3 py-2 text-sm font-medium hover:border-line-brand hover:text-fg-brand',
            active === document.id
              ? 'border-line-brand bg-peach-100 text-peach-800'
              : 'border-line-subtle bg-surface text-fg-secondary',
          )}
        >
          {document.label}
        </Link>
      ))}
    </nav>
  );
}
