// الهوية النظامية للمتجر — الاسم القانوني والسجل التجاري والرقم الضريبي.
// المصدر المُحرَّر هو Firestore: stores/{storeId}/settings/store.business، تُحرّره
// لوحة التحكم. القيم هنا هي القيم الافتراضية التي تظهر قبل أول حفظ.
// الرقم الموحّد ورابط التحقّق يُضافان من اللوحة؛ الفاتورة تتخطّى أي حقل فارغ.

export interface BusinessInfo {
  legalName: string;
  legalNameEn: string;
  crNumber: string;
  crUnifiedNumber: string;
  crVerifyUrl: string;
  /** الرقم الضريبي (15 رقماً). فارغ = المتجر غير مسجّل في ضريبة القيمة المضافة. */
  vatNumber: string;
  vatRate: number;
  addressAr: string;
  addressEn: string;
  logoUrl: string;
  invoicePrefix: string;
  invoiceNotes: string;
}

export const DEFAULT_BUSINESS_INFO: BusinessInfo = {
  legalName: "المخزن الخاص",
  legalNameEn: "Almakhzan Alkhas",
  crNumber: "7052088452",
  crUnifiedNumber: "",
  // رابط التحقق الرسمي. إن لم يفتح بيانات السجل، الصق الرابط المطبوع تحت
  // باركود شهادتك من لوحة التحكم ← الإعدادات ← السجل التجاري.
  crVerifyUrl: "",
  vatNumber: "",
  vatRate: 15,
  addressAr: "المملكة العربية السعودية",
  addressEn: "Kingdom of Saudi Arabia",
  logoUrl: "",
  invoicePrefix: "MKZ",
  invoiceNotes: "",
};

// الرقم الضريبي السعودي: 15 رقماً، يبدأ بـ 3 وينتهي بـ 3.
// الفاتورة لا تُظهر سطر الضريبة إلا إذا نجح هذا الفحص — إظهار ضريبة دون تسجيل
// مخالفة، فلا نتيح الحالة أصلاً.
/**
 * رابط التحقق من السجل لدى المركز السعودي للتنافسية والأعمال.
 * الخدمة لا تقبل رقم السجل الصريح، بل الرمز المشفّر المطبوع داخل باركود
 * الشهادة (مثال: yCpbA1mXQOPGGxaQyIMbsQ==). لذلك يقبل الحقل في اللوحة
 * الرابط كاملاً أو الرمز وحده، ونبنيه هنا.
 */
export const crVerifyLink = (value: string): string => {
  const v = (value || "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  return `https://qr.saudibusiness.gov.sa/viewcr?nCrNumber=${encodeURIComponent(v)}`;
};

export const isValidVatNumber = (value: string): boolean =>
  /^3\d{13}3$/.test((value || "").trim());
