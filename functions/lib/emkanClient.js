"use strict";
/**
 * إمكان (Emkan) — BNPL عبر الـ API الرسمي
 *
 * المرجع: https://merchants.emkanfinance.com.sa/developer-tools ← BNPL APIs
 *
 *   GET  /retail/bnpl/partner-management/v1/{merchantId}/merchantConfig
 *   POST /retail/bnpl/bff/v1/order-create          ← orderId + paymentURL
 *   GET  /retail/bnpl/bff/v1/order-status/{orderId}?merchantId={merchantId}
 *
 * ما لا تذكره تلك الصفحة، ولذلك هو حقل في الإعدادات لا قيمة مُخمَّنة هنا:
 *  - مضيف الـ API ← apiBaseUrl.
 *  - قيم statusCode: الموثّق منها CREATED وحدها. القيمة التي تعني "مدفوع"
 *    تأتي من إمكان ← paidStatuses. أي حالة غير مُدرجة تبقى "معلّقة": طلب لا
 *    يُعلَّم مدفوعاً أبداً بناءً على تخمين.
 *  - المصادقة: لا ترويسة مصادقة موثّقة لـ BNPL. واجهات القسائم في الصفحة
 *    نفسها تستخدم Basic Auth، فيُدعم هنا اختيارياً.
 *  - رابط العودة والـ webhook: لا يوجد أيّ منهما في الطلب. المسح الدوري كل
 *    ٥ دقائق وصفحة /payment/return/emkan هما ما يؤكّد الدفع.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.emkanAdapter = void 0;
exports.parseEmkanBaseUrl = parseEmkanBaseUrl;
exports.parseStatusList = parseStatusList;
exports.mapEmkanState = mapEmkanState;
exports.validateEmkanCredentials = validateEmkanCredentials;
const crypto_1 = require("crypto");
const gatewayHttp_1 = require("./gatewayHttp");
const gatewayTypes_1 = require("./gatewayTypes");
/** حدّا المبلغ كما في رمزي الخطأ 2001 و 2002. */
const MIN_AMOUNT_SAR = 400;
const MAX_AMOUNT_SAR = 20000;
const EMKAN_DOMAIN = "emkanfinance.com.sa";
/** الحالة الوحيدة الموثّقة: طلب أُنشئ ولم يُدفع. */
const CREATED_STATUS = "CREATED";
// ==================== مساعدات (مُصدَّرة للاختبار) ====================
const isEmkanHost = (hostname) => hostname === EMKAN_DOMAIN || hostname.endsWith(`.${EMKAN_DOMAIN}`);
/**
 * مضيف الـ API من الإعدادات. مقصور على نطاق إمكان: الخادم يرسل إليه بيانات
 * الدخول وجوال العميل، فلا يصحّ أن يوجّهه خطأ مطبعي إلى جهة أخرى.
 */
function parseEmkanBaseUrl(raw) {
    try {
        const url = new URL((raw || "").trim());
        if (url.protocol !== "https:" || !isEmkanHost(url.hostname))
            return null;
        if (url.username || url.password || url.search || url.hash)
            return null;
        return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
    }
    catch (_a) {
        return null;
    }
}
/** "paid, Completed" ← ["PAID", "COMPLETED"] */
function parseStatusList(raw) {
    return [
        ...new Set((raw || "")
            .split(/[\s,،;]+/)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)),
    ];
}
function mapEmkanState(statusCode, creds) {
    const code = (statusCode || "").trim().toUpperCase();
    if (!code || code === CREATED_STATUS)
        return "pending";
    if (parseStatusList(creds.paidStatuses).includes(code))
        return "paid";
    if (parseStatusList(creds.failedStatuses).includes(code))
        return "failed";
    return "pending";
}
/** فحوص محلية قبل أي نداء شبكي. يُرجع رسالة عربية أو null. */
function validateEmkanCredentials(creds, environment) {
    const baseUrl = parseEmkanBaseUrl(creds.apiBaseUrl);
    if (!baseUrl) {
        return `رابط الـ API يجب أن يبدأ بـ https:// ويكون على نطاق ${EMKAN_DOMAIN}.`;
    }
    const isTestHost = /(^|[.-])(sit|uat|test|sandbox|stg|staging)([.-]|$)/i.test(new URL(baseUrl).hostname);
    if (environment === "production" && isTestHost) {
        return "رابط الـ API يخصّ بيئة التجربة بينما البيئة المختارة هي الإنتاج.";
    }
    const paid = parseStatusList(creds.paidStatuses);
    if (paid.length === 0) {
        return "أدخل رمز الحالة الذي يعني \"مدفوع\" كما زوّدتك به إمكان.";
    }
    if (paid.includes(CREATED_STATUS)) {
        return "الحالة CREATED تعني أن الطلب أُنشئ ولم يُدفع، فلا تصلح رمزاً للدفع.";
    }
    if (parseStatusList(creds.failedStatuses).some((s) => paid.includes(s))) {
        return "رمز حالة واحد مُدرج في قائمتي \"مدفوع\" و\"فاشل\" معاً.";
    }
    // كلمة مرور محفوظة بلا مستخدم مقبولة: تفريغ المستخدم هو ما يوقف Basic Auth.
    if (creds.username && !creds.password) {
        return "أدخل كلمة مرور الـ API مع اسم المستخدم، أو أفرغ اسم المستخدم.";
    }
    return null;
}
/** آخر أربعة أرقام من رمز الخطأ: الوثائق تذكر 2003 والناجح I000000. */
const emkanErrorCode = (error) => {
    var _a, _b;
    if (!(error instanceof gatewayHttp_1.GatewayHttpError))
        return "";
    const code = (_a = error.body) === null || _a === void 0 ? void 0 : _a.code;
    return ((_b = /(\d{4})$/.exec(String(code !== null && code !== void 0 ? code : ""))) === null || _b === void 0 ? void 0 : _b[1]) || "";
};
const emkanDescription = (body) => {
    const text = body === null || body === void 0 ? void 0 : body.description;
    return typeof text === "string" ? text.trim().slice(0, 300) : "";
};
async function emkanRequest(path, creds, options) {
    var _a, _b;
    const baseUrl = parseEmkanBaseUrl(creds.apiBaseUrl);
    if (!baseUrl)
        throw new gatewayTypes_1.GatewayAuthError("رابط الـ API لإمكان غير صالح.");
    const headers = {
        channel: "BNPL",
        language: "AR",
        "caller-reference-number": options.callerRef,
    };
    if (creds.username && creds.password) {
        const basic = Buffer.from(`${creds.username}:${creds.password}`).toString("base64");
        headers.Authorization = `Basic ${basic}`;
    }
    let res;
    try {
        res = await (0, gatewayHttp_1.gatewayRequest)(`${baseUrl}${path}`, {
            gateway: "emkan",
            method: options.method || "GET",
            headers,
            body: options.body,
        });
    }
    catch (error) {
        if (error instanceof gatewayHttp_1.GatewayHttpError) {
            if (error.status === 401 || error.status === 403) {
                throw new gatewayTypes_1.GatewayAuthError(`رفضت إمكان الاتصال (${error.status}). تحقّق من بيانات الدخول، ` +
                    "واسأل إمكان إن كان عنوان IP الخادم يحتاج إلى إضافة.");
            }
            switch (emkanErrorCode(error)) {
                case "2001":
                case "2002":
                    throw new gatewayTypes_1.GatewayDeclinedError(emkanDescription(error.body) || "المبلغ خارج الحدود المسموحة في إمكان.");
                case "2003":
                    throw new gatewayTypes_1.GatewayAuthError("رقم التاجر غير موجود لدى إمكان.");
            }
            const description = emkanDescription(error.body);
            if (description)
                throw new Error(`إمكان: ${description}`);
        }
        throw error;
    }
    if (!res || typeof res !== "object") {
        throw new Error("ردّ إمكان ليس JSON — تحقّق من رابط الـ API.");
    }
    // الرموز الناجحة تبدأ بـ I (مثل I000000)
    if (!/^I/i.test(String((_a = res.code) !== null && _a !== void 0 ? _a : ""))) {
        throw new Error(`إمكان: ${emkanDescription(res) || "ردّ غير متوقّع"} (${(_b = res.code) !== null && _b !== void 0 ? _b : "بلا رمز"})`);
    }
    return res;
}
// ==================== المحوّل ====================
exports.emkanAdapter = {
    id: "emkan",
    requiredCredentials: ["merchantId", "apiBaseUrl", "paidStatuses"],
    optionalCredentials: ["failedStatuses", "username", "password"],
    minAmountSAR: MIN_AMOUNT_SAR,
    maxAmountSAR: MAX_AMOUNT_SAR,
    validateCredentials: validateEmkanCredentials,
    isAuthError(error) {
        return error instanceof gatewayTypes_1.GatewayAuthError;
    },
    /** merchantConfig نداء قراءة حقيقي: يُثبت المضيف والدخول ورقم التاجر معاً. */
    async testConnection(creds, ctx) {
        const localError = validateEmkanCredentials(creds, ctx.environment);
        if (localError)
            return { success: false, message: localError };
        let config;
        try {
            config = await emkanRequest(`/retail/bnpl/partner-management/v1/${encodeURIComponent(creds.merchantId)}/merchantConfig`, creds, { callerRef: (0, crypto_1.randomUUID)() });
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
        const localError = validateEmkanCredentials(creds, ctx.environment);
        if (localError)
            throw new gatewayTypes_1.GatewayAuthError(localError);
        const res = await emkanRequest("/retail/bnpl/bff/v1/order-create", creds, {
            method: "POST",
            // إعادة استخدام المرجع تُرجع الردّ نفسه: طلبنا الواحد ⇒ طلب إمكان واحد
            callerRef: input.orderRef,
            body: {
                orderId: input.orderRef,
                merchantId: creds.merchantId,
                billAmount: Math.round(input.amount * 100) / 100,
                mobile: input.customer.mobile,
                orderItems: input.items.map((item, index) => ({
                    itemPrice: item.unitPrice,
                    quantity: item.quantity,
                    // رقم مطلوب في الوثائق، ومعرّفات منتجاتنا نصّية
                    orderId: index + 1,
                })),
            },
        });
        if (!res.orderId || !res.paymentURL) {
            throw new Error("ردّ إمكان بلا orderId أو paymentURL");
        }
        const paymentUrl = new URL(res.paymentURL);
        if (paymentUrl.protocol !== "https:" || !isEmkanHost(paymentUrl.hostname)) {
            throw new Error(`رابط دفع غير متوقّع من إمكان: ${paymentUrl.hostname}`);
        }
        return { redirectUrl: paymentUrl.toString(), providerRef: res.orderId };
    },
    async getStatus(providerRef, creds) {
        const res = await emkanRequest(`/retail/bnpl/bff/v1/order-status/${encodeURIComponent(providerRef)}?merchantId=${encodeURIComponent(creds.merchantId)}`, creds, 
        // مرجع جديد في كل استعلام: المكرّر قد يُرجع ردّاً قديماً محفوظاً
        { callerRef: (0, crypto_1.randomUUID)() });
        if (res.orderCode &&
            res.orderCode.toLowerCase() !== providerRef.toLowerCase()) {
            throw new Error("إمكان أرجعت حالة طلب مختلف عن المطلوب.");
        }
        const state = mapEmkanState(res.statusCode, creds);
        const code = (res.statusCode || "").trim().toUpperCase();
        if (state === "pending" && code && code !== CREATED_STATUS) {
            console.warn(`[emkan] حالة غير مُدرجة في الإعدادات: ${code} (${providerRef}) — بقي الطلب معلّقاً`);
        }
        // لا amount: الردّ لا يحمل إجمالي الفاتورة. المبلغ ثبّته الخادم عند
        // الإنشاء، والاستعلام برقم طلب إمكان نفسه.
        // ولا raw: الردّ يحمل الهوية الوطنية للعميل، فلا تُنقل إلى خارج هنا.
        return { state, providerCode: res.statusCode || undefined };
    },
};
//# sourceMappingURL=emkanClient.js.map