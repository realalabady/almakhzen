"use strict";
/**
 * بناة مسارات Firestore للمتجر (multi-tenant).
 *
 * عدة متاجر تتشارك مشروع Firebase واحداً، والدوال تُنشر مرة واحدة للمشروع
 * كله، فلا تُعرف هوية المتجر من متغير بيئة. استُخرجت هذه البناة من index.ts
 * ليستعملها كود بوابات الدفع الجديد بنفس المصدر الواحد بدل نسخها.
 *
 * ملاحظة: لا تُنادِ firestoreDb() وقت تحميل الوحدة — كلها داخل دوال،
 * حتى تبقى بعد admin.initializeApp() في index.ts.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.STORE_ID_PATTERN = exports.FIRESTORE_DATABASE_ID = void 0;
exports.firestoreDb = firestoreDb;
exports.storeRef = storeRef;
exports.storeCol = storeCol;
exports.storeDoc = storeDoc;
exports.settingsRef = settingsRef;
exports.pendingPaymentRef = pendingPaymentRef;
exports.pendingPaymentsCol = pendingPaymentsCol;
const firestore_1 = require("firebase-admin/firestore");
/**
 * قاعدة Firestore التي تعمل عليها دوال الدفع.
 *
 * هذا المتجر يعيش في قاعدة مسمّاة (estore2) لا في (default) — راجع
 * SHARED-DB.md. admin.firestore() يفتح (default) دائماً، فكل وصول يمرّ من
 * هنا. FIRESTORE_DATABASE_ID فارغ أو "(default)" = القاعدة الافتراضية.
 */
exports.FIRESTORE_DATABASE_ID = (process.env.FIRESTORE_DATABASE_ID || "").trim() || "(default)";
function firestoreDb() {
    return exports.FIRESTORE_DATABASE_ID === "(default)"
        ? (0, firestore_1.getFirestore)()
        : (0, firestore_1.getFirestore)(exports.FIRESTORE_DATABASE_ID);
}
exports.STORE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** مستند جذر المتجر: stores/{storeId} */
function storeRef(storeId) {
    return firestoreDb().doc(`stores/${storeId}`);
}
/** مجموعة فرعية داخل المتجر: stores/{storeId}/{col} */
function storeCol(storeId, col) {
    return firestoreDb().collection(`stores/${storeId}/${col}`);
}
/** مستند داخل مجموعة فرعية: stores/{storeId}/{col}/{id} */
function storeDoc(storeId, col, id) {
    return firestoreDb().doc(`stores/${storeId}/${col}/${id}`);
}
/** مستند إعدادات داخل المتجر: stores/{storeId}/settings/{id} */
function settingsRef(storeId, id) {
    return storeDoc(storeId, "settings", id);
}
/** مجموعة الدفعات المعلّقة — عليا (top-level)، يكتبها Admin SDK وحده. */
function pendingPaymentRef(orderRef) {
    return firestoreDb().doc(`pending_payments/${orderRef}`);
}
function pendingPaymentsCol() {
    return firestoreDb().collection("pending_payments");
}
//# sourceMappingURL=storePaths.js.map