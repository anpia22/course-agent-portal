// A phone number as wa.me wants it: digits only, starting with the country code.
// Returns null when it cannot be one (empty, too short or long, or a local number starting with 0).
export const toWhatsAppNumber = (phone) => {
  const raw = String(phone || '').trim();
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) return null;
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
};

// Short numbers written without "+" or "00" may be local ones with no country code
export const mayLackCountryCode = (phone) => {
  const raw = String(phone || '').trim();
  return !raw.startsWith('+') && !raw.startsWith('00') && raw.replace(/\D/g, '').length <= 10;
};
