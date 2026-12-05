/**
 * Pakistani phone numbers as people write them ("0300-1234567", "+92 300 1234567",
 * "3001234567") turned into links that open WhatsApp or the phone dialer.
 */

/** International digits without "+", e.g. "923001234567", or null if it doesn't look like a phone number. */
export function internationalDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("0092")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = `92${d.slice(1)}`;
  else if (d.length === 10 && d.startsWith("3")) d = `92${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** https://wa.me link, optionally with a message ready to send. */
export function whatsappHref(phone: string | null | undefined, text?: string): string | null {
  const d = internationalDigits(phone);
  if (!d) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function telHref(phone: string | null | undefined): string | null {
  const d = internationalDigits(phone);
  return d ? `tel:+${d}` : null;
}
