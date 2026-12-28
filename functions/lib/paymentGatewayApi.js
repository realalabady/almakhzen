"use strict";
/**
 * نقاط النهاية العامة لبوابات الدفع — مجموعة واحدة لكل البوابات.
 *
 * لماذا مجموعة عامة بدل أربع دوال لكل بوابة (نمط Tabby/Tamara الحالي):
 * كل بوابة جديدة كانت ستضيف أربع دوال إلى النشر (بدء بارد، حصص، إدارة)
 * وأربع أغلفة في الواجهة. الاختيار يبقى على الخادم من خريطة مغلقة، وبيانات
 * الاعتماد تُقرأ لكل متجر في كل نداء، فالعزل لم يتغيّر.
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
exports.GatewayConfigError = void 0;
exports.resolveStorefrontUrlOrFail = resolveStorefrontUrlOrFail;
exports.realTokenEmail = realTokenEmail;
exports.fallbackGatewayEmail = fallbackGatewayEmail;
exports.normalizeSaudiMobile = normalizeSaudiMobile;
exports.resolvePickupAddress = resolvePickupAddress;
exports.buildPaymentGatewayFunctions = buildPaymentGatewayFunctions;
const functions = __importStar(require("firebase-functions"));
// FieldValue/Timestamp تُستورد مباشرة من firebase-admin/firestore بدل
// admin.firestore.* : الشكل الثاني يعتمد على خصائص ساكنة على دالة،
// وهي تختفي تحت غلاف محاكي الدوال فتفشل الكتابة محلياً. الاستيراد
// المباشر هو الشكل الموصى به ويعمل في البيئتين بلا فرق.
const firestore_1 = require("firebase-admin/firestore");
const crypto_1 = require("crypto");
const storePaths_1 = require("./storePaths");
const gatewayRegistry_1 = require("./gatewayRegistry");
const gatewayStore_1 = require("./gatewayStore");
Object.defineProperty(exports, "GatewayConfigError", { enumerable: true, get: function () { return gatewayStore_1.GatewayConfigError; } });
const gatewayHttp_1 = require("./gatewayHttp");
const orderPricing_1 = require("./orderPricing");
const invoiceSnapshot_1 = require("./invoiceSnapshot");
const paymentReconcile_1 = require("./paymentReconcile");
const gatewayTypes_1 = require("./gatewayTypes");
/** ساعتان: بعدها تُعدّ محاولة الدفع منتهية. */
const PENDING_TTL_MS = 2 * 60 * 60 * 1000;
const asString = (value) => typeof value === "string" ? value.trim() : "";
const normalizeEnvironment = (value) => value === "production" ? "production" : "sandbox";
/** يحوّل أخطاء الإعداد إلى HttpsError بالعربية. */
function toHttpsError(error, fallback) {
    if (error instanceof functions.https.HttpsError)
        throw error;
    if ((0, gatewayStore_1.isGatewayConfigError)(error)) {
        throw new functions.https.HttpsError("failed-precondition", error.message);
    }
    console.error(fallback, error);
    throw new functions.https.HttpsError("internal", fallback);
}
/**
 * يُحضر رابط المتجر أو يفشل برسالة يفهمها الأدمن.
 *
 * دالة منفصلة لا سطرين داخل النداء: الخطأ الذي أصلحته هنا كان تسرّب
 * GatewayConfigError خارج الدالة القابلة للنداء، فيصل العميل كـ INTERNAL
 * بلا نصّ — ولا شيء في الواجهة يدلّ على أن الناقص حقل واحد. كونها دالة
 * مُصدَّرة يجعل هذا السلوك قابلاً للاختبار في verify-gateways.
 */
function resolveStorefrontUrlOrFail(ctx) {
    try {
        return (0, gatewayStore_1.requireStorefrontBaseUrl)(ctx);
    }
    catch (error) {
        toHttpsError(error, "تعذّر بدء عملية الدفع. حاول مرة أخرى.");
    }
}
// اسم دخول الأدمن بكلمة المرور (src/services/adminPassword.ts) يصل في الرمز
// كأنه بريد، وليس صندوقاً حقيقياً: لا يُحفظ في الطلب ولا تُرسل إليه رسائل.
const ADMIN_LOGIN_EMAIL_DOMAIN = "@admin.alma5zen.com";
/** بريد العميل الحقيقي من رمز الدخول، أو نص فارغ. */
function realTokenEmail(email) {
    return email && !email.endsWith(ADMIN_LOGIN_EMAIL_DOMAIN) ? email : "";
}
/** بريد بديل على نطاق المتجر للبوابات التي ترفض حقل بريد فارغاً. */
function fallbackGatewayEmail(storefrontUrl) {
    const host = storefrontUrl
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .split(/[/:]/)[0];
    return `no-reply@${host}`;
}
/**
 * يرقّم هاتفاً سعودياً إلى الشكل الذي تتوقّعه البوابات (05XXXXXXXX).
 * الاختلاف بين 05 و +9665 سبب شائع لرفض إنشاء الدفع.
 */
function normalizeSaudiMobile(raw) {
    const digits = (raw || "").replace(/[^\d]/g, "");
    if (digits.startsWith("966"))
        return `0${digits.slice(3)}`;
    if (digits.startsWith("00966"))
        return `0${digits.slice(5)}`;
    if (digits.startsWith("5") && digits.length === 9)
        return `0${digits}`;
    return digits;
}
/**
 * عنوان يُرسل إلى البوابة في طلبات "استلام من الفرع".
 *
 * المشكلة: الاستلام من الفرع يُفرغ حقول العنوان (لا يُسأل عنها العميل
 * أصلاً)، وكل البوابات تطلب مدينة وعنواناً غير فارغين وترفض الطلب بدونها.
 * فيكون العميل قادراً على اختيار تابي أو تمارا ثم يفشل الدفع بلا سبب ظاهر.
 *
 * الحل: نرسل عنوان *المتجر* — وهو العنوان الصحيح فعلاً، لأن البضاعة تُسلَّم
 * هناك. storeAddress نصّ حر، فنقرأه بالعرف الشائع "المدينة، الحي، الشارع".
 */
function resolvePickupAddress(storeAddress, storeName) {
    const parts = (storeAddress || "")
        .split(/[،,]/)
        .map((p) => p.trim())
        .filter(Boolean);
    const fallback = storeName || "استلام من الفرع";
    if (parts.length === 0) {
        return { city: fallback, district: "", street: fallback };
    }
    if (parts.length === 1) {
        return { city: parts[0], district: "", street: parts[0] };
    }
    return {
        city: parts[0],
        district: parts[1] || "",
        street: parts.slice(1).join("، ") || parts[0],
    };
}
/**
 * يبني مجموعة الدوال. تُمرَّر المساعدات من index.ts بدل تصديرها، حتى لا
 * تتغيّر أي نقطة تحقّق قائمة.
 */
function buildPaymentGatewayFunctions(deps) {
    const { requireStoreId, requireStoreAdmin, parseStoreIdParam } = deps;
    // ==================== حفظ بيانات الاعتماد ====================
    const paymentGatewaySaveSettings = functions.https.onCall(async (data, context) => {
        var _a, _b;
        const storeId = await requireStoreAdmin(data, context);
        const adapter = (0, gatewayRegistry_1.requireAdapter)(data === null || data === void 0 ? void 0 : data.gateway);
        const environment = normalizeEnvironment(data === null || data === void 0 ? void 0 : data.environment);
        const incoming = ((data === null || data === void 0 ? void 0 : data.credentials) || {});
        // الحقول السرّية تُعاد مُقنّعة إلى الواجهة؛ إن أعادها الأدمن كما هي
        // فهو لم يُعدّلها، فنُبقي المحفوظ بدل كتابة "••••1234" مكان السرّ.
        const existing = await (0, gatewayStore_1.readGatewayAdminView)(storeId, adapter, (0, gatewayRegistry_1.secretFieldsOf)(adapter.id));
        const credentials = {};
        const missing = [];
        for (const field of adapter.requiredCredentials) {
            const value = asString(incoming[field]);
            const isMasked = value !== "" && value === existing.fields[field];
            if (isMasked)
                continue;
            if (!value) {
                missing.push(field);
                continue;
            }
            credentials[field] = value;
        }
        // الحقول الاختيارية (مثل iv و gatewayHost في neoleap)
        for (const [key, raw] of Object.entries(incoming)) {
            if (adapter.requiredCredentials.includes(key))
                continue;
            const value = asString(raw);
            if (value && value !== (0, gatewayStore_1.maskSecret)(value))
                credentials[key] = value;
            // تفريغ متعمَّد لحقل اختياري (الواجهة ترسله للحقول غير السرّية فقط)
            if (raw === "" && ((_a = adapter.optionalCredentials) === null || _a === void 0 ? void 0 : _a.includes(key))) {
                credentials[key] = "";
            }
        }
        if (missing.length > 0) {
            throw new functions.https.HttpsError("invalid-argument", `الحقول التالية مطلوبة: ${missing.join(", ")}`);
        }
        // فحص محلي على القيم النهائية: الأسرار التي لم تُعدَّل (أُعيدت مُقنّعة)
        // تُؤخذ من المحفوظ. يمنع مثلاً حفظ مفتاح live في بيئة التجربة.
        if (adapter.validateCredentials) {
            const snap = await (0, storePaths_1.settingsRef)(storeId, adapter.id).get();
            const stored = (((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.credentials) || {});
            const merged = {};
            for (const [key, value] of Object.entries(stored)) {
                if (typeof value === "string")
                    merged[key] = value;
            }
            Object.assign(merged, credentials);
            const problem = adapter.validateCredentials(merged, environment);
            if (problem) {
                throw new functions.https.HttpsError("invalid-argument", problem);
            }
        }
        try {
            const { changed } = await (0, gatewayStore_1.writeGatewayCredentials)({
                storeId,
                gatewayId: adapter.id,
                credentials,
                environment,
                uid: context.auth.uid,
            });
            if (typeof (data === null || data === void 0 ? void 0 : data.enabled) === "boolean") {
                await (0, gatewayStore_1.setGatewayEnabled)(storeId, adapter.id, data.enabled);
            }
            // الرسالة تتبع ما حدث فعلاً. كانت ثابتة تطلب إعادة الاختبار حتى حين
            // لا يتغيّر شيء، فيظنّ الأدمن أن اختباره الناجح أُلغي ويدور في حلقة.
            return {
                success: true,
                changed,
                message: changed
                    ? "تم حفظ الإعدادات. اضغط \"اختبار الاتصال\" لتفعيل البوابة للعملاء."
                    : "تم الحفظ. لم تتغيّر أي قيمة، وحالة الاتصال كما هي.",
            };
        }
        catch (error) {
            toHttpsError(error, "خطأ في حفظ إعدادات بوابة الدفع");
        }
    });
    // ==================== اختبار الاتصال ====================
    const paymentGatewayTestConnection = functions.https.onCall(async (data, context) => {
        const storeId = await requireStoreAdmin(data, context);
        const adapter = (0, gatewayRegistry_1.requireAdapter)(data === null || data === void 0 ? void 0 : data.gateway);
        try {
            // نختبر ما هو محفوظ فعلاً: اختبار يمرّ على مفاتيح في الحمولة قد ينجح
            // ثم يفشل الدفع لأن المحفوظ مختلف.
            const { creds, environment } = await (0, gatewayStore_1.loadGatewayCredentials)(storeId, adapter);
            const ctx = await (0, gatewayStore_1.buildGatewayContext)(storeId, environment);
            const result = await adapter.testConnection(creds, ctx);
            await (0, gatewayStore_1.recordConnectionResult)({
                storeId,
                gatewayId: adapter.id,
                environment,
                minAmountSAR: adapter.minAmountSAR,
                result,
            });
            return {
                success: result.success,
                message: result.message,
                connected: result.success,
            };
        }
        catch (error) {
            if ((0, gatewayStore_1.isGatewayConfigError)(error)) {
                throw new functions.https.HttpsError("failed-precondition", error.message);
            }
            const detail = (0, gatewayHttp_1.describeGatewayError)(error);
            await (0, gatewayStore_1.recordConnectionResult)({
                storeId,
                gatewayId: adapter.id,
                environment: normalizeEnvironment(data === null || data === void 0 ? void 0 : data.environment),
                minAmountSAR: adapter.minAmountSAR,
                result: { success: false, message: "فشل اختبار الاتصال.", detail },
            }).catch(() => undefined);
            return {
                success: false,
                connected: false,
                message: `فشل اختبار الاتصال: ${detail}`,
            };
        }
    });
    // ==================== حالة الإعدادات للوحة التحكم ====================
    const paymentGatewayGetStatus = functions.https.onCall(async (data, context) => {
        const storeId = await requireStoreAdmin(data, context);
        const adapter = (0, gatewayRegistry_1.requireAdapter)(data === null || data === void 0 ? void 0 : data.gateway);
        try {
            const view = await (0, gatewayStore_1.readGatewayAdminView)(storeId, adapter, (0, gatewayRegistry_1.secretFieldsOf)(adapter.id));
            // إصلاح ذاتي: النسخة العامة تُعاد اشتقاقها من المستند الخاص عند كل
            // فتح لتبويب الدفع. أي انحراف قديم (من إصدار سابق كان يكتبها من
            // أربعة مواضع) يُصحَّح من تلقائه دون تدخّل الأدمن.
            await (0, gatewayStore_1.syncPublicStatus)({
                storeId,
                gatewayId: adapter.id,
                credentialFields: adapter.requiredCredentials,
                minAmountSAR: adapter.minAmountSAR,
            }).catch((error) => {
                console.error(`[${adapter.id}] تعذّر مزامنة الحالة العامة:`, error);
            });
            return { gateway: adapter.id, ...view };
        }
        catch (error) {
            toHttpsError(error, "خطأ في قراءة إعدادات بوابة الدفع");
        }
    });
    // ==================== تفعيل/تعطيل العرض للعميل ====================
    const paymentGatewaySetEnabled = functions.https.onCall(async (data, context) => {
        const storeId = await requireStoreAdmin(data, context);
        const adapter = (0, gatewayRegistry_1.requireAdapter)(data === null || data === void 0 ? void 0 : data.gateway);
        const enabled = (data === null || data === void 0 ? void 0 : data.enabled) === true;
        try {
            await (0, gatewayStore_1.setGatewayEnabled)(storeId, adapter.id, enabled);
            return { success: true, enabled };
        }
        catch (error) {
            toHttpsError(error, "خطأ في تحديث حالة بوابة الدفع");
        }
    });
    // ==================== إنشاء عملية دفع ====================
    const paymentGatewayCreateCheckout = functions.https.onCall(async (data, context) => {
        var _a, _b, _c, _d;
        const storeId = await requireStoreId(data);
        if (!context.auth) {
            throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول لإتمام الدفع");
        }
        const uid = context.auth.uid;
        const adapter = (0, gatewayRegistry_1.requireAdapter)(data === null || data === void 0 ? void 0 : data.gateway);
        const subMethod = asString(data === null || data === void 0 ? void 0 : data.subMethod);
        if (subMethod && !((_a = adapter.subMethods) === null || _a === void 0 ? void 0 : _a.includes(subMethod))) {
            throw new functions.https.HttpsError("invalid-argument", "طريقة الدفع غير معروفة.");
        }
        // ===== التسعير على الخادم =====
        // الأسعار والأسماء تُقرأ من مستندات المنتجات؛ ما يُرسله المتصفّح
        // يُستخدم للتحقق فقط، والمبلغ الذي تراه البوابة هو مبلغ الخادم.
        const fulfillmentMode = (data === null || data === void 0 ? void 0 : data.fulfillment) === "pickup" ? "pickup" : "delivery";
        const pricing = await (0, orderPricing_1.computeOrderPricing)(storeId, data === null || data === void 0 ? void 0 : data.items, fulfillmentMode);
        await (0, orderPricing_1.validateOrderAmountFromPricing)(pricing, Number(data === null || data === void 0 ? void 0 : data.total));
        if (adapter.minAmountSAR && pricing.total < adapter.minAmountSAR) {
            throw new functions.https.HttpsError("failed-precondition", `الحد الأدنى لهذه الطريقة ${adapter.minAmountSAR} ر.س`);
        }
        if (adapter.maxAmountSAR && pricing.total > adapter.maxAmountSAR) {
            throw new functions.https.HttpsError("failed-precondition", `الحد الأعلى لهذه الطريقة ${adapter.maxAmountSAR} ر.س`);
        }
        const mobile = normalizeSaudiMobile(asString(data === null || data === void 0 ? void 0 : data.phone));
        if (!mobile) {
            throw new functions.https.HttpsError("invalid-argument", "رقم الجوال مطلوب لإتمام الدفع");
        }
        const fulfillment = fulfillmentMode;
        const address = ((data === null || data === void 0 ? void 0 : data.address) || {});
        const customerName = asString(data === null || data === void 0 ? void 0 : data.customer) || "عميل";
        // الاستلام من الفرع يُفرغ عنوان العميل، والبوابات ترفض عنواناً فارغاً.
        // نرسل عنوان المتجر لأنه موضع التسليم الحقيقي.
        const storeSettingsSnap = await (0, storePaths_1.settingsRef)(storeId, "store").get();
        const storeBlock = (((_b = storeSettingsSnap.data()) === null || _b === void 0 ? void 0 : _b.store) || {});
        // الهوية النظامية للفاتورة، من نفس القراءة — لا استعلام إضافي.
        const businessBlock = (((_c = storeSettingsSnap.data()) === null || _c === void 0 ? void 0 : _c.business) || {});
        const pickupAddress = resolvePickupAddress(asString(storeBlock.storeAddress), asString(storeBlock.storeName));
        const gatewayAddress = fulfillment === "pickup"
            ? pickupAddress
            : {
                city: asString(address.city),
                district: asString(address.district),
                street: asString(address.street),
            };
        // معرّف قصير: يصبح معرّف مستند الطلب وأيضاً orderId عند المزوّد،
        // وبعض المزوّدين يحدّون طوله ومحارفه.
        const orderRef = `${adapter.id}-${(0, crypto_1.randomUUID)().replace(/-/g, "").slice(0, 10)}`;
        const draft = {
            userId: uid,
            customer: customerName,
            email: asString(data === null || data === void 0 ? void 0 : data.email) || realTokenEmail((_d = context.auth.token) === null || _d === void 0 ? void 0 : _d.email),
            phone: mobile,
            items: pricing.items.map((item) => ({
                productId: item.productId,
                name: item.name,
                quantity: item.quantity,
                price: item.price,
                image: item.image || "",
            })),
            total: pricing.total,
            subtotal: pricing.subtotal,
            shippingCost: pricing.shippingCost,
            paymentMethod: adapter.id,
            fulfillment,
            shippingAddress: asString(data === null || data === void 0 ? void 0 : data.shippingAddress),
            address: {
                fullName: customerName,
                phone: mobile,
                city: asString(address.city),
                district: asString(address.district),
                street: asString(address.street),
                building: asString(address.building),
                nationalAddress: asString(address.nationalAddress),
            },
            notes: asString(data === null || data === void 0 ? void 0 : data.notes),
            // ختم الفاتورة هنا، على المسوّدة: المصالحة تنسخ المسوّدة كما هي إلى
            // مستند الطلب، فالختم يسري على كل بوابة بلا تعديل في المصالحة.
            ...(0, invoiceSnapshot_1.buildInvoiceSnapshot)(businessBlock, pricing.total, pricing.vat),
        };
        let creds;
        let environment;
        try {
            const loaded = await (0, gatewayStore_1.loadGatewayCredentials)(storeId, adapter);
            creds = loaded.creds;
            environment = loaded.environment;
        }
        catch (error) {
            if ((0, gatewayStore_1.isGatewayConfigError)(error)) {
                throw new functions.https.HttpsError("failed-precondition", "طريقة الدفع غير مُعدّة في هذا المتجر.");
            }
            throw error;
        }
        const ctx = await (0, gatewayStore_1.buildGatewayContext)(storeId, environment);
        // هنا فقط نُلزم بوجود رابط المتجر: اختبار الاتصال لا يحتاجه.
        //
        // المرور عبر toHttpsError مقصود وليس تزييناً: بدونه يتسرّب
        // GatewayConfigError خارج الدالة، فيغلّفه Firebase كـ INTERNAL بلا
        // نصّ — أسوأ شكل ممكن لخطأ يُصلحه الأدمن بحقل واحد في اللوحة.
        const storefrontUrl = resolveStorefrontUrlOrFail(ctx);
        const storefrontReturn = `${storefrontUrl}/payment/return/${adapter.id}?ref=${encodeURIComponent(orderRef)}`;
        // neoleap (Tranportal) يُرسل POST بحقل trandata المشفّر إلى رابط العودة،
        // وصفحة المتجر (SPA) لا تستقبل POST. فيمرّ عبر دالة العودة على الخادم،
        // التي تفكّ trandata وتصالح ثم تحوّل العميل إلى صفحة المتجر.
        // اسم الدالة من البيئة لأن هذا المتجر ينشرها باسم بادئة (almakhzen*).
        const returnBase = adapter.id === "neoleap" && ctx.functionsBaseUrl
            ? `${ctx.functionsBaseUrl}/${process.env.NEOLEAP_RETURN_FUNCTION || "neoleapReturn"}` +
                `?store=${encodeURIComponent(storeId)}&ref=${encodeURIComponent(orderRef)}`
            : storefrontReturn;
        // يُكتب قبل النداء: إن نجح إنشاء الدفع عند المزوّد ثم انقطع الاتصال
        // قبل وصول الردّ، يبقى للمسح الدوري سجلّ يصالحه.
        await (0, storePaths_1.pendingPaymentRef)(orderRef).set({
            storeId,
            userId: uid,
            gateway: adapter.id,
            ...(subMethod ? { subMethod } : {}),
            environment,
            status: "CREATED",
            amount: pricing.total,
            subtotal: pricing.subtotal,
            shippingAmount: pricing.shippingCost,
            vat: pricing.vat,
            currency: "SAR",
            draft,
            createdAt: firestore_1.FieldValue.serverTimestamp(),
            expiresAt: firestore_1.Timestamp.fromMillis(Date.now() + PENDING_TTL_MS),
        });
        try {
            const result = await adapter.createCheckout({
                orderRef,
                amount: pricing.total,
                currency: "SAR",
                subtotal: pricing.subtotal,
                shippingAmount: pricing.shippingCost,
                vat: pricing.vat,
                items: pricing.items.map((item) => ({
                    productId: item.productId,
                    name: item.name,
                    quantity: item.quantity,
                    unitPrice: item.price,
                    image: item.image,
                })),
                customer: {
                    name: customerName,
                    // الدخول برقم الجوال فقط، فلا بريد للعميل عادةً، وPaymob يطلب
                    // بريداً في billing_data. البديل على نطاق المتجر نفسه، ولا
                    // يُحفظ في الطلب.
                    email: draft.email || fallbackGatewayEmail(storefrontUrl),
                    mobile,
                },
                address: {
                    city: gatewayAddress.city,
                    district: gatewayAddress.district,
                    street: gatewayAddress.street,
                    building: fulfillment === "pickup" ? "" : draft.address.building,
                },
                ...(subMethod ? { subMethod } : {}),
                returnUrl: returnBase,
                cancelUrl: `${returnBase}&outcome=cancel`,
                failureUrl: `${returnBase}&outcome=failure`,
                lang: "ar",
            }, creds, ctx);
            await (0, storePaths_1.pendingPaymentRef)(orderRef).set({ providerRef: result.providerRef, redirectUrl: result.redirectUrl }, { merge: true });
            return { redirectUrl: result.redirectUrl, orderRef };
        }
        catch (error) {
            const detail = (0, gatewayHttp_1.describeGatewayError)(error);
            await (0, storePaths_1.pendingPaymentRef)(orderRef).set({
                status: "FAILED",
                lastError: detail,
                resolvedAt: firestore_1.FieldValue.serverTimestamp(),
            }, { merge: true });
            if ((0, gatewayTypes_1.isGatewayDeclinedError)(error)) {
                // رفض تجاري: إعادة المحاولة لن تغيّر شيئاً، ورسالة المزوّد تقول
                // للمشتري ما يستطيع فعله. ولا نُعطّل البوابة — المفاتيح سليمة
                // والمشتري التالي قد يُقبل.
                throw new functions.https.HttpsError("failed-precondition", error.message);
            }
            if ((0, gatewayStore_1.isGatewayConfigError)(error)) {
                // خطأ إعداد داخل المحوّل نفسه: نصُّه يقول للأدمن ما الناقص،
                // فإخفاؤه خلف "حاول مرة أخرى" يُضيّع الإصلاح الوحيد الممكن.
                throw new functions.https.HttpsError("failed-precondition", error.message);
            }
            if (adapter.isAuthError(error)) {
                // المفاتيح ميّتة: نُخفي البوابة فوراً عن بقية المشترين.
                await (0, gatewayStore_1.markGatewayUnhealthy)(storeId, adapter.id, detail).catch(() => undefined);
                throw new functions.https.HttpsError("failed-precondition", "طريقة الدفع غير متاحة حالياً. اختر طريقة أخرى.");
            }
            console.error(`[${adapter.id}] createCheckout فشل:`, detail);
            throw new functions.https.HttpsError("internal", "تعذّر بدء عملية الدفع. حاول مرة أخرى.");
        }
    });
    // ==================== صفحة العودة: تسوية الحالة ====================
    const paymentGatewayResolveReturn = functions.https.onCall(async (data, context) => {
        var _a, _b;
        const storeId = await requireStoreId(data);
        if (!context.auth) {
            throw new functions.https.HttpsError("unauthenticated", "يجب تسجيل الدخول");
        }
        const orderRef = asString(data === null || data === void 0 ? void 0 : data.orderRef);
        if (!orderRef) {
            throw new functions.https.HttpsError("invalid-argument", "مرجع الدفع مطلوب");
        }
        const snap = await (0, storePaths_1.pendingPaymentRef)(orderRef).get();
        if (!snap.exists || ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.storeId) !== storeId) {
            throw new functions.https.HttpsError("not-found", "سجل الدفع غير موجود");
        }
        if (((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.userId) !== context.auth.uid) {
            throw new functions.https.HttpsError("permission-denied", "هذا الدفع لا يخص المستخدم الحالي");
        }
        try {
            const result = await (0, paymentReconcile_1.reconcileGatewayPayment)(storeId, orderRef);
            return result;
        }
        catch (error) {
            toHttpsError(error, "خطأ في تأكيد الدفع");
        }
    });
    // ==================== عودة المتصفّح من MIS Pay ====================
    //
    // MIS Pay تُنادي رابط العودة المسجّل مسبقاً بـ  ?_=<base64>  مشفّراً
    // AES-GCM بسرّ التاجر، فهو موثّق ضد التلاعب — وهذا نادر في روابط العودة.
    // ومع ذلك لا نُعلّم الطلب مدفوعاً منه: العودة قناة يتحكّم بها متصفّح
    // العميل، و code قد يُعاد تشغيله من عملية ناجحة أقدم. المصالحة تستعلم.
    //
    // المتجر لا يمكن استنتاجه من المغلّف (orderId داخل التشفير)، فنُسجّل
    // الرابط بـ ?store=<storeId>.
    const mispayReturn = functions.https.onRequest(async (req, res) => {
        var _a;
        const storeId = parseStoreIdParam(req.query.store);
        const blob = typeof req.query._ === "string" ? req.query._ : "";
        if (!storeId) {
            res.status(400).send("missing store");
            return;
        }
        let redirect = "/";
        try {
            const adapter = (0, gatewayRegistry_1.requireAdapter)("mispay");
            const { creds, environment } = await (0, gatewayStore_1.loadGatewayCredentials)(storeId, adapter);
            const ctx = await (0, gatewayStore_1.buildGatewayContext)(storeId, environment);
            redirect = `${ctx.baseUrl}/payment/return/mispay`;
            if (blob) {
                const { decryptMisPayCallback } = await Promise.resolve().then(() => __importStar(require("./mispayClient")));
                const payload = decryptMisPayCallback(blob, creds.appSecret);
                const snap = await (0, storePaths_1.pendingPaymentRef)(payload.orderId).get();
                if (snap.exists && ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.storeId) === storeId) {
                    await (0, paymentReconcile_1.reconcileGatewayPayment)(storeId, payload.orderId);
                }
                else {
                    console.warn(`[mispay] عودة بمرجع غير معروف: ${payload.orderId}`);
                }
                redirect = `${redirect}?ref=${encodeURIComponent(payload.orderId)}`;
            }
        }
        catch (error) {
            console.error("[mispay] فشل معالجة العودة:", (0, gatewayHttp_1.describeGatewayError)(error));
        }
        res.redirect(302, redirect);
    });
    // ==================== webhook الخاص بـ MIS Pay ====================
    //
    // الحمولة نصّية: { checkoutId, orderId, code, appId }. غير موقّعة — لا
    // توقيع ولا HMAC، فقط قائمة IP — وتُرسل *مرة واحدة بلا إعادة محاولة*.
    // لذلك: نتجاهل code ونستعلم من الخادم، والمسح الدوري هو الضمان الحقيقي.
    const mispayWebhook = functions.https.onRequest(async (req, res) => {
        var _a;
        const body = (req.body || {});
        const orderRef = asString(body.orderId);
        if (!orderRef) {
            res.status(200).send("ignored");
            return;
        }
        try {
            const snap = await (0, storePaths_1.pendingPaymentRef)(orderRef).get();
            if (!snap.exists) {
                // 200 دائماً: لا إعادة محاولة أصلاً، ولا نُفصح عمّا نعرف.
                console.warn(`[mispay] webhook بمرجع غير معروف: ${orderRef}`);
                res.status(200).send("ok");
                return;
            }
            const storeId = String(((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.storeId) || "");
            const adapter = (0, gatewayRegistry_1.requireAdapter)("mispay");
            const { creds } = await (0, gatewayStore_1.loadGatewayCredentials)(storeId, adapter);
            const { appIdMatches } = await Promise.resolve().then(() => __importStar(require("./mispayClient")));
            // تحقّق ضعيف لكنه يمنع النكز الأعمى بين المتاجر.
            if (!appIdMatches(asString(body.appId), creds.appId)) {
                console.warn(`[mispay] webhook بـ appId غير مطابق للمرجع ${orderRef}`);
                res.status(200).send("ok");
                return;
            }
            await (0, paymentReconcile_1.reconcileGatewayPayment)(storeId, orderRef);
            res.status(200).send("ok");
        }
        catch (error) {
            console.error("[mispay] فشل webhook:", (0, gatewayHttp_1.describeGatewayError)(error));
            // 200 حتى لا تُحسب محاولة فاشلة؛ المسح الدوري يلتقط الباقي.
            res.status(200).send("ok");
        }
    });
    // ==================== webhook الخاص بـ Madfu ====================
    //
    // الحمولة: { orderId, status, orderStatus, invoceCode (بهذا الإملاء في
    // وثائقهم), merchantReference }. غير موقّعة أيضاً، فنعتمد على الاستعلام.
    // merchantReference هو orderRef الذي أرسلناه.
    const madfuWebhook = functions.https.onRequest(async (req, res) => {
        var _a, _b;
        const body = (req.body || {});
        const orderRef = asString(body.merchantReference) || asString(body.MerchantReference);
        if (!orderRef) {
            console.warn("[madfu] webhook بلا merchantReference");
            res.status(200).send("ok");
            return;
        }
        try {
            const snap = await (0, storePaths_1.pendingPaymentRef)(orderRef).get();
            if (!snap.exists || ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.gateway) !== "madfu") {
                console.warn(`[madfu] webhook بمرجع غير معروف: ${orderRef}`);
                res.status(200).send("ok");
                return;
            }
            await (0, paymentReconcile_1.reconcileGatewayPayment)(String(((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.storeId) || ""), orderRef);
            res.status(200).send("ok");
        }
        catch (error) {
            console.error("[madfu] فشل webhook:", (0, gatewayHttp_1.describeGatewayError)(error));
            res.status(200).send("ok");
        }
    });
    // ==================== webhook الخاص بإمكان ====================
    //
    // الحمولة: { orderCode, merchantId, eventCode, nationalId, merchantOrderCode }.
    // غير موقّعة، فهي إشارة للاستعلام لا دليل دفع. merchantOrderCode هو orderRef
    // الذي أرسلناه، وقد يغيب، فنبحث حينها برقم طلب إمكان (orderCode).
    // إمكان تعيد المحاولة ٣ مرات كل دقيقة ما لم يصلها 200.
    // لا تُطبع الحمولة: تحمل الهوية الوطنية للعميل.
    const emkanWebhook = functions.https.onRequest(async (req, res) => {
        var _a, _b;
        const body = (req.body || {});
        const eventCode = asString(body.eventCode).toUpperCase();
        const merchantOrderCode = asString(body.merchantOrderCode);
        const orderCode = asString(body.orderCode);
        try {
            let snap;
            if (/^emkan-[a-z0-9]+$/i.test(merchantOrderCode)) {
                snap = await (0, storePaths_1.pendingPaymentRef)(merchantOrderCode).get();
            }
            if (!(snap === null || snap === void 0 ? void 0 : snap.exists) && orderCode) {
                snap = (await (0, storePaths_1.pendingPaymentsCol)()
                    .where("providerRef", "==", orderCode)
                    .limit(1)
                    .get()).docs[0];
            }
            if (!(snap === null || snap === void 0 ? void 0 : snap.exists) || ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.gateway) !== "emkan") {
                console.warn("[emkan] webhook بمرجع غير معروف");
                res.status(200).send("ok");
                return;
            }
            if (eventCode === "FULLY_REFUND" || eventCode === "PARTIAL_REFUND") {
                // الاسترداد يتمّ من بوابة إمكان، ولا يُغيّر الطلب هنا تلقائياً.
                console.log(`[emkan] ${eventCode} للطلب ${snap.id}`);
                res.status(200).send("ok");
                return;
            }
            const paidEvent = eventCode === "DOWN_PAYMENT_SUCCESS";
            const result = await (0, paymentReconcile_1.reconcileGatewayPayment)(String(((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.storeId) || ""), snap.id, { recheckClosed: paidEvent });
            if (paidEvent && result.state !== "paid") {
                // أبلغت إمكان بالدفع ولم يؤكّده الاستعلام بعد: نطلب إعادة المحاولة.
                console.warn(`[emkan] إشعار دفع لم يتأكّد بعد: ${snap.id} (${result.state})`);
                res.status(503).send("retry");
                return;
            }
            res.status(200).send("ok");
        }
        catch (error) {
            console.error("[emkan] فشل webhook:", (0, gatewayHttp_1.describeGatewayError)(error));
            res.status(500).send("error");
        }
    });
    // ==================== عودة المتصفّح من neoleap ====================
    //
    // البوابة تُرسل POST إلى responseURL بحقل trandata مشفّر، وتتوقّع في
    // بعض الإصدارات أن يردّ التاجر بجسم  REDIRECT=<url>  بدل تحويل 302.
    // ندعم الشكلين: نكتب REDIRECT= لطلبات POST، ونحوّل 302 لطلبات GET.
    const neoleapReturn = functions.https.onRequest(async (req, res) => {
        var _a;
        const storeId = parseStoreIdParam(req.query.store);
        const source = (req.method === "POST" ? req.body : req.query) || {};
        const trandata = asString(source.trandata);
        if (!storeId) {
            res.status(400).send("missing store");
            return;
        }
        let target = "/";
        try {
            const adapter = (0, gatewayRegistry_1.requireAdapter)("neoleap");
            const { creds, environment } = await (0, gatewayStore_1.loadGatewayCredentials)(storeId, adapter);
            const ctx = await (0, gatewayStore_1.buildGatewayContext)(storeId, environment);
            // المرجع الذي أرسلناه في رابط العودة: يكفي حين يعود العميل بلا trandata
            // (إلغاء/خطأ)، فتجد صفحة المتجر عمليتها.
            const queryRef = asString(req.query.ref);
            target = `${ctx.baseUrl}/payment/return/neoleap${queryRef ? `?ref=${encodeURIComponent(queryRef)}` : ""}`;
            if (trandata) {
                const { decodeNeoleapReturn } = await Promise.resolve().then(() => __importStar(require("./neoleapClient")));
                const payload = decodeNeoleapReturn(trandata, creds);
                const orderRef = asString(payload.trackId) ||
                    asString(payload.trackid) ||
                    asString(payload.udf1);
                if (orderRef) {
                    const snap = await (0, storePaths_1.pendingPaymentRef)(orderRef).get();
                    if (snap.exists && ((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.storeId) === storeId) {
                        await (0, paymentReconcile_1.reconcileGatewayPayment)(storeId, orderRef);
                    }
                    target = `${ctx.baseUrl}/payment/return/neoleap?ref=${encodeURIComponent(orderRef)}`;
                }
            }
        }
        catch (error) {
            console.error("[neoleap] فشل معالجة العودة:", (0, gatewayHttp_1.describeGatewayError)(error));
        }
        if (req.method === "POST") {
            // صيغة Tranportal: الجسم نفسه يحمل الوجهة.
            res.status(200).send(`REDIRECT=${target}`);
            return;
        }
        res.redirect(302, target);
    });
    // ==================== المسح الدوري ====================
    //
    // هذا هو الضمان، وليس الـ webhook: MIS Pay تُرسل مرة واحدة بلا إعادة
    // محاولة، و Madfu لا توثّق سياسة إعادة. أي دفعة نجحت وضاع إشعارها تُصالَح
    // هنا خلال خمس دقائق.
    const paymentReconcileSweep = functions.pubsub
        .schedule("every 5 minutes")
        .onRun(async () => {
        const cutoff = firestore_1.Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
        const snap = await (0, storePaths_1.pendingPaymentsCol)()
            .where("status", "==", "CREATED")
            .where("createdAt", ">", cutoff)
            .limit(200)
            .get();
        let reconciled = 0;
        let expired = 0;
        for (const doc of snap.docs) {
            const data = doc.data();
            const storeId = String(data.storeId || "");
            if (!storeId)
                continue;
            const expiresAt = data.expiresAt;
            if (expiresAt && expiresAt.toMillis() < Date.now()) {
                // منتهية الصلاحية، لكن نستعلم مرة أخيرة: قد يكون الدفع تمّ فعلاً.
                try {
                    const result = await (0, paymentReconcile_1.reconcileGatewayPayment)(storeId, doc.id);
                    if (result.state === "paid") {
                        reconciled += 1;
                        continue;
                    }
                }
                catch (error) {
                    console.error(`[sweep] ${doc.id}:`, (0, gatewayHttp_1.describeGatewayError)(error));
                }
                await (0, paymentReconcile_1.expirePendingPayment)(doc.id);
                expired += 1;
                continue;
            }
            try {
                const result = await (0, paymentReconcile_1.reconcileGatewayPayment)(storeId, doc.id);
                if (result.state === "paid")
                    reconciled += 1;
            }
            catch (error) {
                console.error(`[sweep] ${doc.id}:`, (0, gatewayHttp_1.describeGatewayError)(error));
            }
        }
        console.log(`[sweep] فُحصت ${snap.size} دفعة معلّقة: ${reconciled} مُصالَحة، ${expired} منتهية`);
        return null;
    });
    // ==================== صفحة دفع وهمية (المحاكي فقط) ====================
    // تحاكي صفحة المزوّد: زر "ادفع" يُعلّم العملية مدفوعة ثم يعيد العميل
    // إلى رابط العودة، تماماً كما تفعل بوابة حقيقية.
    const mockPayPage = functions.https.onRequest(async (req, res) => {
        const ref = asString(req.query.ref);
        const ret = asString(req.query.ret);
        const amount = asString(req.query.amount);
        if (req.method === "POST" || req.query.pay === "1") {
            const { markMockPaid } = await Promise.resolve().then(() => __importStar(require("./mockGateway")));
            await markMockPaid(ref);
            res.redirect(302, ret);
            return;
        }
        res.set("Content-Type", "text/html; charset=utf-8");
        res.status(200).send(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
       <title>بوابة دفع وهمية</title>
       <body style="font-family:system-ui;padding:3rem;text-align:center">
         <h1>بوابة دفع وهمية</h1>
         <p>المرجع: <code>${ref}</code></p>
         <p>المبلغ: <strong>${amount}</strong> ر.س</p>
         <p><a id="pay" href="?ref=${encodeURIComponent(ref)}&ret=${encodeURIComponent(ret)}&pay=1"
            style="display:inline-block;padding:1rem 2rem;background:#15803d;color:#fff;
            border-radius:8px;text-decoration:none">ادفع الآن</a></p>
         <p><a id="cancel" href="${ret}&outcome=cancel">إلغاء</a></p>
       </body></html>`);
    });
    return {
        mockPayPage,
        paymentGatewaySaveSettings,
        paymentGatewayTestConnection,
        paymentGatewayGetStatus,
        paymentGatewaySetEnabled,
        paymentGatewayCreateCheckout,
        paymentGatewayResolveReturn,
        mispayReturn,
        mispayWebhook,
        madfuWebhook,
        emkanWebhook,
        neoleapReturn,
        paymentReconcileSweep,
    };
}
//# sourceMappingURL=paymentGatewayApi.js.map