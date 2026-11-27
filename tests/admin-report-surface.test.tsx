// @vitest-environment jsdom
/**
 * T06 report & analytics gate (Batch 5, 2026-11-27).
 *
 * Dashboard, Analytics, the report catalogue, customer sales, slow-moving stock
 * and the Audit Log now share one presentation layer. This gate pins the three
 * decisions a later edit could silently undo:
 *
 *  - a money figure is tabular and never wraps, so columns stay aligned;
 *  - `null` (no cost data, masked field) reads as unavailable, never ฿0.00,
 *    while a measured zero still reads ฿0.00;
 *  - the monthly summary is 3-up at 768 (5-up wrapped currency there) and 5-up
 *    at 1280, and a chart is contained in its own scroll frame.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BarChart,
  BarList,
  MetricGrid,
  MetricTile,
  MoneyValue,
  PeriodTabs,
  ReportCard,
} from '@/components/admin/ReportSurface';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('MoneyValue', () => {
  it('formats a measured zero as ฿0.00', () => {
    render(<MoneyValue amount={0} />);
    expect(screen.getByText(/0\.00/)).toBeTruthy();
    expect(screen.queryByText('ไม่มีข้อมูล')).toBeNull();
  });

  it('renders an unavailable amount as a dash with an explanation, not 0', () => {
    const { container } = render(<MoneyValue amount={null} />);
    const value = container.querySelector('span[title="ไม่มีข้อมูล"]');
    expect(value).toBeTruthy();
    expect(value?.textContent).toContain('—');
    expect(container.textContent).not.toContain('0.00');
    // The dash is not decoration: screen readers get the words through the
    // label (not a nested `.sr-only`, whose absolute box widened scrolled tables).
    expect(container.querySelector('[aria-label="ไม่มีข้อมูล"]')).toBeTruthy();
    expect(container.querySelector('.sr-only')).toBeNull();
  });

  it('uses tabular numerals and forbids wrapping', () => {
    const { container } = render(<MoneyValue amount={1234567.89} />);
    const value = container.querySelector('span');
    expect(value?.className).toContain('tabular-nums');
    expect(value?.className).toContain('whitespace-nowrap');
  });
});

describe('MetricGrid / MetricTile', () => {
  it('keeps the monthly summary 3-up at 768 and 5-up at 1280', () => {
    const { container } = render(
      <MetricGrid columns={5}>
        <div>a</div>
      </MetricGrid>,
    );
    const grid = container.firstElementChild as HTMLElement;
    expect(grid.className).toContain('md:grid-cols-3');
    expect(grid.className).toContain('xl:grid-cols-5');
    expect(grid.className).not.toContain('sm:grid-cols-5');
  });

  it('keeps a 4-up grid at two columns until 1024 so money is not ellipsised', () => {
    const { container } = render(
      <MetricGrid columns={4}>
        <div>a</div>
      </MetricGrid>,
    );
    const grid = container.firstElementChild as HTMLElement;
    expect(grid.className).toContain('lg:grid-cols-4');
    expect(grid.className).not.toContain('sm:grid-cols-4');
  });

  it('renders the label, figure and scope hint', () => {
    render(
      <MetricTile
        label="กำไร (เฉพาะที่มีต้นทุน)"
        value={<MoneyValue amount={null} />}
        hint="ไม่รวมรายการที่ยังไม่มีข้อมูลต้นทุน"
      />,
    );
    expect(screen.getByText('กำไร (เฉพาะที่มีต้นทุน)')).toBeTruthy();
    expect(screen.getByText('ไม่รวมรายการที่ยังไม่มีข้อมูลต้นทุน')).toBeTruthy();
    expect(screen.getByLabelText('ไม่มีข้อมูล')).toBeTruthy();
  });
});

describe('PeriodTabs', () => {
  const options = [
    { value: 'all', label: 'ทั้งหมด' },
    { value: 'month', label: 'เดือนนี้' },
  ] as const;

  it('announces the selected period and changes it once', () => {
    const onChange = vi.fn();
    render(<PeriodTabs value="all" options={options} onChange={onChange} />);
    const all = screen.getByRole('button', { name: 'ทั้งหมด' });
    const month = screen.getByRole('button', { name: 'เดือนนี้' });
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(month.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(month);
    expect(onChange).toHaveBeenCalledWith('month');
    expect(screen.getByRole('group', { name: 'ช่วงเวลารายงาน' })).toBeTruthy();
  });

  it('cannot be changed while the report is loading', () => {
    const onChange = vi.fn();
    render(<PeriodTabs value="all" options={options} onChange={onChange} disabled />);
    fireEvent.click(screen.getByRole('button', { name: 'เดือนนี้' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('BarChart / BarList', () => {
  it('labels the chart and carries each value in its tooltip', () => {
    render(
      <BarChart
        ariaLabel="รายได้ 7 วันล่าสุด"
        points={[
          { label: '11-21', value: 0 },
          { label: '11-22', value: 1250.5, emphasis: true },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: 'รายได้ 7 วันล่าสุด' })).toBeTruthy();
    expect(screen.getByTitle('11-22: ฿1,250.50')).toBeTruthy();
    expect(screen.getByTitle('11-21: ฿0.00')).toBeTruthy();
  });

  it('says so when a distribution has no rows', () => {
    render(<BarList ariaLabel="ช่องทางชำระเงิน" rows={[]} />);
    expect(screen.getByText('ยังไม่มีข้อมูลในช่วงเวลานี้')).toBeTruthy();
  });
});

describe('ReportCard', () => {
  it('renders the heading, scope, actions and footer together', () => {
    render(
      <ReportCard
        title="รายได้"
        description="ยอดรวมถึงสุทธิ"
        actions={<button>ส่งออก</button>}
        footer="ดึงจากรายงานจริงของร้าน"
      >
        <p>เนื้อหา</p>
      </ReportCard>,
    );
    expect(screen.getByRole('heading', { name: 'รายได้' })).toBeTruthy();
    expect(screen.getByText('ยอดรวมถึงสุทธิ')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ส่งออก' })).toBeTruthy();
    expect(screen.getByText('ดึงจากรายงานจริงของร้าน')).toBeTruthy();
    expect(screen.getByText('เนื้อหา')).toBeTruthy();
  });
});
