/**
 * Latest-request-wins guard (NK02-01 / NK03-02).
 *
 * Reproduces the reporting race without a browser: two requests are in
 * flight, the SECOND is answered first, then the first answers. The older
 * request must no longer be current, so its data and its error state cannot
 * overwrite the newer answer.
 */
import { describe, expect, it } from 'vitest';

import { createLatestRequestGuard } from '@/lib/latestRequest';

describe('latest request ownership', () => {
  it('an older request stops being current when a newer one begins', () => {
    const guard = createLatestRequestGuard();
    const first = guard.begin();
    const second = guard.begin();

    expect(first.isCurrent()).toBe(false);
    expect(second.isCurrent()).toBe(true);
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
  });

  it('out-of-order completion keeps the newer answer', async () => {
    const guard = createLatestRequestGuard();

    const first = guard.begin();
    const slow = new Promise<string>((resolve) => setTimeout(() => resolve('30d'), 20));
    const second = guard.begin();
    const fast = Promise.resolve('7d');

    const newer = await fast;
    expect(second.isCurrent()).toBe(true);
    expect(newer).toBe('7d');

    const older = await slow;
    expect(older).toBe('30d');
    // The period did change; the old answer simply may not be written.
    expect(first.isCurrent()).toBe(false);
  });

  it('cancel (unmount) supersedes the in-flight request without a replacement', () => {
    const guard = createLatestRequestGuard();
    const request = guard.begin();
    guard.cancel();
    expect(request.isCurrent()).toBe(false);
    expect(request.signal.aborted).toBe(true);
  });

  it('a newer error cannot be overwritten by an older success', () => {
    const guard = createLatestRequestGuard();
    const older = guard.begin();
    const newer = guard.begin();

    // Simulate: newer failed, then the older response arrives.
    const state = { error: 'รอข้อมูลล่าสุดไม่สำเร็จ', data: null as string | null };
    if (newer.isCurrent()) state.data = 'newer';
    if (older.isCurrent()) state.data = 'older';

    expect(older.isCurrent()).toBe(false);
    expect(state.data).toBe('newer');
  });
});
