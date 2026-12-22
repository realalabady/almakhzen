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

import { randomUUID } from "crypto";

import {
  GatewayHttpError,
  describeGatewayError,
  gatewayRequest,
} from "./gatewayHttp";
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  GatewayAdapter,
  GatewayContext,
  GatewayCredentials,
  GatewayPaymentState,
  GatewayStatusResult,
  TestConnectionResult,
} from "./gatewayTypes";
import { GatewayAuthError, GatewayDeclinedError } from "./gatewayTypes";

/** حدّا المبلغ كما في رمزي الخطأ 2001 و 2002. */
const MIN_AMOUNT_SAR = 400;
const MAX_AMOUNT_SAR = 20000;

const EMKAN_DOMAIN = "emkanfinance.com.sa";

/** الحالة الوحيدة الموثّقة: طلب أُنشئ ولم يُدفع. */
const CREATED_STATUS = "CREATED";

// ==================== مساعدات (مُصدَّرة للاختبار) ====================

const isEmkanHost = (hostname: string): boolean =>
  hostname === EMKAN_DOMAIN || hostname.endsWith(`.${EMKAN_DOMAIN}`);

/**
 * مضيف الـ API من الإعدادات. مقصور على نطاق إمكان: الخادم يرسل إليه بيانات
 * الدخول وجوال العميل، فلا يصحّ أن يوجّهه خطأ مطبعي إلى جهة أخرى.
 */
export function parseEmkanBaseUrl(raw: string | undefined): string | null {
  try {
    const url = new URL((raw || "").trim());
    if (url.protocol !== "https:" || !isEmkanHost(url.hostname)) return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** "paid, Completed" ← ["PAID", "COMPLETED"] */
export function parseStatusList(raw: string | undefined): string[] {
  return [
    ...new Set(
      (raw || "")
        .split(/[\s,،;]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
}

export function mapEmkanState(
  statusCode: string | undefined,
  creds: GatewayCredentials,
): GatewayPaymentState {
  const code = (statusCode || "").trim().toUpperCase();
  if (!code || code === CREATED_STATUS) return "pending";
  if (parseStatusList(creds.paidStatuses).includes(code)) return "paid";
  if (parseStatusList(creds.failedStatuses).includes(code)) return "failed";
  return "pending";
}

/** فحوص محلية قبل أي نداء شبكي. يُرجع رسالة عربية أو null. */
export function validateEmkanCredentials(
  creds: GatewayCredentials,
  environment: GatewayContext["environment"],
): string | null {
  const baseUrl = parseEmkanBaseUrl(creds.apiBaseUrl);
  if (!baseUrl) {
    return `رابط الـ API يجب أن يبدأ بـ https:// ويكون على نطاق ${EMKAN_DOMAIN}.`;
  }
  const isTestHost = /(^|[.-])(sit|uat|test|sandbox|stg|staging)([.-]|$)/i.test(
    new URL(baseUrl).hostname,
  );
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

// ==================== نداءات الشبكة ====================

interface EmkanEnvelope {
  code?: string | number;
  description?: string;
}

/** آخر أربعة أرقام من رمز الخطأ: الوثائق تذكر 2003 والناجح I000000. */
const emkanErrorCode = (error: unknown): string => {
  if (!(error instanceof GatewayHttpError)) return "";
  const code = (error.body as EmkanEnvelope | null)?.code;
  return /(\d{4})$/.exec(String(code ?? ""))?.[1] || "";
};

const emkanDescription = (body: unknown): string => {
  const text = (body as EmkanEnvelope | null)?.description;
  return typeof text === "string" ? text.trim().slice(0, 300) : "";
};

async function emkanRequest<T extends EmkanEnvelope>(
  path: string,
  creds: GatewayCredentials,
  options: { method?: "GET" | "POST"; body?: unknown; callerRef: string },
): Promise<T> {
  const baseUrl = parseEmkanBaseUrl(creds.apiBaseUrl);
  if (!baseUrl) throw new GatewayAuthError("رابط الـ API لإمكان غير صالح.");

  const headers: Record<string, string> = {
    channel: "BNPL",
    language: "AR",
    "caller-reference-number": options.callerRef,
  };
  if (creds.username && creds.password) {
    const basic = Buffer.from(`${creds.username}:${creds.password}`).toString(
      "base64",
    );
    headers.Authorization = `Basic ${basic}`;
  }

  let res: T;
  try {
    res = await gatewayRequest<T>(`${baseUrl}${path}`, {
      gateway: "emkan",
      method: options.method || "GET",
      headers,
      body: options.body,
    });
  } catch (error) {
    if (error instanceof GatewayHttpError) {
      if (error.status === 401 || error.status === 403) {
        throw new GatewayAuthError(
          `رفضت إمكان الاتصال (${error.status}). تحقّق من بيانات الدخول، ` +
            "واسأل إمكان إن كان عنوان IP الخادم يحتاج إلى إضافة.",
        );
      }
      switch (emkanErrorCode(error)) {
        case "2001":
        case "2002":
          throw new GatewayDeclinedError(
            emkanDescription(error.body) || "المبلغ خارج الحدود المسموحة في إمكان.",
          );
        case "2003":
          throw new GatewayAuthError("رقم التاجر غير موجود لدى إمكان.");
      }
      const description = emkanDescription(error.body);
      if (description) throw new Error(`إمكان: ${description}`);
    }
    throw error;
  }

  if (!res || typeof res !== "object") {
    throw new Error("ردّ إمكان ليس JSON — تحقّق من رابط الـ API.");
  }
  // الرموز الناجحة تبدأ بـ I (مثل I000000)
  if (!/^I/i.test(String(res.code ?? ""))) {
    throw new Error(
      `إمكان: ${emkanDescription(res) || "ردّ غير متوقّع"} (${res.code ?? "بلا رمز"})`,
    );
  }
  return res;
}

interface MerchantConfigResponse extends EmkanEnvelope {
  orderUpperLimit?: number;
  orderLowerLimit?: number;
  serviceStatus?: string | null;
}

interface OrderCreateResponse extends EmkanEnvelope {
  orderId?: string;
  paymentURL?: string;
}

interface OrderStatusResponse extends EmkanEnvelope {
  orderCode?: string;
  statusCode?: string;
}

// ==================== المحوّل ====================

export const emkanAdapter: GatewayAdapter = {
  id: "emkan",
  requiredCredentials: ["merchantId", "apiBaseUrl", "paidStatuses"] as const,
  optionalCredentials: ["failedStatuses", "username", "password"] as const,
  minAmountSAR: MIN_AMOUNT_SAR,
  maxAmountSAR: MAX_AMOUNT_SAR,

  validateCredentials: validateEmkanCredentials,

  isAuthError(error: unknown): boolean {
    return error instanceof GatewayAuthError;
  },

  /** merchantConfig نداء قراءة حقيقي: يُثبت المضيف والدخول ورقم التاجر معاً. */
  async testConnection(creds, ctx): Promise<TestConnectionResult> {
    const localError = validateEmkanCredentials(creds, ctx.environment);
    if (localError) return { success: false, message: localError };

    let config: MerchantConfigResponse;
    try {
      config = await emkanRequest<MerchantConfigResponse>(
        `/retail/bnpl/partner-management/v1/${encodeURIComponent(
          creds.merchantId,
        )}/merchantConfig`,
        creds,
        { callerRef: randomUUID() },
      );
    } catch (error) {
      const detail = describeGatewayError(error);
      return {
        success: false,
        message: emkanAdapter.isAuthError(error)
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

    const limits =
      config.orderLowerLimit !== undefined && config.orderUpperLimit !== undefined
        ? ` حدود الطلب في حسابك: ${config.orderLowerLimit} – ${config.orderUpperLimit} ر.س.`
        : "";
    return { success: true, message: `تم الاتصال بإمكان بنجاح.${limits}` };
  },

  async createCheckout(
    input: CreateCheckoutInput,
    creds,
    ctx,
  ): Promise<CreateCheckoutResult> {
    const localError = validateEmkanCredentials(creds, ctx.environment);
    if (localError) throw new GatewayAuthError(localError);

    const res = await emkanRequest<OrderCreateResponse>(
      "/retail/bnpl/bff/v1/order-create",
      creds,
      {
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
      },
    );

    if (!res.orderId || !res.paymentURL) {
      throw new Error("ردّ إمكان بلا orderId أو paymentURL");
    }
    const paymentUrl = new URL(res.paymentURL);
    if (paymentUrl.protocol !== "https:" || !isEmkanHost(paymentUrl.hostname)) {
      throw new Error(`رابط دفع غير متوقّع من إمكان: ${paymentUrl.hostname}`);
    }

    return { redirectUrl: paymentUrl.toString(), providerRef: res.orderId };
  },

  async getStatus(providerRef, creds): Promise<GatewayStatusResult> {
    const res = await emkanRequest<OrderStatusResponse>(
      `/retail/bnpl/bff/v1/order-status/${encodeURIComponent(
        providerRef,
      )}?merchantId=${encodeURIComponent(creds.merchantId)}`,
      creds,
      // مرجع جديد في كل استعلام: المكرّر قد يُرجع ردّاً قديماً محفوظاً
      { callerRef: randomUUID() },
    );

    if (
      res.orderCode &&
      res.orderCode.toLowerCase() !== providerRef.toLowerCase()
    ) {
      throw new Error("إمكان أرجعت حالة طلب مختلف عن المطلوب.");
    }

    const state = mapEmkanState(res.statusCode, creds);
    const code = (res.statusCode || "").trim().toUpperCase();
    if (state === "pending" && code && code !== CREATED_STATUS) {
      console.warn(
        `[emkan] حالة غير مُدرجة في الإعدادات: ${code} (${providerRef}) — بقي الطلب معلّقاً`,
      );
    }

    // لا amount: الردّ لا يحمل إجمالي الفاتورة. المبلغ ثبّته الخادم عند
    // الإنشاء، والاستعلام برقم طلب إمكان نفسه.
    // ولا raw: الردّ يحمل الهوية الوطنية للعميل، فلا تُنقل إلى خارج هنا.
    return { state, providerCode: res.statusCode || undefined };
  },
};
