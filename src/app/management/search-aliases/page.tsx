'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, Loader2, Plus, Search, Trash2, X } from 'lucide-react';

import { AdminShell } from '@/components/layout/AdminShell';
import { CardState } from '@/components/admin/DataTable';
import { useAdminIdentity } from '@/components/layout/useAdminIdentity';
import { adminFetch } from '@/lib/adminSession';
import { safeJson } from '@/lib/json';
import { ROLE_PERMISSIONS } from '@/types/auth';

interface AliasRow {
  id: string;
  alias: string;
  createdAt: string;
}

interface AliasProduct {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  categoryName: string;
  aliases: AliasRow[];
}

const ERROR_TH: Record<string, string> = {
  ALIAS_REQUIRED: 'กรุณากรอกคำค้นหาเพิ่มเติม',
  ALIAS_TOO_LONG: 'คำค้นหายาวเกินไป (ไม่เกิน 191 ตัวอักษร)',
  INVALID_ALIAS: 'ใช้ได้เฉพาะตัวอักษร ตัวเลข ช่องว่าง และ + . _ & \' -',
  ALIAS_TAKEN: 'สินค้านี้มีคำค้นหานี้อยู่แล้ว',
  PRODUCT_NOT_FOUND: 'ไม่พบสินค้า — รีเฟรชหน้าแล้วลองใหม่',
  NOT_FOUND: 'ไม่พบคำค้นหานี้ — อาจถูกลบไปแล้ว',
};

/**
 * คำค้นหาเพิ่มเติม — staff-maintained search aliases (ProductAlias).
 * These rows feed the same catalogue reader as full search and suggestions.
 * Tags are intentionally not converted into aliases automatically.
 */
export default function SearchAliasesPage(): React.JSX.Element {
  const [products, setProducts] = useState<AliasProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [busyAlias, setBusyAlias] = useState<string | null>(null);

  const { identity } = useAdminIdentity();
  const perms = identity ? (ROLE_PERMISSIONS[identity.role] ?? []) : null;
  const canWrite = perms ? perms.includes('products:write') : true;

  const load = useCallback(async () => {
    try {
      const res = await adminFetch('/api/v1/admin/search-aliases', { cache: 'no-store' });
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { products: AliasProduct[] };
      setProducts(data.products);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'โหลดรายการสินค้าไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('th');
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLocaleLowerCase('th').includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.categoryName.toLocaleLowerCase('th').includes(q) ||
        p.aliases.some((a) => a.alias.toLocaleLowerCase('th').includes(q)),
    );
  }, [products, query]);

  async function addAlias(productId: string): Promise<void> {
    const alias = (drafts[productId] ?? '').trim();
    if (alias === '') return;
    setBusyProduct(productId);
    setError(null);
    try {
      const res = await adminFetch('/api/v1/admin/search-aliases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, alias }),
      });
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(ERROR_TH[data.error ?? ''] ?? data.error ?? `HTTP ${res.status}`);
      }
      setDrafts((d) => ({ ...d, [productId]: '' }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เพิ่มคำค้นหาไม่สำเร็จ');
    } finally {
      setBusyProduct(null);
    }
  }

  async function removeAlias(alias: AliasRow, productName: string): Promise<void> {
    if (!window.confirm(`ลบคำค้นหา “${alias.alias}” ของ “${productName}” ?`)) return;
    setBusyAlias(alias.id);
    setError(null);
    try {
      const res = await adminFetch(`/api/v1/admin/search-aliases/${alias.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await safeJson<{ error?: string }>(res);
        throw new Error(ERROR_TH[data.error ?? ''] ?? data.error ?? `HTTP ${res.status}`);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ลบคำค้นหาไม่สำเร็จ');
    } finally {
      setBusyAlias(null);
    }
  }

  return (
    <AdminShell
      staffRole="super_admin"
      breadcrumbs={[
        { label: 'แดชบอร์ด', href: '/management/dashboard' },
        { label: 'สินค้า', href: '/management/products' },
        { label: 'คำค้นหาเพิ่มเติม' },
      ]}
    >
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-bold text-fg">คำค้นหาเพิ่มเติม</h1>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          คำค้นหาเพิ่มเติมช่วยให้ลูกค้าค้นเจอสินค้าเมื่อพิมพ์ชื่ออื่น คำทับศัพท์ หรือคำสะกดผิด
          — ใช้กับทั้งผลการค้นหาและคำแนะนำการค้นหา ระบบไม่ได้นำแท็กสินค้ามาใช้เป็นคำค้นหาโดยอัตโนมัติ
        </p>

        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-placeholder"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อสินค้า หมวดหมู่ หรือคำค้นหา…"
              aria-label="ค้นหาสินค้าเพื่อจัดการคำค้นหาเพิ่มเติม"
              className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-9 text-sm text-fg placeholder:text-fg-placeholder focus:border-peach-500"
            />
            {query !== '' && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="ล้างการค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-placeholder hover:text-fg"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <span className="shrink-0 text-xs text-fg-placeholder">
            {filtered.length} / {products.length} สินค้า
          </span>
        </div>

        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-error bg-error px-4 py-3 text-sm text-fg-error"
          >
            {error}
          </p>
        )}

        {loading ? (
          <CardState kind="loading" title="กำลังโหลดรายการสินค้า…" />
        ) : loadError && products.length === 0 ? (
          <CardState
            kind="error"
            title={loadError}
            onRetry={() => {
              setLoadError(null);
              setLoading(true);
              void load();
            }}
          />
        ) : filtered.length === 0 ? (
          <CardState
            kind="empty"
            title={products.length === 0 ? 'ยังไม่มีสินค้า' : 'ไม่พบสินค้าที่ค้นหา'}
            detail={products.length === 0 ? 'เพิ่มสินค้าก่อน แล้วจึงเพิ่มคำค้นหาเพิ่มเติม' : 'ลองใช้คำที่สั้นลงหรือล้างการค้นหา'}
          />
        ) : (
          <ul className="space-y-3">
            {filtered.map((product) => {
              const busy = busyProduct === product.id;
              const draft = drafts[product.id] ?? '';
              return (
                <li key={product.id} className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-fg">{product.name}</p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-fg-placeholder">
                        {product.slug} · {product.categoryName}
                      </p>
                    </div>
                    <span
                      className={
                        product.isActive
                          ? 'rounded-full bg-peach-100 px-2.5 py-0.5 text-[11px] font-semibold text-peach-800'
                          : 'rounded-full bg-surface-sunken px-2.5 py-0.5 text-[11px] font-semibold text-fg-placeholder'
                      }
                    >
                      {product.isActive ? 'เผยแพร่' : 'ซ่อนอยู่'}
                    </span>
                  </div>

                  {product.aliases.length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`คำค้นหาเพิ่มเติมของ ${product.name}`}>
                      {product.aliases.map((alias) => (
                        <li
                          key={alias.id}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-sunken py-1 pl-3 pr-1.5 text-xs text-fg-secondary"
                        >
                          <Bookmark size={11} className="text-fg-brand" aria-hidden="true" />
                          <span className="break-all">{alias.alias}</span>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void removeAlias(alias, product.name)}
                              disabled={busyAlias === alias.id}
                              aria-label={`ลบคำค้นหา ${alias.alias} ของ ${product.name}`}
                              className="rounded-full p-1 text-fg-placeholder transition-colors hover:text-fg-error disabled:opacity-50"
                            >
                              {busyAlias === alias.id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <X size={12} />
                              )}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-fg-placeholder">ยังไม่มีคำค้นหาเพิ่มเติม</p>
                  )}

                  {canWrite && (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        value={draft}
                        onChange={(e) =>
                          setDrafts((d) => ({ ...d, [product.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void addAlias(product.id);
                          }
                        }}
                        maxLength={191}
                        placeholder="เพิ่มคำค้นหา เช่น ชื่อเล่น คำทับศัพท์ หรือคำสะกดผิด"
                        aria-label={`เพิ่มคำค้นหาเพิ่มเติมสำหรับ ${product.name}`}
                        className="h-10 w-full flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-placeholder focus:border-peach-500"
                      />
                      <button
                        type="button"
                        onClick={() => void addAlias(product.id)}
                        disabled={busy || draft.trim() === ''}
                        className="clay-btn transition-smart inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-surface-brand px-4 text-sm font-semibold text-fg-inverse shadow-clay-brand duration-interactive ease-ease-out hover:scale-[1.02] active:scale-[0.96] disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Plus size={14} />
                        )}
                        เพิ่มคำค้นหา
                      </button>
                    </div>
                  )}

                  {!canWrite && (
                    <p className="mt-2 flex items-center gap-1 text-xs text-fg-placeholder">
                      <Trash2 size={12} aria-hidden="true" />
                      บัญชีนี้ดูได้อย่างเดียว — ต้องมีสิทธิ์แก้ไขสินค้า (products:write) เพื่อเพิ่มหรือลบ
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AdminShell>
  );
}
