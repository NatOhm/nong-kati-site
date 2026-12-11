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
  messages: 'ข้อความรอตอบ',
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
  messages: 'ไม่มีบทสนทนาที่ลูกค้ารอคำตอบในขณะนี้',
  lowStock: 'ไม่มีสินค้าที่ขายได้ต่ำกว่าเกณฑ์แจ้งเตือนในขณะนี้',
};

/**
 * How the queue measures waiting. `null` = the queue cannot state an age
 * honestly, so the card does not print one.
 */
export const QUEUE_AGE_BASIS: Record<OpsQueueId, string | null> = {
  slip: 'นับจากเวลาที่ลูกค้าอัปโหลดสลิป',
  blocked: 'นับจากเวลาที่เปิดคำสั่งซื้อ (ระบบไม่มีเวลาชำระเงินแยก)',
  ready: 'นับจากเวลาที่เปิดคำสั่งซื้อ (ระบบไม่มีเวลาชำระเงินแยก)',
  messages: 'นับจากข้อความลูกค้าที่ยังไม่ได้อ่านข้อความแรก',
  lowStock: null,
};
