/**
 * Operational-queue labels and destinations.
 *
 * Split from `opsQueues.ts` on purpose: that module talks to the database, and
 * a client component (the orders list banner) must be able to import the label
 * for `?queue=slip` without pulling Prisma into the browser bundle.
 */

export type OpsQueueId = 'slip' | 'blocked' | 'ready' | 'messages' | 'lowStock';
/** The three order queues a destination list can filter by. */
export type OrderQueueId = 'slip' | 'blocked' | 'ready';

export const QUEUE_LABEL: Record<OpsQueueId, string> = {
  slip: 'สลิปรอตรวจสอบ',
  blocked: 'ชำระแล้ว แต่ยังส่งไม่ได้',
  ready: 'พร้อมส่งครั้งแรก',
  // The old name (ข้อความรอตอบ) claimed the shop owes a reply. The rule is
  // narrower: a customer message no staff member has OPENED yet. Name the
  // fact, not the action.
  messages: 'ข้อความลูกค้ายังไม่ได้อ่าน',
  lowStock: 'สต็อกต่ำกว่าระดับแจ้งเตือน',
};

export const QUEUE_HREF: Record<OpsQueueId, string> = {
  slip: '/management/orders?queue=slip',
  blocked: '/management/orders?queue=blocked',
  ready: '/management/orders?queue=ready',
  messages: '/management/tickets?unread=1',
  lowStock: '/management/inventory?low=1',
};

/** Why a queue is empty, in the operator's words. */
export const QUEUE_EMPTY_REASON: Record<OpsQueueId, string> = {
  slip: 'ไม่มีสลิปที่รอตรวจในขณะนี้ เมื่อลูกค้าอัปโหลดสลิป รายการจะเข้าคิวที่นี่',
  blocked: 'ไม่มีคำสั่งซื้อที่ชำระแล้วแต่ของไม่พอส่งในขณะนี้',
  ready: 'ไม่มีคำสั่งซื้อที่พร้อมส่งในขณะนี้ รายการใหม่จะเข้าคิวเมื่อชำระแล้วและมีของพร้อม',
  messages: 'ไม่มีบทสนทนาที่มีข้อความลูกค้ายังไม่ได้อ่านในขณะนี้',
  lowStock: 'ไม่มีสินค้าที่ขายได้ต่ำกว่าเกณฑ์แจ้งเตือนในขณะนี้',
};

/**
 * How the queue measures waiting. `null` = the queue cannot state an age
 * honestly, so the card does not print one.
 */
export const QUEUE_AGE_BASIS: Record<OpsQueueId, string | null> = {
  slip: 'นับจากเวลาที่ลูกค้าอัปโหลดสลิป',
  blocked: 'นับจากเวลาที่เปิดคำสั่งซื้อ (ยังไม่มีเวลาชำระเงินแยก)',
  ready: 'นับจากเวลาที่เปิดคำสั่งซื้อ (ยังไม่มีเวลาชำระเงินแยก)',
  messages: 'นับจากข้อความลูกค้ายังไม่ได้อ่านข้อความแรก',
  lowStock: null,
};

/**
 * How the row names its oldest timestamp. The delivery queues measure the
 * ORDER's age, not the payment's, so they must not say "รอ" — that word reads
 * as paid-and-waiting, which the system cannot prove. Same numbers, honest verb.
 */
export const QUEUE_OLDEST_PREFIX: Record<OpsQueueId, string> = {
  slip: 'รอตรวจมา',
  blocked: 'เปิดรายการมา',
  ready: 'เปิดรายการมา',
  messages: 'ยังไม่ได้อ่านมา',
  lowStock: 'ต่ำสุด',
};
