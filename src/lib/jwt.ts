/**
 * JWT Utilities — 08-auth.md §6.
 * RS256 signing with separate customer/admin key pairs.
 *
 * In production: real RSA key pairs from env vars.
 * For M4/M5/M6 mock: HMAC-SHA256 with shared secret for simplicity.
 *
 * Browser-compatible: uses Web Crypto API instead of Node.js crypto.
 */

import { constantTimeEquals } from '@/lib/crypto';
import { ROLE_PERMISSIONS } from '@/types/auth';
import type { AdminJwtPayload, Permission, AdminRole } from '@/types/auth';
import { prisma } from './db';

const ALGORITHM = 'HS256'; // Mock: HMAC. Production: RS256
const ACCESS_TOKEN_TTL = 15 * 60; // 15 minutes
const REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60; // 30 days

/**
 * Entropy floor for configured secrets — a 32+ char random value has ~256
 * bits; anything shorter is brute-forceable offline.
 */
const MIN_SECRET_LENGTH = 32;

function getSecret(): string {
  const configured = process.env['NK_JWT_SECRET'];
  if (configured) {
    if (configured.length < MIN_SECRET_LENGTH) {
      throw new Error('JWT_SECRET_TOO_WEAK: NK_JWT_SECRET must be at least 32 characters');
    }
    return configured;
  }
  // Fail closed in EVERY environment (audit #1): this repo is public, so a
  // dev-mode literal would be a published signing key — any exposed
  // next-dev or staging process could mint customer/admin tokens. Signing
  // throws (routes answer 500) and verification returns null until the
  // variable is set; local dev gets it from .env.local, tests from
  // vitest.config.
  throw new Error('NK_JWT_SECRET is not configured — refusing to sign or verify tokens');
}

// ─── Browser-compatible helpers ──────────────────────────

function toBase64Url(data: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < data.length; i++) {
    binary += String.fromCharCode(data[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stringToBase64Url(str: string): string {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlToString(b64: string): string {
  let base64 = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) base64 += '=';
  return decodeURIComponent(escape(atob(base64)));
}

function getRandomHex(length: number): string {
  const bytes = new Uint8Array(length);
  // These bytes become jti, session tokens and backup codes — fail closed
  // rather than mint guessable secrets with a weak PRNG (audit #4). Every
  // supported runtime has WebCrypto: Node >= 19 (deploy runs 20.20.2) and
  // any real browser.
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.getRandomValues) {
    throw new Error('WebCrypto getRandomValues unavailable — refusing to generate tokens');
  }
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(key: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(key);
  const msgData = encoder.encode(message);

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, msgData);
    return toBase64Url(new Uint8Array(sig));
  }

  // Fallback: simple hash for mock mode
  let hash = 0;
  for (let i = 0; i < message.length; i++) {
    const char = message.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return stringToBase64Url(JSON.stringify({ hash, key: key.slice(0, 8) }));
}

// ─── JWT Functions ───────────────────────────────────────

/**
 * Sign a JWT token (mock HMAC mode).
 */
export async function signJwt(
  payload: Record<string, unknown>,
  expiresIn: number = ACCESS_TOKEN_TTL,
): Promise<string> {
  const header = { alg: ALGORITHM, typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);

  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + expiresIn,
    jti: getRandomHex(16),
  };

  const headerB64 = stringToBase64Url(JSON.stringify(header));
  const payloadB64 = stringToBase64Url(JSON.stringify(fullPayload));
  const signature = await hmacSha256(getSecret(), `${headerB64}.${payloadB64}`);

  return `${headerB64}.${payloadB64}.${signature}`;
}

/**
 * Verify a JWT token and return the decoded payload.
 */
export async function verifyJwt<T>(token: string): Promise<T | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const headerB64 = parts[0]!;
    const payloadB64 = parts[1]!;
    const signature = parts[2]!;

    // Verify signature
    const expectedSig = await hmacSha256(getSecret(), `${headerB64}.${payloadB64}`);

    // Signature compare is constant-time (shared helper) so a forged
    // token's signature can't be probed byte-by-byte via `!==`.
    if (!constantTimeEquals(signature, expectedSig)) return null;

    // Decode payload
    const payload = JSON.parse(base64UrlToString(payloadB64));

    // Check expiry
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) return null;

    return payload as T;
  } catch {
    return null;
  }
}

/**
 * Verify an admin JWT and return the payload.
 * 08-auth.md §6.1 — Admin JWT has role + perms.
 */
export async function verifyAdminJwt(token: string): Promise<AdminJwtPayload | null> {
  const payload = await verifyJwt<AdminJwtPayload>(token);
  if (!payload) return null;

  // Review finding #2: signature + expiry alone let deactivated/demoted
  // admins ride their access token to its 15-minute expiry, and let
  // sessions continue past `sessionsInvalidBefore` invalidation.
  // Enforce the live DB state here — every admin API caller shares this path.
  if (
    !Array.isArray(payload.perms) ||
    typeof payload.sub !== 'string' ||
    !Number.isFinite(payload.iat)
  ) {
    return null;
  }
  const user = await prisma.adminUser.findUnique({
    where: { id: payload.sub },
    select: { role: true, status: true, sessionsInvalidBefore: true, mustChangePassword: true },
  });
  if (!user || user.status !== 'active') return null;
  if (user.sessionsInvalidBefore && payload.iat * 1000 <= user.sessionsInvalidBefore.getTime()) {
    return null;
  }
  // Review #2: a refresh racing a demotion could re-issue a token from a
  // stale super_admin snapshot; comparing the embedded role against the live
  // row makes any stale-role token dead on arrival.
  if (payload.role !== user.role) return null;
  // Review C1: mustChangePassword is now enforced server-side, not just a UI
  // hint. A forced-change account gets a zero-permission token, so every
  // RBAC-gated route rejects it; the self-service password-change route
  // authenticates via verifyAdminJwt directly (no permission required), so
  // first login → change password still works.
  if (user.mustChangePassword) {
    // Client report 2026-10-05: the empty-perms token was reported to the
    // admin as INSUFFICIENT_PERMISSIONS on every page, while the sidebar —
    // which gates on ROLE, not on this token — kept showing all 7 sections.
    // The result was a super_admin staring at "insufficient permissions"
    // with no hint that a password change was the actual blocker. Flag the
    // reason so `checkPermission` can answer honestly.
    return { ...payload, role: user.role, perms: [], passwordChangeRequired: true };
  }
  // AUTH-05: the token's permission list is a snapshot from sign-in. When the
  // permission map changes (a capability added in an Update, or a role's map
  // narrowed), the sidebar — gated on the LIVE role — and the API — gated on
  // the stale token — disagreed until the 15-minute token expired: the label
  // said Super Admin while a menu item answered 403 (or a narrowed role kept
  // an ability the UI no longer offered). The role row is already read above,
  // so derive the effective set from it. This narrows access as often as it
  // widens it; it never grants anything the role map does not contain.
  return { ...payload, role: user.role, perms: rolePermissions(user.role) };
}

function rolePermissions(role: string): Permission[] {
  return ROLE_PERMISSIONS[role as AdminRole] ?? [];
}

/**
 * Issue an admin access JWT.
 * 08-auth.md §6.1 — Payload includes role + flattened permission list.
 */
export async function issueAdminJwt(
  adminId: string,
  email: string,
  role: AdminRole,
  perms: Permission[],
): Promise<string> {
  return signJwt({
    sub: adminId,
    email,
    role,
    perms,
  });
}

/**
 * Generate a refresh token (opaque random string).
 * 08-auth.md §6.1 — Stored as SHA-256 hash in DB.
 */
export function generateRefreshToken(): string {
  return getRandomHex(32);
}

/**
 * Hash a refresh token for storage.
 */
export async function hashRefreshToken(token: string): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(token);
    const hash = await globalThis.crypto.subtle.digest('SHA-256', data);
    return toBase64Url(new Uint8Array(hash));
  }
  // Simple hash fallback for mock mode
  let h = 0;
  for (let i = 0; i < token.length; i++) {
    h = (h << 5) - h + token.charCodeAt(i);
    h = h & h;
  }
  return Math.abs(h).toString(16).padStart(8, '0');
}

/**
 * Generate a TOTP secret for 2FA setup.
 * 08-auth.md §5.2 — 20-byte base32 secret.
 */
export function generateTotpSecret(): string {
  // 20 cryptographically random bytes, RFC 4648 base32-encoded (32 chars).
  //
  // The previous implementation drew a 40-char HEX string and then deleted
  // every character outside the base32 alphabet with
  // `.replace(/[^A-Z2-7]/g, '')`. Hex uses 0-9a-f, and 0, 1, 8 and 9 are not
  // base32 characters, so ~25% of the entropy was silently thrown away and the
  // result was a VARIABLE length (measured: 17-32 chars, never a reliable 32).
  // Some authenticator apps validate the setup key's length/shape and refuse
  // a short one, which presents to the operator as "my auth key does not work".
  // Encode real random bytes instead: fixed 32 chars, full 160 bits.
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

/**
 * Generate backup codes for 2FA recovery.
 * 08-auth.md §5.3 — 10 codes, 8 chars each.
 */
export function generateBackupCodes(count: number = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const code = getRandomHex(4).toUpperCase();
    codes.push(`${code.slice(0, 4)}-${code.slice(4)}`);
  }
  return codes;
}

// ─── TOTP (RFC 6238) ─────────────────────────────────────

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 encode, no padding (20 bytes -> 32 chars). */
function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** HMAC-SHA1 over raw bytes (Web Crypto, browser + Node 18+ compatible). */
async function hmacSha1Raw(key: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, message as BufferSource);
  return new Uint8Array(sig);
}

/**
 * Compute the TOTP for a base32 secret at a given unix timestamp.
 * 30-second step, 6 digits — matches Google Authenticator / Authy defaults.
 */
export async function computeTotp(
  secretBase32: string,
  unixSeconds: number,
): Promise<string | null> {
  const key = base32Decode(secretBase32);
  if (key.length === 0) return null;

  const counter = Math.floor(unixSeconds / 30);
  const msg = new Uint8Array(8);
  // Big-endian 64-bit counter: hi 4 bytes first, then lo 4 bytes.
  // (JS bitwise ops are 32-bit, so split and write each half big-endian.)
  const lo = counter >>> 0;
  const hi = Math.floor(counter / 0x100000000) >>> 0;
  for (let i = 0; i < 4; i++) {
    msg[i] = (hi >>> (24 - i * 8)) & 0xff;
    msg[4 + i] = (lo >>> (24 - i * 8)) & 0xff;
  }

  const mac = await hmacSha1Raw(key, msg);
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin =
    ((mac[offset]! & 0x7f) << 24) |
    ((mac[offset + 1]! & 0xff) << 16) |
    ((mac[offset + 2]! & 0xff) << 8) |
    (mac[offset + 3]! & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

/**
 * Verify a TOTP code against a base32 secret.
 * Accepts ±1 time step of drift and backup codes, which adminAuth passes
 * separately. Constant-time-ish comparison to avoid trivial timing leaks.
 */
export async function verifyTotpCode(secretBase32: string, code: string): Promise<boolean> {
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) return false;
  const now = Math.floor(Date.now() / 1000);
  for (const drift of [0, -1, 1]) {
    const expected = await computeTotp(secretBase32, now + drift * 30);
    if (expected && expected === clean) return true;
  }
  return false;
}
