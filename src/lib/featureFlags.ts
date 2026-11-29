/**
 * Server-side feature flags.
 *
 * A flag is ONE helper reading ONE environment variable, not a per-route
 * `process.env` read: a route cannot accidentally skip the check, and the
 * default is always off. Flags are deliberately not exposed to the browser —
 * the UI learns availability from the API it calls (a flag-off template route
 * answers 404 FEATURE_DISABLED), so hiding a control can never be the only
 * enforcement.
 */

/**
 * PIX-I05 delivery templates. Default OFF.
 *
 * Off means: template routes return 404 FEATURE_DISABLED, `mode: "template"`
 * on the stock route is refused (400), the admin UI shows no template control,
 * and raw/structured/bulk inventory behave exactly as before. The migration is
 * additive, so the schema may exist while the flag is off.
 */
export function isDeliveryTemplatesEnabled(): boolean {
  return readBooleanFlag('NK_DELIVERY_TEMPLATES');
}

function readBooleanFlag(name: string): boolean {
  const raw = process.env[name];
  if (!raw) return false;
  return /^(1|true|on|yes)$/i.test(raw.trim());
}
