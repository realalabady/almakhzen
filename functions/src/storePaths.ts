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

import { getFirestore } from "firebase-admin/firestore";

/**
 * قاعدة Firestore التي تعمل عليها دوال الدفع.
 *
 * هذا المتجر يعيش في قاعدة مسمّاة (estore2) لا في (default) — راجع
 * SHARED-DB.md. admin.firestore() يفتح (default) دائماً، فكل وصول يمرّ من
 * هنا. FIRESTORE_DATABASE_ID فارغ أو "(default)" = القاعدة الافتراضية.
 */
export const FIRESTORE_DATABASE_ID =
  (process.env.FIRESTORE_DATABASE_ID || "").trim() || "(default)";

export function firestoreDb(): FirebaseFirestore.Firestore {
  return FIRESTORE_DATABASE_ID === "(default)"
    ? getFirestore()
    : getFirestore(FIRESTORE_DATABASE_ID);
}

export const STORE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** مستند جذر المتجر: stores/{storeId} */
export function storeRef(storeId: string): FirebaseFirestore.DocumentReference {
  return firestoreDb().doc(`stores/${storeId}`);
}

/** مجموعة فرعية داخل المتجر: stores/{storeId}/{col} */
export function storeCol(
  storeId: string,
  col: string,
): FirebaseFirestore.CollectionReference {
  return firestoreDb().collection(`stores/${storeId}/${col}`);
}

/** مستند داخل مجموعة فرعية: stores/{storeId}/{col}/{id} */
export function storeDoc(
  storeId: string,
  col: string,
  id: string,
): FirebaseFirestore.DocumentReference {
  return firestoreDb().doc(`stores/${storeId}/${col}/${id}`);
}

/** مستند إعدادات داخل المتجر: stores/{storeId}/settings/{id} */
export function settingsRef(
  storeId: string,
  id: string,
): FirebaseFirestore.DocumentReference {
  return storeDoc(storeId, "settings", id);
}

/** مجموعة الدفعات المعلّقة — عليا (top-level)، يكتبها Admin SDK وحده. */
export function pendingPaymentRef(
  orderRef: string,
): FirebaseFirestore.DocumentReference {
  return firestoreDb().doc(`pending_payments/${orderRef}`);
}

export function pendingPaymentsCol(): FirebaseFirestore.CollectionReference {
  return firestoreDb().collection("pending_payments");
}
