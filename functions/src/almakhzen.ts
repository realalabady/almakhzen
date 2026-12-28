/**
 * نقطة الدخول المنشورة لمتجر المخزن الخاص (almakhzen) — قاعدة estore2.
 *
 * لماذا ملف دخول منفصل وأسماء بادئة "almakhzen":
 * دوال المشروع estore-8f76b مشتركة بين كل المتاجر، والمنشور منها
 * (paymentGateway*, mispay*, onOrderCreated ...) يعمل على قاعدة (default).
 * نشر index.ts القديم من هنا كان سيستبدلها أو يحذفها ويكسر المتاجر الأخرى.
 * لذلك يُنشر هذا الملف وحده تحت codebase مستقلّ ("almakhzen" في
 * firebase.json)، بأسماء لا تتصادم، وكل وصول للبيانات يمرّ عبر firestoreDb()
 * المضبوط على estore2 (FIRESTORE_DATABASE_ID في functions/.env).
 *
 * index.ts يبقى في المجلد للمرجع ولا يُنشر (package.json main يشير هنا).
 */

import * as functions from "firebase-functions";
import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/v2/firestore";

import {
  FIRESTORE_DATABASE_ID,
  STORE_ID_PATTERN,
  firestoreDb,
  storeDoc,
  storeRef,
} from "./storePaths";
import { buildPaymentGatewayFunctions } from "./paymentGatewayApi";
import { sendOwnerEmkanNotification } from "./resendService";

if (admin.apps.length === 0) admin.initializeApp();

// ==================== تحقّق المتجر والصلاحية ====================

async function requireStoreId(data: unknown): Promise<string> {
  const raw = (data as Record<string, unknown> | undefined)?.storeId;
  const storeId = typeof raw === "string" ? raw.trim() : "";
  if (!storeId || !STORE_ID_PATTERN.test(storeId)) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "معرف المتجر (storeId) مطلوب",
    );
  }
  const snap = await storeRef(storeId).get();
  if (!snap.exists || snap.data()?.active === false) {
    throw new functions.https.HttpsError(
      "not-found",
      "المتجر غير موجود أو غير مفعّل",
    );
  }
  return storeId;
}

function parseStoreIdParam(value: unknown): string | null {
  const storeId = typeof value === "string" ? value.trim() : "";
  return storeId && STORE_ID_PATTERN.test(storeId) ? storeId : null;
}

/** أدمن *هذا المتجر*: stores/{storeId}/users/{uid}.role === "admin". */
async function requireStoreAdmin(
  data: unknown,
  context: functions.https.CallableContext,
): Promise<string> {
  const storeId = await requireStoreId(data);
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
  }
  const userDoc = await storeDoc(storeId, "users", context.auth.uid).get();
  if (userDoc.data()?.role !== "admin") {
    throw new functions.https.HttpsError(
      "permission-denied",
      "صلاحية الأدمن مطلوبة",
    );
  }
  return storeId;
}

// ==================== بوابات الدفع (MIS Pay / Madfu / neoleap) ====================

const fns = buildPaymentGatewayFunctions({
  requireStoreId,
  requireStoreAdmin,
  parseStoreIdParam,
});

export const almakhzenPaymentGatewaySaveSettings = fns.paymentGatewaySaveSettings;
export const almakhzenPaymentGatewayTestConnection =
  fns.paymentGatewayTestConnection;
export const almakhzenPaymentGatewayGetStatus = fns.paymentGatewayGetStatus;
export const almakhzenPaymentGatewaySetEnabled = fns.paymentGatewaySetEnabled;
export const almakhzenPaymentGatewayCreateCheckout =
  fns.paymentGatewayCreateCheckout;
export const almakhzenPaymentGatewayResolveReturn =
  fns.paymentGatewayResolveReturn;
export const almakhzenMispayReturn = fns.mispayReturn;
export const almakhzenMispayWebhook = fns.mispayWebhook;
export const almakhzenPaymentReconcileSweep = fns.paymentReconcileSweep;
export const almakhzenMadfuWebhook = fns.madfuWebhook;
export const almakhzenEmkanWebhook = fns.emkanWebhook;
export const almakhzenNeoleapReturn = fns.neoleapReturn;

// ==================== مشغّل الطلب الجديد (estore2) ====================
//
// مشغّلات v1 لا ترى إلا (default)، فطلبات هذا المتجر لم تكن تُطلق أي شيء.
// هذا المشغّل v2 مربوط بقاعدة estore2:
//  1) يخصم المخزون داخل معاملة (القواعد تمنع العميل من الكتابة على المنتجات).
//     يشمل طلبات MIS Pay التي تُنشئها المصالحة بعد الدفع.
//  2) طلب إمكان اليدوي (غير مدفوع) ⇒ بريد لصاحب المتجر عبر Resend (يُتخطّى بصمت بلا مفتاح).
export const almakhzenOnOrderCreated = onDocumentCreated(
  {
    document: "stores/{storeId}/orders/{orderId}",
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const order = snap.data() || {};
    const { storeId, orderId } = event.params;
    const db = firestoreDb();

    // ===== 1. خصم المخزون =====
    for (const item of (order.items || []) as {
      productId?: string;
      quantity?: number;
    }[]) {
      const productId = item?.productId;
      const quantity = Number(item?.quantity) || 0;
      if (!productId || quantity <= 0) continue;
      try {
        const productRef = storeDoc(storeId, "products", productId);
        await db.runTransaction(async (tx) => {
          const productSnap = await tx.get(productRef);
          if (!productSnap.exists) return;
          const currentStock = Number(productSnap.data()?.stock ?? 0);
          tx.update(productRef, {
            stock: Math.max(0, currentStock - quantity),
            updatedAt: FieldValue.serverTimestamp(),
          });
        });
      } catch (stockError) {
        console.error(
          `[almakhzen] stock decrement failed ${orderId}/${productId}:`,
          stockError,
        );
      }
    }

    // ===== 2. تنبيه صاحب المتجر لطلبات إمكان =====
    // الطلب المدفوع عبر API إمكان لا ينتظر رابطاً من صاحب المتجر.
    if (order.paymentMethod === "emkan" && order.paymentStatus !== "paid") {
      try {
        const result = await sendOwnerEmkanNotification(storeId, {
          id: orderId,
          customer: order.customer || "عميل",
          email: order.email || "",
          phone: order.phone || "",
          items: order.items || [],
          total: order.total || 0,
          subtotal: order.subtotal,
          shippingCost: order.shippingCost,
          paymentMethod: order.paymentMethod,
          shippingAddress: order.shippingAddress || "",
          createdAt: order.createdAt?.toDate?.() || new Date(),
        });
        if (result.success) {
          await snap.ref.update({
            ownerNotified: true,
            ownerNotifiedAt: FieldValue.serverTimestamp(),
          });
        } else if (!result.skipped) {
          console.error(`[almakhzen] Emkan owner email failed ${orderId}:`, result.error);
        }
      } catch (ownerError) {
        console.error(`[almakhzen] Emkan owner email error ${orderId}:`, ownerError);
      }
    }
  },
);
