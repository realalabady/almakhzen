"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.almakhzenOnOrderCreated = exports.almakhzenNeoleapReturn = exports.almakhzenEmkanWebhook = exports.almakhzenMadfuWebhook = exports.almakhzenPaymentReconcileSweep = exports.almakhzenMispayWebhook = exports.almakhzenMispayReturn = exports.almakhzenPaymentGatewayResolveReturn = exports.almakhzenPaymentGatewayCreateCheckout = exports.almakhzenPaymentGatewaySetEnabled = exports.almakhzenPaymentGatewayGetStatus = exports.almakhzenPaymentGatewayTestConnection = exports.almakhzenPaymentGatewaySaveSettings = void 0;
const functions = __importStar(require("firebase-functions"));
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const firestore_2 = require("firebase-functions/v2/firestore");
const storePaths_1 = require("./storePaths");
const paymentGatewayApi_1 = require("./paymentGatewayApi");
const resendService_1 = require("./resendService");
if (admin.apps.length === 0)
    admin.initializeApp();
// ==================== تحقّق المتجر والصلاحية ====================
async function requireStoreId(data) {
    var _a;
    const raw = data === null || data === void 0 ? void 0 : data.storeId;
    const storeId = typeof raw === "string" ? raw.trim() : "";
    if (!storeId || !storePaths_1.STORE_ID_PATTERN.test(storeId)) {
        throw new functions.https.HttpsError("invalid-argument", "معرف المتجر (storeId) مطلوب");
    }
    const snap = await (0, storePaths_1.storeRef)(storeId).get();
    if (!snap.exists || ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.active) === false) {
        throw new functions.https.HttpsError("not-found", "المتجر غير موجود أو غير مفعّل");
    }
    return storeId;
}
function parseStoreIdParam(value) {
    const storeId = typeof value === "string" ? value.trim() : "";
    return storeId && storePaths_1.STORE_ID_PATTERN.test(storeId) ? storeId : null;
}
/** أدمن *هذا المتجر*: stores/{storeId}/users/{uid}.role === "admin". */
async function requireStoreAdmin(data, context) {
    var _a;
    const storeId = await requireStoreId(data);
    if (!context.auth) {
        throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
    }
    const userDoc = await (0, storePaths_1.storeDoc)(storeId, "users", context.auth.uid).get();
    if (((_a = userDoc.data()) === null || _a === void 0 ? void 0 : _a.role) !== "admin") {
        throw new functions.https.HttpsError("permission-denied", "صلاحية الأدمن مطلوبة");
    }
    return storeId;
}
// ==================== بوابات الدفع (MIS Pay / Madfu / neoleap) ====================
const fns = (0, paymentGatewayApi_1.buildPaymentGatewayFunctions)({
    requireStoreId,
    requireStoreAdmin,
    parseStoreIdParam,
});
exports.almakhzenPaymentGatewaySaveSettings = fns.paymentGatewaySaveSettings;
exports.almakhzenPaymentGatewayTestConnection = fns.paymentGatewayTestConnection;
exports.almakhzenPaymentGatewayGetStatus = fns.paymentGatewayGetStatus;
exports.almakhzenPaymentGatewaySetEnabled = fns.paymentGatewaySetEnabled;
exports.almakhzenPaymentGatewayCreateCheckout = fns.paymentGatewayCreateCheckout;
exports.almakhzenPaymentGatewayResolveReturn = fns.paymentGatewayResolveReturn;
exports.almakhzenMispayReturn = fns.mispayReturn;
exports.almakhzenMispayWebhook = fns.mispayWebhook;
exports.almakhzenPaymentReconcileSweep = fns.paymentReconcileSweep;
exports.almakhzenMadfuWebhook = fns.madfuWebhook;
exports.almakhzenEmkanWebhook = fns.emkanWebhook;
exports.almakhzenNeoleapReturn = fns.neoleapReturn;
// ==================== مشغّل الطلب الجديد (estore2) ====================
//
// مشغّلات v1 لا ترى إلا (default)، فطلبات هذا المتجر لم تكن تُطلق أي شيء.
// هذا المشغّل v2 مربوط بقاعدة estore2:
//  1) يخصم المخزون داخل معاملة (القواعد تمنع العميل من الكتابة على المنتجات).
//     يشمل طلبات MIS Pay التي تُنشئها المصالحة بعد الدفع.
//  2) طلب إمكان اليدوي (غير مدفوع) ⇒ بريد لصاحب المتجر عبر Resend (يُتخطّى بصمت بلا مفتاح).
exports.almakhzenOnOrderCreated = (0, firestore_2.onDocumentCreated)({
    document: "stores/{storeId}/orders/{orderId}",
    database: storePaths_1.FIRESTORE_DATABASE_ID,
}, async (event) => {
    var _a, _b;
    const snap = event.data;
    if (!snap)
        return;
    const order = snap.data() || {};
    const { storeId, orderId } = event.params;
    const db = (0, storePaths_1.firestoreDb)();
    // ===== 1. خصم المخزون =====
    for (const item of (order.items || [])) {
        const productId = item === null || item === void 0 ? void 0 : item.productId;
        const quantity = Number(item === null || item === void 0 ? void 0 : item.quantity) || 0;
        if (!productId || quantity <= 0)
            continue;
        try {
            const productRef = (0, storePaths_1.storeDoc)(storeId, "products", productId);
            await db.runTransaction(async (tx) => {
                var _a, _b;
                const productSnap = await tx.get(productRef);
                if (!productSnap.exists)
                    return;
                const currentStock = Number((_b = (_a = productSnap.data()) === null || _a === void 0 ? void 0 : _a.stock) !== null && _b !== void 0 ? _b : 0);
                tx.update(productRef, {
                    stock: Math.max(0, currentStock - quantity),
                    updatedAt: firestore_1.FieldValue.serverTimestamp(),
                });
            });
        }
        catch (stockError) {
            console.error(`[almakhzen] stock decrement failed ${orderId}/${productId}:`, stockError);
        }
    }
    // ===== 2. تنبيه صاحب المتجر لطلبات إمكان =====
    // الطلب المدفوع عبر API إمكان لا ينتظر رابطاً من صاحب المتجر.
    if (order.paymentMethod === "emkan" && order.paymentStatus !== "paid") {
        try {
            const result = await (0, resendService_1.sendOwnerEmkanNotification)(storeId, {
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
                createdAt: ((_b = (_a = order.createdAt) === null || _a === void 0 ? void 0 : _a.toDate) === null || _b === void 0 ? void 0 : _b.call(_a)) || new Date(),
            });
            if (result.success) {
                await snap.ref.update({
                    ownerNotified: true,
                    ownerNotifiedAt: firestore_1.FieldValue.serverTimestamp(),
                });
            }
            else if (!result.skipped) {
                console.error(`[almakhzen] Emkan owner email failed ${orderId}:`, result.error);
            }
        }
        catch (ownerError) {
            console.error(`[almakhzen] Emkan owner email error ${orderId}:`, ownerError);
        }
    }
});
//# sourceMappingURL=almakhzen.js.map