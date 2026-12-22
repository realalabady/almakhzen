"use strict";
/**
 * Paymob (KSA) — Unified Checkout عبر Intention API
 *
 * المرجع: docs/PAYMOB-INTEGRATION-GUIDE.md في مشروع halal (تكامل حيّ سابق
 * على حساب سعودي). الملاحظات المُعلَّمة بـ §x تشير إلى أقسام ذلك الدليل.
 *
 * التدفّق:
 *   1) POST /v1/intention/ بالمفتاح السرّي ← client_secret + intention_order_id
 *   2) نحوّل العميل إلى  ksa.checkout.paymob.com/?publicKey=…&clientSecret=…
 *   3) العودة إلى redirection_url لا يُوثَق بمعاملاتها — المصالحة تستعلم
 *      من الخادم (transaction_inquiry) بالرمز المؤقّت المأخوذ من API Key.
 *   4) لا webhook: المسح الدوري كل ٥ دقائق يلتقط من أغلق التبويب، ومن دفع
 *      بطريقة تقسيط لا تحترم redirection_url (§5.6).
 *
 * بيانات الاعتماد:
 *   secretKey       sk_test_… / sk_live_…   (سرّي — الخادم فقط)
 *   publicKey       pk_test_… / pk_live_…   (عام بالتصميم، يذهب في رابط الدفع §5.7)
 *   apiKey          JWT طويل                 (سرّي — للاستعلام فقط)
 *   integrationIds  "37591, 37590"           (معرّف لكل طريقة دفع في لوحة Paymob)
 *   tamaraIntegrationId  "37579"             (اختياري — خيار تمارا المستقلّ)
 *
 * تمارا لا تظهر في صفحة Paymob إلا إذا كانت المعرّف الوحيد في النيّة (§5.1)،
 * فتُعرض خياراً مستقلاً في متجرنا وتُرسل وحدها، وتُستبعد من قائمة البقية.
 *
 * الاسترداد: من لوحة Paymob فقط (§3.5) — لا refund() هنا عمداً.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymobAdapter = exports.toCents = void 0;
exports.parseIntegrationIds = parseIntegrationIds;
exports.splitName = splitName;
exports.toE164Saudi = toE164Saudi;
exports.keyMatchesEnvironment = keyMatchesEnvironment;
exports.mainIntegrationIds = mainIntegrationIds;
exports.paymentMethodsFor = paymentMethodsFor;
exports.validatePaymobCredentials = validatePaymobCredentials;
exports.mapPaymobState = mapPaymobState;
exports.paymobSubMethod = paymobSubMethod;
const gatewayHttp_1 = require("./gatewayHttp");
const gatewayTypes_1 = require("./gatewayTypes");
/** حساب سعودي: نفس المضيف للتجربة والإنتاج، والبادئة تحدّد الوضع (§3.1). */
const API_HOST = "https://ksa.paymob.com";
const CHECKOUT_HOST = "https://ksa.checkout.paymob.com";
/** صلاحية صفحة الدفع بالثواني — نفس مهلة pending_payments تقريباً. */
const INTENTION_EXPIRATION_SECONDS = 3600;
// ==================== مساعدات (مُصدَّرة للاختبار) ====================
/** ريال ← هللة. amount: 10 تعني ٠٫١٠ ريال لا ١٠ ريالات (§5.8). */
const toCents = (sar) => Math.round(sar * 100);
exports.toCents = toCents;
/**
 * "37591, 37590;37579" ← [37591, 37590, 37579]
 * الأرقام تُرسل أرقاماً، وأي اسم نصّي (Paymob يقبل الأسماء أيضاً) يبقى نصّاً.
 * التكرار يُحذف: معرّفان متطابقان = زرّان متطابقان في صفحة الدفع (§5.4).
 */
function parseIntegrationIds(raw) {
    const seen = new Set();
    const out = [];
    for (const token of (raw || "").split(/[\s,;]+/)) {
        const t = token.trim();
        if (!t || seen.has(t))
            continue;
        seen.add(t);
        out.push(/^\d+$/.test(t) ? Number(t) : t);
    }
    return out;
}
/** اسم كامل ← أول/أخير، كلٌّ ≤ ٥٠ حرفاً، ولا يكون أيٌّ منهما فارغاً. */
function splitName(fullName) {
    const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
    const first = (parts[0] || "Customer").slice(0, 50);
    const last = (parts.slice(1).join(" ") || first).slice(0, 50);
    return { first, last };
}
/**
 * جوال سعودي ← E.164. مزوّدو التقسيط يطابقون المشتري بالرقم، والرقم بلا
 * رمز الدولة يفشل في المطابقة بصمت (§5.3). خاص بـ Paymob: لا نغيّر
 * normalizeSaudiMobile المشتركة التي تُرجع 05xxxxxxxx.
 */
function toE164Saudi(mobile) {
    const d = (mobile || "").replace(/\D/g, "");
    if (!d)
        return "";
    if (d.startsWith("00966"))
        return `+${d.slice(2)}`;
    if (d.startsWith("966"))
        return `+${d}`;
    if (d.startsWith("0"))
        return `+966${d.slice(1)}`;
    if (d.startsWith("5") && d.length === 9)
        return `+966${d}`;
    return `+${d}`;
}
/**
 * هل بادئة المفتاح تطابق البيئة المختارة؟ مفتاح live في إعداد "تجربة"
 * يخصم من بطاقات حقيقية بصمت (§3.1). المفاتيح السعودية قد تحمل بادئة
 * إضافية (sau_pk_live_)، فنبحث عن _live_ / _test_ داخل النصّ.
 */
function keyMatchesEnvironment(key, environment) {
    const k = (key || "").trim();
    const isLive = /(^|_)live_/.test(k);
    const isTest = /(^|_)test_/.test(k);
    return environment === "production" ? isLive : isTest;
}
/** معرّفات صفحة الدفع العادية: القائمة كلها ما عدا معرّف تمارا المستقلّ. */
function mainIntegrationIds(creds) {
    const [tamara] = parseIntegrationIds(creds.tamaraIntegrationId);
    return parseIntegrationIds(creds.integrationIds).filter((id) => id !== tamara);
}
/** المعرّفات التي تُرسل لهذه العملية. */
function paymentMethodsFor(creds, subMethod) {
    if (subMethod !== "tamara")
        return mainIntegrationIds(creds);
    const ids = parseIntegrationIds(creds.tamaraIntegrationId);
    if (ids.length !== 1) {
        // ليست مشكلة مفاتيح: لا نُنزّل بوابة البطاقات بسببها.
        throw new gatewayTypes_1.GatewayDeclinedError("الدفع عبر تمارا غير متاح حالياً. اختر طريقة أخرى.");
    }
    return ids;
}
/** فحوص محلية قبل أي نداء شبكي. يُرجع رسالة عربية أو null. */
function validatePaymobCredentials(creds, environment) {
    const envLabel = environment === "production" ? "الإنتاج (live)" : "التجربة (test)";
    if (!keyMatchesEnvironment(creds.secretKey, environment)) {
        return `المفتاح السرّي لا يطابق بيئة ${envLabel}. تحقّق من البادئة sk_${environment === "production" ? "live" : "test"}_.`;
    }
    if (!keyMatchesEnvironment(creds.publicKey, environment)) {
        return `المفتاح العام لا يطابق بيئة ${envLabel}. تحقّق من البادئة pk_${environment === "production" ? "live" : "test"}_.`;
    }
    if (parseIntegrationIds(creds.integrationIds).length === 0) {
        return "أدخل معرّف تكامل (Integration ID) واحداً على الأقل.";
    }
    if (parseIntegrationIds(creds.tamaraIntegrationId).length > 1) {
        return "أدخل معرّفاً واحداً فقط في حقل تمارا.";
    }
    if (mainIntegrationIds(creds).length === 0) {
        return "معرّف تمارا هو الوحيد في قائمة المعرّفات. أضف معرّف البطاقة إلى القائمة، أو أفرغ حقل تمارا.";
    }
    return null;
}
/**
 * حالة عملية Paymob ← حالتنا. الترتيب مقصود: العملية المستردّة تحمل
 * success: true أيضاً، ففحص success أولاً خطأ (§3.4).
 */
function mapPaymobState(txn) {
    if (!txn || txn.id === undefined || txn.id === null)
        return "pending";
    if (txn.is_refunded === true || txn.is_refund === true)
        return "refunded";
    if (txn.is_voided === true || txn.is_void === true)
        return "cancelled";
    if (txn.pending === true)
        return "pending";
    if (txn.success === true)
        return "paid";
    return "failed";
}
/**
 * المزوّد الفعلي حين تكون Paymob وسيطاً (§5.9): مشترٍ دفع بتابي عبر
 * Paymob هو طلب تقسيط. يُرجع "tamara" / "tabby" فقط، وإلا undefined.
 */
function paymobSubMethod(txn) {
    if (!txn)
        return undefined;
    const source = (txn.source_data || {});
    const haystack = [source.type, source.sub_type, txn.payment_method]
        .filter((v) => typeof v === "string")
        .join(" ")
        .toLowerCase();
    if (haystack.includes("tamara"))
        return "tamara";
    if (haystack.includes("tabby"))
        return "tabby";
    return undefined;
}
// ==================== نداءات الشبكة ====================
const isAuthStatus = (error) => error instanceof gatewayHttp_1.GatewayHttpError && [401, 403].includes(error.status);
/** POST /api/auth/tokens — يتحقّق من API Key ويُرجع رمزاً مؤقّتاً. */
async function fetchAuthToken(creds) {
    try {
        const res = await (0, gatewayHttp_1.gatewayRequest)(`${API_HOST}/api/auth/tokens`, { gateway: "paymob", method: "POST", body: { api_key: creds.apiKey } });
        if (!(res === null || res === void 0 ? void 0 : res.token))
            throw new gatewayTypes_1.GatewayAuthError("Paymob لم تُرجع رمز مصادقة.");
        return res.token;
    }
    catch (error) {
        if (isAuthStatus(error)) {
            throw new gatewayTypes_1.GatewayAuthError("مفتاح الـ API في Paymob غير صحيح.");
        }
        throw error;
    }
}
/** POST /v1/intention/ بالمفتاح السرّي. */
async function createIntention(body, creds) {
    return (0, gatewayHttp_1.gatewayRequest)(`${API_HOST}/v1/intention/`, {
        gateway: "paymob",
        method: "POST",
        headers: { Authorization: `Token ${creds.secretKey}` },
        body,
    });
}
// ==================== المحوّل ====================
exports.paymobAdapter = {
    id: "paymob",
    // كلها مطلوبة: loadGatewayCredentials لا يحمّل إلا الحقول المطلوبة.
    requiredCredentials: [
        "secretKey",
        "publicKey",
        "apiKey",
        "integrationIds",
    ],
    optionalCredentials: ["tamaraIntegrationId"],
    subMethods: ["tamara"],
    validateCredentials: validatePaymobCredentials,
    isAuthError(error) {
        return error instanceof gatewayTypes_1.GatewayAuthError || isAuthStatus(error);
    },
    /**
     * اختبار حقيقي بنداءين بلا أثر جانبي (§4.2):
     *  1) /api/auth/tokens ← يتحقّق من API Key.
     *  2) /v1/intention/ بمعرّف تكامل مستحيل (0): ‎401/403 = المفتاح السرّي
     *     مرفوض، ‎400/404 = المفتاح قُبل ورُفض المعرّف فقط ← نجاح. لا تُنشأ
     *     أي نيّة دفع، فلا يظهر شيء في لوحة التاجر.
     */
    async testConnection(creds, ctx) {
        const localError = validatePaymobCredentials(creds, ctx.environment);
        if (localError)
            return { success: false, message: localError };
        try {
            await fetchAuthToken(creds);
        }
        catch (error) {
            return {
                success: false,
                message: exports.paymobAdapter.isAuthError(error)
                    ? "مفتاح الـ API في Paymob غير صحيح."
                    : "تعذّر الاتصال بـ Paymob للتحقّق من مفتاح الـ API.",
                detail: (0, gatewayHttp_1.describeGatewayError)(error),
            };
        }
        try {
            await createIntention({
                amount: 100,
                currency: "SAR",
                payment_methods: [0],
                billing_data: {
                    first_name: "Connection",
                    last_name: "Test",
                    email: "probe@example.com",
                    phone_number: "+966500000000",
                },
            }, creds);
            // نجاح غير متوقّع بمعرّف 0 — المفتاح سليم على أي حال.
        }
        catch (error) {
            if (isAuthStatus(error)) {
                return {
                    success: false,
                    message: "المفتاح السرّي (Secret Key) في Paymob غير صحيح.",
                    detail: (0, gatewayHttp_1.describeGatewayError)(error),
                };
            }
            const status = error instanceof gatewayHttp_1.GatewayHttpError ? error.status : 0;
            if (status !== 400 && status !== 404) {
                return {
                    success: false,
                    message: "تعذّر الاتصال بـ Paymob للتحقّق من المفتاح السرّي.",
                    detail: (0, gatewayHttp_1.describeGatewayError)(error),
                };
            }
        }
        const count = mainIntegrationIds(creds).length + (creds.tamaraIntegrationId ? 1 : 0);
        return {
            success: true,
            message: `تم الاتصال بـ Paymob بنجاح (${ctx.environment === "production" ? "الإنتاج" : "التجربة"}، ${count} طريقة دفع). ` +
                "افتح صفحة الدفع مرة للتأكد من ظهور كل الطرق.",
        };
    },
    async createCheckout(input, creds, ctx) {
        // حارس ثانٍ بعد اختبار الاتصال: لا نخصم أبداً بمفتاح من بيئة أخرى.
        const localError = validatePaymobCredentials(creds, ctx.environment);
        if (localError)
            throw new gatewayTypes_1.GatewayAuthError(localError);
        const { first, last } = splitName(input.customer.name);
        const city = input.address.city || "Riyadh";
        const res = await createIntention({
            amount: (0, exports.toCents)(input.amount),
            currency: input.currency || "SAR",
            payment_methods: paymentMethodsFor(creds, input.subMethod),
            billing_data: {
                first_name: first,
                last_name: last,
                email: input.customer.email,
                phone_number: toE164Saudi(input.customer.mobile),
                street: input.address.street || "NA",
                building: input.address.building || "NA",
                city,
                state: input.address.district || city,
                country: "SAU",
                apartment: "NA",
                floor: "NA",
            },
            // يعود في الاستعلام كـ merchant_order_id
            special_reference: input.orderRef,
            expiration: INTENTION_EXPIRATION_SECONDS,
            redirection_url: input.returnUrl,
            // items محذوفة عمداً: يجب أن تساوي amount بالهللة، والشحن والضريبة
            // وأي تقريب يُسقط الدفع كاملاً (§5.2).
        }, creds);
        const orderId = res === null || res === void 0 ? void 0 : res.intention_order_id;
        if (!(res === null || res === void 0 ? void 0 : res.client_secret) || orderId === undefined || orderId === null) {
            throw new Error("ردّ Paymob بلا client_secret أو intention_order_id");
        }
        const redirectUrl = `${CHECKOUT_HOST}/?publicKey=${encodeURIComponent(creds.publicKey)}` +
            `&clientSecret=${encodeURIComponent(res.client_secret)}`;
        return {
            redirectUrl,
            providerRef: String(orderId),
            // ما قبلته Paymob فعلاً — يفيد عند تشخيص طريقة لا تظهر (§6)
            raw: { intentionId: res.id, acceptedMethods: res.payment_methods },
        };
    },
    async getStatus(providerRef, creds) {
        const token = await fetchAuthToken(creds);
        const orderId = /^\d+$/.test(providerRef) ? Number(providerRef) : providerRef;
        let txn;
        try {
            txn = await (0, gatewayHttp_1.gatewayRequest)(`${API_HOST}/api/ecommerce/orders/transaction_inquiry`, {
                gateway: "paymob",
                method: "POST",
                body: { auth_token: token, order_id: orderId },
            });
        }
        catch (error) {
            // Paymob تُرجع 404 لنيّة لم يحاول أحد دفعها بعد — هذا انتظار لا خطأ.
            if (error instanceof gatewayHttp_1.GatewayHttpError && error.status === 404) {
                return { state: "pending", providerCode: "NOT_FOUND" };
            }
            if (isAuthStatus(error)) {
                throw new gatewayTypes_1.GatewayAuthError("رفضت Paymob رمز الاستعلام.");
            }
            throw error;
        }
        const state = mapPaymobState(txn);
        const cents = Number(txn === null || txn === void 0 ? void 0 : txn.amount_cents);
        const data = ((txn === null || txn === void 0 ? void 0 : txn.data) || {});
        const source = ((txn === null || txn === void 0 ? void 0 : txn.source_data) || {});
        return {
            state,
            providerCode: (txn === null || txn === void 0 ? void 0 : txn.txn_response_code) !== undefined
                ? String(txn.txn_response_code)
                : undefined,
            subMethod: paymobSubMethod(txn),
            amount: Number.isFinite(cents) ? cents / 100 : undefined,
            raw: {
                id: txn === null || txn === void 0 ? void 0 : txn.id,
                message: data.message,
                sourceType: source.type,
                sourceSubType: source.sub_type,
                pan: source.pan,
                paymentMethod: txn === null || txn === void 0 ? void 0 : txn.payment_method,
            },
        };
    },
};
//# sourceMappingURL=paymobClient.js.map