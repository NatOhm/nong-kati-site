#!/usr/bin/env node
/**
 * scripts/reset-delivery-test.mjs — controlled password-reset delivery check.
 *
 * Proves the REQUEST was accepted and whether the app thinks it can deliver
 * email; it cannot prove the message reached an inbox (that needs the test
 * account's mailbox). Never prints a token or a key.
 *
 * Use an AUTHORIZED test account only (e.g. an @example.test / @test.local
 * address the owner controls), never a customer address.
 *
 *   node scripts/reset-delivery-test.mjs --base=http://127.0.0.1:3100 \
 *     --email=qa-admin@nong-kati.test
 *
 * Exit: 0 request accepted · 1 not accepted · 2 cannot run / bad usage
 */

const argv = process.argv.slice(2);
const argOf = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : '';
};

const base = argOf('base').replace(/\/$/, '');
const email = argOf('email');

if (!base || !email) {
  console.error(
    'usage: node scripts/reset-delivery-test.mjs --base=http://127.0.0.1:3100 --email=<authorized test account>',
  );
  process.exit(2);
}

const res = await fetch(`${base}/api/v1/auth/forgot-password`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email }),
  redirect: 'manual',
});

let body = '';
try {
  body = await res.text();
} catch {
  body = '';
}

/**
 * The endpoint answers uniformly for existing and unknown addresses (no account
 * enumeration), so a 200 only proves the request was handled. The failure that
 * matters operationally is the explicit delivery-unavailable signal.
 */
const deliveryUnavailable = body.includes('EMAIL_DELIVERY_UNAVAILABLE');

console.log(`POST ${base}/api/v1/auth/forgot-password`);
console.log(`  status              : ${res.status}`);
console.log(`  delivery unavailable: ${deliveryUnavailable ? 'YES — mail is not configured' : 'no'}`);
console.log(`  body (first 200)    : ${body.slice(0, 200).replace(/\s+/g, ' ')}`);

if (!res.ok || deliveryUnavailable) {
  console.error('\n✖ reset request did not complete a deliverable path.');
  process.exit(1);
}
console.log('\n✔ request accepted. Confirm the message arrives in the authorized inbox.');
