// أرقام الجوال السعودية. Firebase يتعامل بصيغة E.164 (‎+9665xxxxxxxx)، بينما
// المتجر والطلبات وبوابات الدفع تحفظ الصيغة المحلية (05xxxxxxxx).

/** يحوّل الأرقام العربية والفارسية إلى لاتينية ويحذف كل ما ليس رقماً. */
export const toLatinDigits = (raw: string): string =>
  raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");

/**
 * يقبل ما يكتبه الناس فعلاً (05…، 5…، ‎+9665…، 009665…، بأرقام عربية أو
 * مسافات) ويعيد 05xxxxxxxx، أو نصاً فارغاً إن لم يكن جوالاً سعودياً.
 */
export const toLocalMobile = (raw: string): string => {
  const national = toLatinDigits(raw)
    .replace(/^(00)?966/, "")
    .replace(/^0/, "");
  return /^5\d{8}$/.test(national) ? `0${national}` : "";
};

/** 05xxxxxxxx ← ‎+9665xxxxxxxx */
export const toE164 = (localMobile: string): string =>
  `+966${localMobile.slice(1)}`;
