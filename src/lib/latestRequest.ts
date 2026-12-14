/**
 * Latest-request-wins guard for reporting reads (NK02-01 / NK03-02).
 *
 * Reporting pages change their period quickly, and answers can finish out of
 * order: a 30-day request sent first may land AFTER the 7-day request sent
 * second, putting the older period's numbers — or its error state — on screen
 * under the newer label. The inventory page already fixed this shape with one
 * AbortController per load; this is the same rule, extracted so Dashboard and
 * Finance share it instead of each growing its own version.
 *
 * Contract: every `begin()` supersedes the previous request. Its signal is
 * aborted, and its `isCurrent()` turns false, so the older handler must not
 * write state. `cancel()` (used on unmount) supersedes without starting a new
 * request.
 */
export interface LatestRequest {
  readonly signal: AbortSignal;
  /** True only while this request is still the newest one. */
  isCurrent(): boolean;
}

export interface LatestRequestGuard {
  begin(): LatestRequest;
  cancel(): void;
}

export function createLatestRequestGuard(): LatestRequestGuard {
  let current: { controller: AbortController; request: LatestRequest } | null = null;

  return {
    begin(): LatestRequest {
      current?.controller.abort();
      const controller = new AbortController();
      const request: LatestRequest = {
        signal: controller.signal,
        isCurrent: () => current?.controller === controller && !controller.signal.aborted,
      };
      current = { controller, request };
      return request;
    },
    cancel(): void {
      current?.controller.abort();
      current = null;
    },
  };
}
