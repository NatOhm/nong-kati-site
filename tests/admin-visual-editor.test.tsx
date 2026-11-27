// @vitest-environment jsdom
/**
 * T04 visual-editor gate (Batch 4, 2026-11-27).
 *
 * The eight visual editors now share one set of primitives: a structured
 * section, an image slot, a preview that says whether it is live or an unsaved
 * draft, a master enable switch, a save button whose label is its state, and
 * one feedback surface. The gate pins those behaviours so a later edit cannot
 * quietly turn "ยังไม่บันทึก" into a preview that looks live, or a failed save
 * into an unlabelled div.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EditorFeedback,
  EditorPage,
  EditorSaveButton,
  EditorSection,
  EnableField,
  ImageField,
  PreviewFrame,
} from '@/components/admin/VisualEditor';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('EditorPage / EditorSection', () => {
  it('renders the page title, description and actions', () => {
    render(
      <EditorPage title="กรอบรูปสินค้า" description="กรอบเทศกาล" actions={<button>บันทึก</button>}>
        <p>เนื้อหา</p>
      </EditorPage>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'กรอบรูปสินค้า' })).toBeTruthy();
    expect(screen.getByText('กรอบเทศกาล')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'บันทึก' })).toBeTruthy();
    expect(screen.getByText('เนื้อหา')).toBeTruthy();
  });

  it('renders a section heading, description and scope badge', () => {
    render(
      <EditorSection title="การเปิดใช้งาน" description="สวิตช์หลัก" badge={<span>2 สไลด์</span>}>
        <p>รายละเอียด</p>
      </EditorSection>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'การเปิดใช้งาน' })).toBeTruthy();
    expect(screen.getByText('สวิตช์หลัก')).toBeTruthy();
    expect(screen.getByText('2 สไลด์')).toBeTruthy();
  });
});

describe('EditorSaveButton', () => {
  it('reports idle, saving and saved in the button label', () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <EditorSaveButton onSave={onSave} phase="idle" label="บันทึกธีม" />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button').textContent).toContain('บันทึกธีม');

    rerender(<EditorSaveButton onSave={onSave} phase="saving" label="บันทึกธีม" />);
    expect(screen.getByRole('button').textContent).toContain('กำลังบันทึก');
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);

    rerender(<EditorSaveButton onSave={onSave} phase="saved" label="บันทึกธีม" />);
    expect(screen.getByRole('button').textContent).toContain('บันทึกแล้ว');
  });

  it('stays disabled when the form is not saveable', () => {
    const onSave = vi.fn();
    render(<EditorSaveButton onSave={onSave} phase="idle" label="บันทึก" disabled />);
    fireEvent.click(screen.getByRole('button'));
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('EditorFeedback', () => {
  it('announces a failed save as an alert with retry', () => {
    const onRetry = vi.fn();
    render(<EditorFeedback error="OVERLAPPING_SCHEDULE" onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toContain('OVERLAPPING_SCHEDULE');
    fireEvent.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders a scope note as a status, not an alert', () => {
    render(<EditorFeedback note="บันทึกเฉพาะส่วนนี้" />);
    expect(screen.getByRole('status').textContent).toContain('บันทึกเฉพาะส่วนนี้');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('ImageField', () => {
  it('shows the current image and offers replace + remove', () => {
    const onRemove = vi.fn();
    render(
      <ImageField
        label="รูปมาสคอต"
        value="/uploads/mascot.png"
        alt="มาสคอตปัจจุบัน"
        emptyLabel="ยังไม่มีภาพ"
        onFile={vi.fn()}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByAltText('มาสคอตปัจจุบัน')).toBeTruthy();
    expect(screen.getByRole('button', { name: /เปลี่ยนรูป/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ใช้ค่าเริ่มต้น/ }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('hands the chosen file to the page and shows the empty label otherwise', () => {
    const onFile = vi.fn();
    const { container } = render(
      <ImageField
        label="รูปการ์ด"
        value={null}
        alt="รูปการ์ด"
        emptyLabel="ยังไม่ได้อัปโหลด"
        onFile={onFile}
      />,
    );
    expect(screen.getByText('ยังไม่ได้อัปโหลด')).toBeTruthy();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'card.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
  });
});

describe('PreviewFrame', () => {
  it('labels live, edited and static previews differently', () => {
    const { rerender } = render(
      <PreviewFrame label="ตัวอย่าง" badge="live">
        <p>ก</p>
      </PreviewFrame>,
    );
    expect(screen.getByText('ใช้งานจริง')).toBeTruthy();

    rerender(
      <PreviewFrame label="ตัวอย่าง" badge="edited">
        <p>ก</p>
      </PreviewFrame>,
    );
    expect(screen.getByText('ยังไม่บันทึก').textContent).toBe('ยังไม่บันทึก');

    rerender(
      <PreviewFrame label="ตัวอย่าง" badge="preview">
        <p>ก</p>
      </PreviewFrame>,
    );
    expect(screen.getByText('ตัวอย่าง', { selector: 'span' })).toBeTruthy();
  });
});

describe('EnableField', () => {
  it('is a switch that reports its state and toggles once', () => {
    const onChange = vi.fn();
    render(
      <EnableField
        label="เปิดใช้งานกรอบสินค้า"
        description="ค่าเริ่มต้นคือปิด"
        checked={false}
        onChange={onChange}
      />,
    );
    const sw = screen.getByRole('switch', { name: 'เปิดใช้งานกรอบสินค้า' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('cannot be toggled while the editor is saving', () => {
    const onChange = vi.fn();
    render(
      <EnableField label="แสดงแถบประกาศ" checked onChange={onChange} disabled />,
    );
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
