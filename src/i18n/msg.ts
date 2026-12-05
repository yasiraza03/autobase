/**
 * Marks an English string for translation without translating it yet. Use for
 * labels defined outside components (constants, schemas, server errors); pass
 * the value through `t()` where it is shown. The i18n coverage test finds every
 * `msg("…")` and `t("…")` literal and checks it has an Urdu translation.
 */
export function msg<S extends string>(s: S): S {
  return s;
}
