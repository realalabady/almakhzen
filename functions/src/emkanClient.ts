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

/** حدّا المبلغ كما في رمزي الخطأ BNPLO-2001 و BNPLO-2002. */
const MIN_AMOUNT_SAR = 400;
const MAX_AMOUNT_SAR = 20000;

const EMKAN_DOMAIN = "emkanfinance.com.sa";

/** المضيف والبادئة يختلفان معاً بين البيئتين (القسمان 5.1 و 5.3). */
const EMKAN_BASE_URL: Record<GatewayContext["environment"], string> = {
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
const EMKAN_STATES: Record<string, GatewayPaymentState> = {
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

const isEmkanHost = (hostname: string): boolean =>
  hostname === EMKAN_DOMAIN || hostname.endsWith(`.${EMKAN_DOMAIN}`);

const normalizeCode = (statusCode: string | undefined): string =>
  (statusCode || "").trim().toUpperCase();

/** حالة غير معروفة تبقى "معلّقة": لا يُعلَّم طلب مدفوعاً بناءً على تخمين. */
export function mapEmkanState(
  statusCode: string | undefined,
): GatewayPaymentState {
  return EMKAN_STATES[normalizeCode(statusCode)] ?? "pending";
}

/** "05XXXXXXXX" ← "9665XXXXXXXX" كما في جدول حقول الطلب، أو null. */
export function toEmkanMobile(mobile: string): string | null {
  return /^05\d{8}$/.test(mobile) ? `966${mobile.slice(1)}` : null;
}

/** رابط الدفع يصل في الوثائق بـ https:// وبدونها. مقصور على نطاق إمكان. */
export function parseEmkanPaymentUrl(raw: string): string {
  const text = raw.trim();
  const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  if (url.protocol !== "https:" || !isEmkanHost(url.hostname)) {
    throw new Error(`رابط دفع غير متوقّع من إمكان: ${url.hostname}`);
  }
  return url.toString();
}

// ==================== نداءات الشبكة ====================

interface EmkanEnvelope {
  code?: string | number;
  description?: string;
  /** بديل description حين ترفض البوابة الطلب قبل وصوله إلى الخدمة */
  moreInformation?: string;
}

/** آخر أربعة أرقام من رمز الخطأ، مثل BNPLO-2003. */
const emkanErrorCode = (error: unknown): string => {
  if (!(error instanceof GatewayHttpError)) return "";
  const code = (error.body as EmkanEnvelope | null)?.code;
  return /(\d{4})$/.exec(String(code ?? ""))?.[1] || "";
};

const emkanDescription = (body: unknown): string => {
  const envelope = body as EmkanEnvelope | null;
  const text = envelope?.description ?? envelope?.moreInformation;
  return typeof text === "string" ? text.trim().slice(0, 300) : "";
};

async function emkanRequest<T extends EmkanEnvelope>(
  path: string,
  creds: GatewayCredentials,
  environment: GatewayContext["environment"],
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    callerRef: string;
    headers?: Record<string, string>;
  },
): Promise<T> {
  const basic = Buffer.from(`${creds.username}:${creds.password}`).toString(
    "base64",
  );
  const headers: Record<string, string> = {
    Authorization: `Basic ${basic}`,
    channel: "BNPL",
    language: "AR",
    "caller-reference-number": options.callerRef,
    ...options.headers,
  };

  let res: T;
  try {
    res = await gatewayRequest<T>(`${EMKAN_BASE_URL[environment]}${path}`, {
      gateway: "emkan",
      method: options.method || "GET",
      headers,
      body: options.body,
    });
  } catch (error) {
    if (error instanceof GatewayHttpError) {
      if (error.status === 401) {
        throw new GatewayAuthError(
          "رفضت إمكان بيانات الدخول (401). تحقّق من API Key و API Secret، " +
            "ومن أن البيئة المختارة هي بيئتهما.",
        );
      }
      if (error.status === 403) {
        throw new GatewayAuthError(
          "حجبت إمكان الاتصال (403). اطلب منهم السماح لخادم المتجر " +
            "(IP whitelisting).",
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
        case "2004":
          throw new GatewayAuthError(
            "بيانات الدخول غير صحيحة أو المتجر غير مسجّل لدى إمكان.",
          );
      }
      const description = emkanDescription(error.body);
      if (description) throw new Error(`إمكان: ${description}`);
    }
    throw error;
  }

  if (!res || typeof res !== "object") {
    throw new Error("ردّ إمكان ليس JSON.");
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
  merchantCode?: string;
}

interface OrderCreateResponse extends EmkanEnvelope {
  orderId?: string;
  paymentURL?: string;
}

interface OrderStatusResponse extends EmkanEnvelope {
  orderCode?: string;
  statusCode?: string;
}

/** نداء قراءة: يُثبت الدخول ورقم التاجر معاً، ويحمل رمز التاجر. */
const fetchMerchantConfig = (
  creds: GatewayCredentials,
  environment: GatewayContext["environment"],
): Promise<MerchantConfigResponse> =>
  emkanRequest<MerchantConfigResponse>(
    `/bnpl/partner-management/v1/${encodeURIComponent(
      creds.merchantId,
    )}/merchantConfig`,
    creds,
    environment,
    { callerRef: randomUUID() },
  );

// ==================== المحوّل ====================

export const emkanAdapter: GatewayAdapter = {
  id: "emkan",
  requiredCredentials: ["merchantId", "username", "password"] as const,
  minAmountSAR: MIN_AMOUNT_SAR,
  maxAmountSAR: MAX_AMOUNT_SAR,

  isAuthError(error: unknown): boolean {
    return error instanceof GatewayAuthError;
  },

  async testConnection(creds, ctx): Promise<TestConnectionResult> {
    let config: MerchantConfigResponse;
    try {
      config = await fetchMerchantConfig(creds, ctx.environment);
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
    const mobileNumber = toEmkanMobile(input.customer.mobile);
    if (!mobileNumber) {
      throw new GatewayDeclinedError(
        "إمكان تتطلب رقم جوال سعودي يبدأ بـ 05. صحّح الرقم أو اختر طريقة أخرى.",
      );
    }

    // رمز التاجر ترويسة إلزامية هنا (الجدول 5)، بخلاف بقية النداءات. يُقرأ من
    // إمكان نفسها بدل أن يُطلب من الأدمن حقلاً رابعاً.
    const { merchantCode: rawCode } = await fetchMerchantConfig(
      creds,
      ctx.environment,
    );
    const merchantCode = String(rawCode ?? "").trim();
    if (!merchantCode) {
      throw new Error("إمكان لم تُرجع رمز التاجر (merchantCode) لهذا الحساب.");
    }

    const res = await emkanRequest<OrderCreateResponse>(
      "/bnpl/bff/v1/order-create",
      creds,
      ctx.environment,
      {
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
      },
    );

    if (!res.orderId || !res.paymentURL) {
      throw new Error("ردّ إمكان بلا orderId أو paymentURL");
    }
    return {
      redirectUrl: parseEmkanPaymentUrl(res.paymentURL),
      providerRef: res.orderId,
    };
  },

  async getStatus(providerRef, creds, ctx): Promise<GatewayStatusResult> {
    const res = await emkanRequest<OrderStatusResponse>(
      `/bnpl/bff/v1/order-status/${encodeURIComponent(
        providerRef,
      )}?merchantId=${encodeURIComponent(creds.merchantId)}`,
      creds,
      ctx.environment,
      // مرجع جديد في كل استعلام: المكرّر قد يُرجع ردّاً قديماً محفوظاً
      { callerRef: randomUUID() },
    );

    if (
      res.orderCode &&
      res.orderCode.toLowerCase() !== providerRef.toLowerCase()
    ) {
      throw new Error("إمكان أرجعت حالة طلب مختلف عن المطلوب.");
    }

    const code = normalizeCode(res.statusCode);
    if (!(code in EMKAN_STATES)) {
      console.warn(
        `[emkan] حالة غير موثّقة: ${code} (${providerRef}) — بقي الطلب معلّقاً`,
      );
    }

    // لا amount: الردّ لا يحمل إجمالي الفاتورة. المبلغ ثبّته الخادم عند
    // الإنشاء، والاستعلام برقم طلب إمكان نفسه.
    // ولا raw: الردّ يحمل الهوية الوطنية للعميل، فلا تُنقل إلى خارج هنا.
    return { state: mapEmkanState(code), providerCode: code || undefined };
  },
};
