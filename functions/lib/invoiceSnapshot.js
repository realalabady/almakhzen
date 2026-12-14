"use strict";
/**
 * لقطة الفاتورة على الخادم.
 *
 * نسخة مطابقة لـ src/utils/invoice.ts على العميل. التكرار مقصود وليس سهواً:
 * المجلدان مشروعا TypeScript منفصلان بحزمتين منفصلتين (functions/ له
 * package.json وtsconfig خاصّان)، فلا يستورد أحدهما من الآخر. أي تعديل على
 * صيغة الرقم التسلسلي أو حساب الضريبة يجب أن يُطبَّق في الملفّين.
 *
 * ولماذا على الخادم أصلاً: طلبات بوابات الدفع لا يكتبها العميل. الخادم
 * ينشئها في paymentReconcile.ts من المسوّدة المحفوظة، فلو خُتمت اللقطة على
 * العميل وحده لخرج كل طلب تابي أو تمارا أو مدفوع بلا رقم فاتورة.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildInvoiceSerial = buildInvoiceSerial;
exports.isValidSaudiVatNumber = isValidSaudiVatNumber;
exports.buildInvoiceSnapshot = buildInvoiceSnapshot;
const firestore_1 = require("firebase-admin/firestore");
const round2 = (n) => Math.round(n * 100) / 100;
const pad = (n, width) => String(n).padStart(width, "0");
/** رقم تسلسلي مشتق من الوقت: MKZ-20261127-51932 */
function buildInvoiceSerial(date, prefix = "MKZ") {
    const y = date.getFullYear();
    const m = pad(date.getMonth() + 1, 2);
    const d = pad(date.getDate(), 2);
    const secondsIntoDay = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
    const safePrefix = (prefix || "MKZ").trim().toUpperCase() || "MKZ";
    return `${safePrefix}-${y}${m}${d}-${pad(secondsIntoDay, 5)}`;
}
/** رقم ضريبي سعودي: ١٥ رقماً يبدأ بـ ٣ وينتهي بـ ٣. */
function isValidSaudiVatNumber(value) {
    return /^3\d{13}3$/.test((value || "").trim());
}
/**
 * يبني لقطة الفاتورة من كتلة `business` في settings/store.
 *
 * `vatAmount` يُؤخَذ من التسعير الذي حسبه الخادم (orderPricing) لا يُعاد
 * حسابه، فلا يختلف رقمٌ على الفاتورة عن رقمٍ أُرسل إلى البوابة.
 *
 * التاريخ `Timestamp.now()` لا `FieldValue.serverTimestamp()`: اللقطة تُكتب
 * في مستند الدفع المعلّق ثم تُقرأ وتُنسخ إلى مستند الطلب عند المصالحة،
 * والرمز البديل للوقت لا يصلح للقراءة ثم الكتابة مرة أخرى.
 */
function buildInvoiceSnapshot(business, total, vatAmountFromPricing, issuedAt = new Date()) {
    var _a, _b;
    const b = business || {};
    const vatNumber = String((_a = b.vatNumber) !== null && _a !== void 0 ? _a : "");
    // نفس قاعدة الواجهة (src/utils/invoice.ts): رقم ضريبي صالح يكفي، والنسبة ١٥٪ افتراضاً.
    const vatActive = isValidSaudiVatNumber(vatNumber);
    const rate = vatActive ? Number(b.vatRate) || 15 : 0;
    const includesVat = b.pricesIncludeVat !== false;
    let amount = 0;
    if (rate > 0) {
        amount =
            vatAmountFromPricing > 0
                ? round2(vatAmountFromPricing)
                : includesVat
                    ? round2(total - total / (1 + rate / 100))
                    : round2(total * (rate / 100));
    }
    return {
        invoiceNumber: buildInvoiceSerial(issuedAt, String(b.invoicePrefix || "MKZ")),
        invoiceIssuedAt: firestore_1.Timestamp.fromDate(issuedAt),
        invoiceVatRate: rate,
        invoiceVatAmount: amount,
        invoicePricesIncludeVat: includesVat,
        invoiceVatNumber: vatActive ? vatNumber.trim() : "",
        invoiceCrNumber: String((_b = b.crNumber) !== null && _b !== void 0 ? _b : ""),
    };
}
//# sourceMappingURL=invoiceSnapshot.js.map