// @vitest-environment jsdom
/**
 * T05 operational-workspace gate (Batch 3, 2026-11-27).
 *
 * Pins the shared surfaces that order detail, reconciliation and support
 * tickets all rely on: the banner's live-region role, the summary tile, the
 * conversation entry, and the order-detail workspace's action contract. The
 * last one matters most — the workspace must offer exactly the actions the
 * order status allows, with the same wording as before the extraction, so a
 * refactor cannot quietly widen "ส่งโค้ดอีกครั้ง" into a generic button or
 * show the refund form on an order that is not completed.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ConversationMessage,
  StatusBanner,
  SummaryTile,
} from '@/components/admin/OperationalSurface';
import {
  OrderDetailWorkspace,
  type OrderDetail,
} from '@/components/admin/OrderDetailWorkspace';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function order(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 'ord_1',
    orderNumber: 'NK-2026-000001',
    customerEmail: 'buyer@example.com',
    status: 'pending_manual_fulfilment',
    subtotalThb: 100,
    discountThb: 0,
    totalAmountThb: 100,
    manualFulfilmentReason: 'OUT_OF_STOCK',
    slipVerification: null,
    slipCheck: null,
    slipImageUrl: null,
    slipUploadedAt: null,
    items: [
      {
        id: 'item_1',
        productNameTh: 'สินค้าทดสอบ',
        skuCode: 'SKU-1',
        quantity: 1,
        unitPriceThb: 100,
        lineTotalThb: 100,
        deliveryStatus: 'pending',
        codesDelivered: 0,
      },
    ],
    ...overrides,
  };
}

function renderWorkspace(overrides: Partial<OrderDetail> = {}, statusLabel = 'รอส่งโค้ด') {
  const props = {
    order: order(overrides),
    statusClassName: 'text-fg-brand',
    statusLabel,
    onClose: vi.fn(),
    onVerify: vi.fn(),
    verifying: false,
    onResend: vi.fn(),
    resending: false,
    onRefund: vi.fn(),
    refunding: false,
    onReveal: vi.fn(),
    revealBusy: false,
    revealError: null,
  };
  render(<OrderDetailWorkspace {...props} />);
  return props;
}

describe('StatusBanner', () => {
  it('announces an error as an alert and a success as a status', () => {
    const { unmount } = render(<StatusBanner tone="error" title="ล้มเหลว" />);
    expect(screen.getByRole('alert').textContent).toContain('ล้มเหลว');
    unmount();

    render(<StatusBanner tone="success" title="สำเร็จ" />);
    expect(screen.getByRole('status').textContent).toContain('สำเร็จ');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers retry only when a handler is given, and dismisses on demand', () => {
    const onRetry = vi.fn();
    const onDismiss = vi.fn();
    render(
      <StatusBanner tone="error" title="โหลดไม่สำเร็จ" onRetry={onRetry} onDismiss={onDismiss} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));
    fireEvent.click(screen.getByRole('button', { name: 'ปิดข้อความ' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('SummaryTile', () => {
  it('renders the figure and its label', () => {
    render(<SummaryTile label="การชำระเงินค้างยืนยัน" value={7} hint="ต้องดำเนินการ" />);
    expect(screen.getByText('การชำระเงินค้างยืนยัน')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('ต้องดำเนินการ')).toBeTruthy();
  });
});

describe('ConversationMessage', () => {
  it('renders the meta line and the body for both sides', () => {
    const { unmount } = render(
      <ConversationMessage side="customer" meta="ลูกค้า · 27 พ.ย.">
        คำถาม
      </ConversationMessage>,
    );
    expect(screen.getByText('ลูกค้า · 27 พ.ย.')).toBeTruthy();
    expect(screen.getByText('คำถาม')).toBeTruthy();
    unmount();

    render(
      <ConversationMessage side="staff" meta="ตอบกลับโดย แอดมิน">
        คำตอบ
      </ConversationMessage>,
    );
    expect(screen.getByText('ตอบกลับโดย แอดมิน')).toBeTruthy();
    expect(screen.getByText('คำตอบ')).toBeTruthy();
  });
});

describe('OrderDetailWorkspace', () => {
  it('is a modal dialog and closes on Escape', () => {
    const props = renderWorkspace();
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the resend flow for a pending-delivery order and hides the refund form', () => {
    const props = renderWorkspace();
    expect(screen.getByRole('status').textContent).toContain('รอส่งโค้ด');
    fireEvent.click(screen.getByRole('button', { name: /ส่งโค้ดอีกครั้ง/ }));
    // No reference on a resume: that settlement was recorded at the first
    // confirmation, and re-keying it would invite a typo to change the record.
    expect(props.onVerify).toHaveBeenCalledWith('ord_1', '');
    expect(screen.queryByText('คืนเงิน')).toBeNull();
    expect(screen.queryByRole('button', { name: /ส่งอีเมลยืนยันซ้ำ/ })).toBeNull();
  });

  it('reveals delivery codes only through the explicit reveal action', () => {
    const props = renderWorkspace();
    fireEvent.click(screen.getByRole('button', { name: /เปิดเผยโค้ดส่งมอบ/ }));
    expect(props.onReveal).toHaveBeenCalledWith({
      id: 'ord_1',
      orderNumber: 'NK-2026-000001',
      customerEmail: 'buyer@example.com',
    });
  });

  it('submits the refund draft for a completed order, unchanged in shape', () => {
    const props = renderWorkspace({ status: 'completed' }, 'สำเร็จ');
    fireEvent.change(screen.getByLabelText(/ยอดคืนเงิน/), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกการคืนเงิน' }));
    expect(props.onRefund).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ord_1' }),
      expect.objectContaining({ amount: '25', category: 'other', voidCodes: true, toCredit: false }),
    );
  });

  it('surfaces a reveal failure as an alert inside the workspace', () => {
    render(
      <OrderDetailWorkspace
        order={order({ status: 'completed' })}
        statusLabel="สำเร็จ"
        onClose={vi.fn()}
        onVerify={vi.fn()}
        verifying={false}
        onResend={vi.fn()}
        resending={false}
        onRefund={vi.fn()}
        refunding={false}
        onReveal={vi.fn()}
        revealBusy={false}
        revealError="ไม่มีสิทธิ์เปิดเผยโค้ดส่งมอบ"
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('ไม่มีสิทธิ์เปิดเผยโค้ดส่งมอบ');
  });
});
