// @vitest-environment jsdom
/**
 * T02 list-surface gate (Batch 2, 2026-11-27).
 *
 * The shared table primitives own six decisions that used to be copied per
 * page: column widths and alignment, the contained horizontal scroll, the four
 * distinct states (loading / empty / not-loaded / error), the retry affordance,
 * and row density. The gate pins the behaviours the pages rely on, so a later
 * "simplification" cannot silently collapse "the read failed" back into "no
 * results" — the exact defect this batch exists to remove.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CardState,
  DataTable,
  RowDensityToggle,
  TableRowState,
  useTableDensity,
} from '@/components/admin/DataTable';
import { ListToolbar, ListToolbarGroup, ListHeader } from '@/components/admin/ListToolbar';

function SampleTable({ children }: { children: React.ReactNode }) {
  return (
    <DataTable
      label="รายการทดสอบ"
      minWidth={900}
      columns={[
        { key: 'name', label: 'ชื่อ', width: 220 },
        { key: 'total', label: 'ยอดรวม', align: 'right', width: '140px' },
      ]}
    >
      <tbody>{children}</tbody>
    </DataTable>
  );
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('DataTable', () => {
  it('declares an accessible name, a scroll container and intentional column widths', () => {
    const { container } = render(
      <SampleTable>
        <tr>
          <td>A</td>
          <td>1</td>
        </tr>
      </SampleTable>,
    );
    const table = screen.getByRole('table', { name: 'รายการทดสอบ' });
    expect(table.style.minWidth).toBe('900px');
    // The wrapper, not the page, owns the horizontal scroll.
    expect(table.parentElement?.className).toContain('overflow-x-auto');

    const cols = [...container.querySelectorAll('col')];
    expect(cols).toHaveLength(2);
    expect(cols[0]?.style.width).toBe('220px');
    expect(cols[1]?.style.width).toBe('140px');

    expect(screen.getByRole('columnheader', { name: 'ยอดรวม' }).className).toContain('text-right');
  });

  it('carries the row density as data, so one CSS rule owns compact padding', () => {
    const { container } = render(
      <DataTable label="ตาราง" density="compact" columns={[{ key: 'a', label: 'A' }]}>
        <tbody />
      </DataTable>,
    );
    expect(container.querySelector('[data-table-density="compact"]')).not.toBeNull();
  });
});

describe('TableRowState', () => {
  it('never renders loading, empty and error as the same sentence', () => {
    const { unmount } = render(
      <SampleTable>
        <TableRowState colSpan={2} kind="loading" />
      </SampleTable>,
    );
    expect(screen.getByText('กำลังโหลด…')).toBeTruthy();
    unmount();

    const empty = render(
      <SampleTable>
        <TableRowState colSpan={2} kind="empty" />
      </SampleTable>,
    );
    expect(screen.getByText('ไม่พบข้อมูล')).toBeTruthy();
    expect(screen.queryByText('กำลังโหลด…')).toBeNull();
    empty.unmount();

    render(
      <SampleTable>
        <TableRowState colSpan={2} kind="error" title="โหลดไม่สำเร็จ" onRetry={() => {}} />
      </SampleTable>,
    );
    expect(screen.getByText('โหลดไม่สำเร็จ')).toBeTruthy();
    expect(screen.getByRole('button', { name: /ลองอีกครั้ง/ })).toBeTruthy();
  });

  it('offers retry only for a failed read', () => {
    const onRetry = vi.fn();
    const { unmount } = render(
      <SampleTable>
        <TableRowState colSpan={2} kind="empty" onRetry={onRetry} />
      </SampleTable>,
    );
    expect(screen.queryByRole('button', { name: /ลองอีกครั้ง/ })).toBeNull();
    unmount();

    render(
      <SampleTable>
        <TableRowState colSpan={2} kind="error" onRetry={onRetry} />
      </SampleTable>,
    );
    fireEvent.click(screen.getByRole('button', { name: /ลองอีกครั้ง/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('CardState', () => {
  it('distinguishes “not loaded” from “empty”', () => {
    const { unmount } = render(<CardState kind="not-loaded" />);
    expect(screen.getByText('ยังไม่ได้โหลดข้อมูล')).toBeTruthy();
    unmount();

    render(<CardState kind="empty" title="ยังไม่มีแท็ก" />);
    expect(screen.getByText('ยังไม่มีแท็ก')).toBeTruthy();
  });
});

describe('list layout', () => {
  it('groups a toolbar accessibly', () => {
    render(
      <ListToolbar label="ตัวกรอง">
        <ListToolbarGroup grow>
          <input aria-label="ค้นหา" />
        </ListToolbarGroup>
      </ListToolbar>,
    );
    expect(screen.getByRole('group', { name: 'ตัวกรอง' })).toBeTruthy();
    expect(screen.getByLabelText('ค้นหา')).toBeTruthy();
  });

  it('stacks the page header below sm instead of clipping its actions', () => {
    const { container } = render(
      <ListHeader title="สินค้า" actions={<button type="button">เพิ่มสินค้า</button>} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('flex-col');
    expect(root.className).toContain('sm:flex-row');
    expect(screen.getByRole('button', { name: 'เพิ่มสินค้า' })).toBeTruthy();
  });
});

describe('row density preference', () => {
  function Harness() {
    const { density, toggle } = useTableDensity();
    return <RowDensityToggle density={density} onToggle={toggle} />;
  }

  it('toggles, reports pressed state and persists the choice', () => {
    render(<Harness />);
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(button);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true');
    expect(window.localStorage.getItem('nk_admin_table_density')).toBe('compact');

    fireEvent.click(screen.getByRole('button'));
    expect(window.localStorage.getItem('nk_admin_table_density')).toBe('comfortable');
  });
});
