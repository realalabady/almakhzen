"use strict";
/**
 * إمكان (Emkan) — BNPL عبر الـ API الرسمي
 *
 * المرجع: "Emkan BNPL – Merchant Integration Guide" الإصدار 1.6 (أغسطس 2026)
 *
 *   GET  /bnpl/partner-management/v1/{merchantId}/merchantConfig
 *   POST /bnpl/bff/v1/order-create          ← orderId + paymentURL
 *   GET  /bnpl/bff/v1/order-status/{orderId}?merchantId={merchantId}
 *
 * - المصادقة Basic: ‏API Key هو المستخدم و API Secret كلمة المرور.
 * - إشعار إمكان (callbackUrl) غير موقّع، فلا يُعتمد عليه: يُطلق المصالحة فقط،
 *   والحالة تُقرأ من order-status. المسح الدوري يغطّي الإشعار الضائع.
 * - الاسترداد والإلغاء من بوابة تجّار إمكان، غير منفَّذين هنا.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.emkanAdapter = void 0;
exports.mapEmkanState = mapEmkanState;
exports.toEmkanMobile = toEmkanMobile;
exports.parseEmkanPaymentUrl = parseEmkanPaymentUrl;
const crypto_1 = require("crypto");
const gatewayHttp_1 = require("./gatewayHttp");
const gatewayTypes_1 = require("./gatewayTypes");
/** حدّا المبلغ كما في رمزي الخطأ BNPLO-2001 و BNPLO-2002. */
const MIN_AMOUNT_SAR = 400;
const MAX_AMOUNT_SAR = 20000;
const EMKAN_DOMAIN = "emkanfinance.com.sa";
/** المضيف والبادئة يختلفان معاً بين البيئتين (القسمان 5.1 و 5.3). */
const EMKAN_BASE_URL = {
    production: `https://gw-pub.${EMKAN_DOMAIN}/retail`,
    sandbox: `https://uat-gw-pub.${EMKAN_DOMAIN}/retail-uat`,
};
/** اسم دالة الإشعار كما تُصدَّر في almakhzen.ts. */
const EMKAN_WEBHOOK_FUNCTION = "almakhzenEmkanWebhook";
/**
 * صلاحية طلب إمكان. الافتراضي لديهم ١٠ دقائق، وهو قصير على عميل جديد يمرّ
 * بنفاذ والمكالمة الآلية. ويبقى أقلّ من صلاحية pending_payments (ساعتان).
 */
const ORDER_EXPIRY_MINUTES = 30;
/** حالات الطلب (صفحة ٢٢). COMPLETED وحدها تعني أن الدفعة الأولى دُفعت. */
const EMKAN_STATES = {
    CREATED: "pending",
    INITIATED: "pending",
    PENDING_IVR: "pending",
    ACCEPTED_IVR: "pending",
    COMPLETED: "paid",
    CANCELED: "cancelled",
    REJECTED_IVR: "failed",
    // موثّقة كحدث إشعار، وقد تظهر حالةً أيضاً
    EXPIRED: "failed",
};
// ==================== مساعدات (مُصدَّرة للاختبار) ====================
const isEmkanHost = (hostname) => hostname === EMKAN_DOMAIN || hostname.endsWith(`.${EMKAN_DOMAIN}`);
const normalizeCode = (statusCode) => (statusCode || "").trim().toUpperCase();
/** حالة غير معروفة تبقى "معلّقة": لا يُعلَّم طلب مدفوعاً بناءً على تخمين. */
function mapEmkanState(statusCode) {
    var _a;
    return (_a = EMKAN_STATES[normalizeCode(statusCode)]) !== null && _a !== void 0 ? _a : "pending";
}
/** "05XXXXXXXX" ← "9665XXXXXXXX" كما في جدول حقول الطلب، أو null. */
function toEmkanMobile(mobile) {
    return /^05\d{8}$/.test(mobile) ? `966${mobile.slice(1)}` : null;
}
/** رابط الدفع يصل في الوثائق بـ https:// وبدونها. مقصور على نطاق إمكان. */
function parseEmkanPaymentUrl(raw) {
    const text = raw.trim();
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" || !isEmkanHost(url.hostname)) {
        throw new Error(`رابط دفع غير متوقّع من إمكان: ${url.hostname}`);
    }
    return url.toString();
}
/** آخر أربعة أرقام من رمز الخطأ، مثل BNPLO-2003. */
const emkanErrorCode = (error) => {
    var _a, _b;
    if (!(error instanceof gatewayHttp_1.GatewayHttpError))
        return "";
    const code = (_a = error.body) === null || _a === void 0 ? void 0 : _a.code;
    return ((_b = /(\d{4})$/.exec(String(code !== null && code !== void 0 ? code : ""))) === null || _b === void 0 ? void 0 : _b[1]) || "";
};
const emkanDescription = (body) => {
    var _a;
    const envelope = body;
    const text = (_a = envelope === null || envelope === void 0 ? void 0 : envelope.description) !== null && _a !== void 0 ? _a : envelope === null || envelope === void 0 ? void 0 : envelope.moreInformation;
    return typeof text === "string" ? text.trim().slice(0, 300) : "";
};
async function emkanRequest(path, creds, environment, options) {
    var _a, _b;
    const basic = Buffer.from(`${creds.username}:${creds.password}`).toString("base64");
    const headers = {
        Authorization: `Basic ${basic}`,
        channel: "BNPL",
        language: "AR",
        "caller-reference-number": options.callerRef,
        ...options.headers,
    };
    let res;
    try {
        res = await (0, gatewayHttp_1.gatewayRequest)(`${EMKAN_BASE_URL[environment]}${path}`, {
            gateway: "emkan",
            method: options.method || "GET",
            headers,
            body: options.body,
        });
    }
    catch (error) {
        if (error instanceof gatewayHttp_1.GatewayHttpError) {
            if (error.status === 401) {
                throw new gatewayTypes_1.GatewayAuthError("رفضت إمكان بيانات الدخول (401). تحقّق من API Key و API Secret، " +
                    "ومن أن البيئة المختارة هي بيئتهما.");
            }
            if (error.status === 403) {
                throw new gatewayTypes_1.GatewayAuthError("حجبت إمكان الاتصال (403). اطلب منهم السماح لخادم المتجر " +
                    "(IP whitelisting).");
            }
            switch (emkanErrorCode(error)) {
                case "2001":
                case "2002":
                    throw new gatewayTypes_1.GatewayDeclinedError(emkanDescription(error.body) || "المبلغ خارج الحدود المسموحة في إمكان.");
                case "2003":
                    throw new gatewayTypes_1.GatewayAuthError("رقم التاجر غير موجود لدى إمكان.");
                case "2004":
                    throw new gatewayTypes_1.GatewayAuthError("بيانات الدخول غير صحيحة أو المتجر غير مسجّل لدى إمكان.");
            }
            const description = emkanDescription(error.body);
            if (description)
                throw new Error(`إمكان: ${description}`);
        }
        throw error;
    }
    if (!res || typeof res !== "object") {
        throw new Error("ردّ إمكان ليس JSON.");
    }
    // الرموز الناجحة تبدأ بـ I (مثل I000000)
    if (!/^I/i.test(String((_a = res.code) !== null && _a !== void 0 ? _a : ""))) {
        throw new Error(`إمكان: ${emkanDescription(res) || "ردّ غير متوقّع"} (${(_b = res.code) !== null && _b !== void 0 ? _b : "بلا رمز"})`);
    }
    return res;
}
/** نداء قراءة: يُثبت الدخول ورقم التاجر معاً، ويحمل رمز التاجر. */
const fetchMerchantConfig = (creds, environment) => emkanRequest(`/bnpl/partner-management/v1/${encodeURIComponent(creds.merchantId)}/merchantConfig`, creds, environment, { callerRef: (0, crypto_1.randomUUID)() });
// ==================== المحوّل ====================
exports.emkanAdapter = {
    id: "emkan",
    requiredCredentials: ["merchantId", "username", "password"],
    minAmountSAR: MIN_AMOUNT_SAR,
    maxAmountSAR: MAX_AMOUNT_SAR,
    isAuthError(error) {
        return error instanceof gatewayTypes_1.GatewayAuthError;
    },
    async testConnection(creds, ctx) {
        let config;
        try {
            config = await fetchMerchantConfig(creds, ctx.environment);
        }
        catch (error) {
            const detail = (0, gatewayHttp_1.describeGatewayError)(error);
            return {
                success: false,
                message: exports.emkanAdapter.isAuthError(error)
                    ? detail
                    : `تعذّر الاتصال بإمكان: ${detail}`,
                detail,
            };
        }
        // serviceStatus قابل لأن يكون فارغاً حسب الوثائق
        if (config.serviceStatus && config.serviceStatus.toUpperCase() !== "ACTIVE") {
            return {
                success: false,
                message: `حساب التاجر لدى إمكان غير مفعّل (${config.serviceStatus}).`,
            };
        }
        const limits = config.orderLowerLimit !== undefined && config.orderUpperLimit !== undefined
            ? ` حدود الطلب في حسابك: ${config.orderLowerLimit} – ${config.orderUpperLimit} ر.س.`
            : "";
        return { success: true, message: `تم الاتصال بإمكان بنجاح.${limits}` };
    },
    async createCheckout(input, creds, ctx) {
        const mobileNumber = toEmkanMobile(input.customer.mobile);
        if (!mobileNumber) {
            throw new gatewayTypes_1.GatewayDeclinedError("إمكان تتطلب رقم جوال سعودي يبدأ بـ 05. صحّح الرقم أو اختر طريقة أخرى.");
        }
        // رمز التاجر ترويسة إلزامية هنا (الجدول 5)، بخلاف بقية النداءات. يُقرأ من
        // إمكان نفسها بدل أن يُطلب من الأدمن حقلاً رابعاً.
        const { merchantCode: rawCode } = await fetchMerchantConfig(creds, ctx.environment);
        const merchantCode = String(rawCode !== null && rawCode !== void 0 ? rawCode : "").trim();
        if (!merchantCode) {
            throw new Error("إمكان لم تُرجع رمز التاجر (merchantCode) لهذا الحساب.");
        }
        const res = await emkanRequest("/bnpl/bff/v1/order-create", creds, ctx.environment, {
            method: "POST",
            // إعادة استخدام المرجع تُرجع الردّ نفسه: طلبنا الواحد ⇒ طلب إمكان واحد
            callerRef: input.orderRef,
            headers: {
                MERCHANT_CODE: merchantCode,
                "origin-source-channel": merchantCode,
            },
            body: {
                orderId: input.orderRef,
                merchantId: creds.merchantId,
                billAmount: Math.round(input.amount * 100) / 100,
                mobileNumber,
                successRedirectionUrl: input.returnUrl,
                failureRedirectionUrl: input.failureUrl,
                ...(ctx.functionsBaseUrl
                    ? { callbackUrl: `${ctx.functionsBaseUrl}/${EMKAN_WEBHOOK_FUNCTION}` }
                    : {}),
                expiresInMinutes: ORDER_EXPIRY_MINUTES,
                orderItems: input.items.map((item, index) => ({
                    itemPrice: item.unitPrice,
                    quantity: item.quantity,
                    itemName: item.name,
                    // رقم في الوثائق، ومعرّفات منتجاتنا نصّية
                    orderId: index + 1,
                })),
            },
        });
        if (!res.orderId || !res.paymentURL) {
            throw new Error("ردّ إمكان بلا orderId أو paymentURL");
        }
        return {
            redirectUrl: parseEmkanPaymentUrl(res.paymentURL),
            providerRef: res.orderId,
        };
    },
    async getStatus(providerRef, creds, ctx) {
        const res = await emkanRequest(`/bnpl/bff/v1/order-status/${encodeURIComponent(providerRef)}?merchantId=${encodeURIComponent(creds.merchantId)}`, creds, ctx.environment, 
        // مرجع جديد في كل استعلام: المكرّر قد يُرجع ردّاً قديماً محفوظاً
        { callerRef: (0, crypto_1.randomUUID)() });
        if (res.orderCode &&
            res.orderCode.toLowerCase() !== providerRef.toLowerCase()) {
            throw new Error("إمكان أرجعت حالة طلب مختلف عن المطلوب.");
        }
        const code = normalizeCode(res.statusCode);
        if (!(code in EMKAN_STATES)) {
            console.warn(`[emkan] حالة غير موثّقة: ${code} (${providerRef}) — بقي الطلب معلّقاً`);
        }
        // لا amount: الردّ لا يحمل إجمالي الفاتورة. المبلغ ثبّته الخادم عند
        // الإنشاء، والاستعلام برقم طلب إمكان نفسه.
        // ولا raw: الردّ يحمل الهوية الوطنية للعميل، فلا تُنقل إلى خارج هنا.
        return { state: mapEmkanState(code), providerCode: code || undefined };
    },
};
//# sourceMappingURL=emkanClient.js.map