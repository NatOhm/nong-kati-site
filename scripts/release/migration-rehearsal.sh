#!/usr/bin/env bash
# Release check: prove the pending migration applies to a schema shaped like
# production is TODAY (the two applied migrations, real rows in the table it
# alters) and that the declared rollback only touches template objects.
#
# Uses a scratch database on the local MariaDB only. Nothing here touches
# production, and nothing here is a rollback rehearsal of the data path — a
# destructive rollback stays a separate, authorised operation.
set -uo pipefail

DB_URL='mysql://root@127.0.0.1:3306/nk_release_upgrade'
# Staged OUTSIDE the repository: the Prisma CLI walks up from the working
# directory looking for `.env` and lets that file win, which silently pointed the
# first rehearsals at nk_itest_giftcode ("no pending migrations").
STAGE="$(mktemp -d)/migrate-check"
MIGRATIONS='prisma/migrations'
PENDING='20261129120000_delivery_templates'

fail() { printf '✖ %s\n' "$*" >&2; exit 1; }

# The Prisma CLI loads `.env` from the current directory and lets it win over the
# shell, which silently pointed the first rehearsal at nk_itest_giftcode ("no
# pending migrations"). Run it from the staged schema's own directory, which has
# no `.env`, so DATABASE_URL is the one this script sets.
ROOT="$(pwd)"
PRISMA="$ROOT/node_modules/.bin/prisma"
migrate() { ( cd "$STAGE" && DATABASE_URL="$DB_URL" DATABASE_DIRECT_URL="$DB_URL" "$PRISMA" migrate deploy --schema ./schema.prisma ); }

# Fresh scratch database.
printf 'DROP DATABASE IF EXISTS nk_release_upgrade; CREATE DATABASE nk_release_upgrade CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n' > tmp/mkdb.sql
npx prisma db execute --url 'mysql://root@127.0.0.1:3306/nk_e2e' --file tmp/mkdb.sql > /dev/null 2>&1 \
  || fail 'could not recreate nk_release_upgrade'

rm -rf "$STAGE"
mkdir -p "$STAGE/migrations"
cp prisma/schema.prisma "$STAGE/schema.prisma"
cp "$MIGRATIONS/migration_lock.toml" "$STAGE/migrations/"

# 1. The production-today shape: only the migrations production has applied.
for m in 20261115000000_baseline 20261117093000_giftcode_available_requires_variant; do
  cp -r "$MIGRATIONS/$m" "$STAGE/migrations/$m"
done

echo '▶ applying the two migrations production already has'
migrate 2>&1 | tail -4 || fail 'baseline deploy failed'

echo '▶ seeding a legacy code batch (the table the pending migration alters)'
# Raw SQL, not the generated client: the client already knows the column the
# pending migration has not created yet, and would name it in every INSERT.
cat > "$STAGE/seed.sql" <<'SQL'
INSERT INTO `Category` (`id`,`name`,`slug`,`sortOrder`,`isActive`,`createdAt`,`updatedAt`)
  VALUES ('rel-cat','Release check','release-check',0,true,NOW(3),NOW(3));
INSERT INTO `Product` (`id`,`name`,`slug`,`categoryId`,`isActive`,`isFeatured`,`createdAt`,`updatedAt`)
  VALUES ('rel-prod','Release check','release-check','rel-cat',true,false,NOW(3),NOW(3));
INSERT INTO `ProductVariant` (`id`,`productId`,`label`,`price`,`stock`,`isActive`,`sortOrder`,`createdAt`,`updatedAt`)
  VALUES ('rel-var','rel-prod','default',10.00,0,true,0,NOW(3),NOW(3));
INSERT INTO `CodeUploadBatch` (`id`,`variantId`,`uploadedById`,`originalFilename`,`totalRows`,`importedCount`,`status`,`createdAt`)
  VALUES ('rel-batch','rel-var','release-check','rel.csv',3,3,'completed',NOW(3));
SQL
npx prisma db execute --url "$DB_URL" --file "$STAGE/seed.sql" > /dev/null 2>&1 || fail 'seeding failed'

# 2. The pending migration, on top of that data.
cp -r "$MIGRATIONS/$PENDING" "$STAGE/migrations/"

echo '▶ applying the pending migration'
migrate 2>&1 | tail -5 || fail 'pending migration failed on production-shaped data'

echo '▶ verifying rows survived and the new column exists'
# The generated client matches the upgraded schema at this point, so it can read
# the column the migration just created.
DATABASE_URL="$DB_URL" node -e '
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
(async () => {
  const [batch] = await db.codeUploadBatch.findMany({ where: { id: "rel-batch" }, select: { status: true, deliveryTemplateVersionId: true } });
  const templates = await db.deliveryTemplate.count();
  const versions = await db.deliveryTemplateVersion.count();
  console.log("legacy batch kept:", Boolean(batch), "| status:", batch?.status, "| provenance NULL:", batch?.deliveryTemplateVersionId === null);
  console.log("template rows:", templates, "| versions:", versions);
  await db.$disconnect();
})().catch(async (e) => { console.error(String(e).slice(0, 300)); await db.$disconnect(); process.exit(1); });
' || fail 'post-migration verification failed'

echo '▶ second deploy must be a no-op'
migrate 2>&1 | tail -3

echo '▶ rollback scope: nothing outside the template objects and the migration bookkeeping'
node -e "
const { readFileSync } = require('fs');
const sql = readFileSync('prisma/migrations/20261129120000_delivery_templates/rollback.sql', 'utf8');
const statements = sql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean);
const allowed = (s) => /DeliveryTemplate|deliveryTemplateVersionId|_prisma_migrations/.test(s);
const forbidden = /GiftCode|OrderItem|StockMove|\`Product\`|Order\b/;
const scoped = statements.every(allowed);
const touchesBusinessData = statements.some((s) => forbidden.test(s));
console.log('statements:', statements.length, '| all template/bookkeeping:', scoped, '| touches gift codes/orders/stock:', touchesBusinessData);
if (!scoped || touchesBusinessData) process.exit(1);
"
