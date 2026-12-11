// @ts-nocheck
/* eslint-disable */
/**
 * Synthetic marketing fixtures for Phase 07 acceptance — LOCAL DB ONLY.
 *
 *   npx tsx --env-file=.env.local docs/admin-3/tools/seed-marketing.ts
 *   npx tsx --env-file=.env.local docs/admin-3/tools/seed-marketing.ts --clean
 *
 * One automatic promotion and one entered coupon, both clearly named so the
 * tester can see every status and condition on /management/marketing.
 */
import { prisma } from '@/lib/db';

const PROMO = 'Phase 07 synthetic promotion';
const COUPON = 'NKP7TEST';

async function clean(): Promise<void> {
  await prisma.coupon.deleteMany({ where: { code: COUPON } });
  await prisma.promotion.deleteMany({ where: { name: PROMO } });
  console.log('cleaned marketing fixtures');
}

async function seed(): Promise<void> {
  await clean();
  const now = Date.now();

  await prisma.promotion.create({
    data: {
      name: PROMO,
      description: 'ข้อมูลทดสอบ Phase 07 — ลบได้ด้วย --clean',
      scope: 'all',
      discountType: 'percent',
      discountValue: 10,
      minSpendThb: 100,
      isActive: true,
      startsAt: new Date(now - 60 * 60_000),
      expiresAt: new Date(now + 7 * 24 * 60 * 60_000),
    },
  });

  await prisma.coupon.create({
    data: {
      code: COUPON,
      description: 'ข้อมูลทดสอบ Phase 07 — ลบได้ด้วย --clean',
      discountType: 'percent',
      discountValue: 10,
      minSpendThb: 100,
      perCustomerLimit: 1,
      isActive: true,
      startsAt: new Date(now - 60 * 60_000),
      expiresAt: new Date(now + 7 * 24 * 60 * 60_000),
      createdBy: 'seed-phase07',
    },
  });

  console.log(`seeded: promotion "${PROMO}", coupon ${COUPON}`);
}

const isClean = process.argv.includes('--clean');
(isClean ? clean() : seed())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
