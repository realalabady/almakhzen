/**
 * سجل بوابات الدفع — الجانب العميل (المتصفح)
 *
 * هذا الملف يحمل *فقط* ما يسمح للمتصفح بمعرفته: المعرّف، الأسماء العربية،
 * مسار الشعار، و*أشكال* حقول بيانات الاعتماد. لا تُخزَّن أي قيمة سرّية هنا،
 * ولا يقرر هذا الملف شيئاً عن الاتصال الفعلي — الخادم وحده يملك المحوّلات
 * (adapters) ويختارها من خريطة مغلقة عبر المعرّف النصّي فقط.
 *
 * انظر functions/src/gatewayTypes.ts للنصف الخاص بالخادم.
 */

import {
  CalendarClock,
  Clock,
  CreditCard,
  Truck,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** البوابات المدعومة. المعرّف هو اسم مستند الإعدادات الخاص بها أيضاً. */
export type GatewayId =
  | "mockpay"
  | "mispay"
  | "madfu"
  | "neoleap"
  | "paymob"
  | "emkan";


export type GatewayEnvironment = "sandbox" | "production";

/**
 * حقل إدخال واحد في بطاقة إعدادات البوابة بلوحة التحكم.
 * `key` يطابق اسم الحقل في مستند الإعدادات الخاص (stores/{id}/settings/{gateway}).
 */
export interface GatewayCredentialField {
  key: string;
  /** التسمية المعروضة (عربية) */
  label: string;
  placeholder?: string;
  kind: "text" | "password" | "select";
  /** خيارات القائمة المنسدلة عندما kind === "select" */
  options?: { value: string; label: string }[];
  required: boolean;
  /** true ⇒ الخادم لا يُرجعه إلا مُقنّعاً (••••1234)، ولا يُرجعه صريحاً أبداً */
  secret: boolean;
  /** تلميح عربي تحت الحقل */
  help?: string;
}

export interface GatewayDescriptor {
  id: GatewayId;
  /** الاسم العربي في الـ checkout ولوحة التحكم */
  name: string;
  /** سطر وصف قصير تحت الاسم في صف طريقة الدفع */
  description: string;
  /** ملف داخل public/payments/ */
  logo: string;
  logoAlt: string;
  /** أيقونة بديلة تُرسم حتى يوصل ملف الشعار الرسمي */
  fallbackIcon: LucideIcon;
  credentialFields: readonly GatewayCredentialField[];
  /** الحد الأدنى لمبلغ الطلب بالريال. تحت هذا الحد تُخفى البوابة من الـ checkout. */
  minAmountSAR?: number;
  maxAmountSAR?: number;
  /** redirect = يخرج العميل من الموقع ويعود إلى /payment/return/:gateway */
  flow: "redirect";
  /** يُسجّل في دليل الإعداد: هل تطلب البوابة تثبيت IP الخادم؟ */
  requiresStaticEgressIp?: boolean;
}

/** خيارات البيئة، مشتركة بين البوابات الثلاث. */
const ENVIRONMENT_FIELD: GatewayCredentialField = {
  key: "environment",
  label: "البيئة",
  kind: "select",
  options: [
    { value: "sandbox", label: "تجربة (Sandbox)" },
    { value: "production", label: "إنتاج (Production)" },
  ],
  required: true,
  secret: false,
  help: "ابدأ بالتجربة، ولا تنتقل إلى الإنتاج إلا بعد نجاح طلب حقيقي.",
};

/**
 * البوابات المسجّلة.
 *
 * ترتيب العرض في لوحة التحكم هو ترتيب هذه القائمة، وهو ترتيب التنفيذ
 * المتفق عليه: MIS Pay ثم Madfu ثم neoleap.
 */
export const PAYMENT_GATEWAYS: readonly GatewayDescriptor[] = [
  {
    id: "mispay",
    name: "MIS Pay",
    description: "قسّم فاتورتك على أقساط دون فوائد",
    logo: "/payments/mispay.svg",
    logoAlt: "MIS Pay",
    fallbackIcon: CalendarClock,
    // الحد الأدنى من المزوّد نفسه: أقل منه يُرفض برمز ME13.
    minAmountSAR: 145,
    flow: "redirect",
    requiresStaticEgressIp: true,
    credentialFields: [
      {
        key: "appId",
        label: "معرّف التطبيق (App ID)",
        placeholder: "x-app-id",
        kind: "text",
        required: true,
        secret: false,
        help: "يصدر من فريق MIS Pay عند تسجيل المتجر.",
      },
      {
        key: "appSecret",
        label: "سرّ التطبيق (App Secret)",
        placeholder: "x-app-secret",
        kind: "password",
        required: true,
        secret: true,
        help: "يُستخدم أيضاً لفكّ تشفير الرمز وحمولة العودة. لا تشاركه.",
      },
      ENVIRONMENT_FIELD,
    ],
  },
  {
    id: "madfu",
    name: "مدفوع (Madfu)",
    description: "اشترِ الآن وادفع لاحقاً على أقساط",
    logo: "/payments/madfu.svg",
    logoAlt: "Madfu مدفوع",
    fallbackIcon: Wallet,
    flow: "redirect",
    credentialFields: [
      {
        key: "apiKey",
        label: "مفتاح الـ API (apikey)",
        kind: "password",
        required: true,
        secret: true,
      },
      {
        key: "appCode",
        label: "رمز التطبيق (appcode)",
        kind: "text",
        required: true,
        secret: false,
      },
      {
        key: "basicToken",
        label: "رمز Basic للمصادقة",
        placeholder: "القيمة التي تلي كلمة Basic",
        kind: "password",
        required: true,
        secret: true,
        help: "أدخل القيمة فقط، بدون كلمة Basic في أولها.",
      },
      {
        key: "userName",
        label: "بريد التاجر",
        kind: "text",
        required: true,
        secret: false,
        help: "نفس بريد الدخول إلى لوحة تاجر مدفوع.",
      },
      {
        key: "password",
        label: "كلمة مرور التاجر",
        kind: "password",
        required: true,
        secret: true,
      },
      {
        key: "platformTypeId",
        label: "نوع المنصّة (platformTypeId)",
        placeholder: "5",
        kind: "text",
        required: false,
        secret: false,
        help: "اتركه فارغاً ليُستخدم ٥ وهو المعتاد للويب.",
      },
      ENVIRONMENT_FIELD,
    ],
  },
  {
    id: "neoleap",
    name: "neoleap",
    description: "ادفع ببطاقة مدى أو فيزا أو ماستركارد",
    logo: "/payments/neoleap.svg",
    logoAlt: "neoleap",
    fallbackIcon: CreditCard,
    flow: "redirect",
    credentialFields: [
      {
        key: "tranportalId",
        label: "معرّف Tranportal",
        kind: "text",
        required: true,
        secret: false,
        help: "من حزمة التاجر التي يسلّمها البنك.",
      },
      {
        key: "tranportalPassword",
        label: "كلمة مرور Tranportal",
        kind: "password",
        required: true,
        secret: true,
      },
      {
        key: "resourceKey",
        label: "مفتاح التشفير (Resource Key)",
        kind: "password",
        required: true,
        secret: true,
        help: "٣٢ حرفاً بالضبط — هذا طول مفتاح AES-256.",
      },
      {
        key: "iv",
        label: "قيمة IV (اختياري)",
        kind: "password",
        required: false,
        secret: true,
        help: "١٦ حرفاً. اتركه فارغاً إن لم يسلّمك البنك قيمة خاصة.",
      },
      {
        key: "gatewayHost",
        label: "مضيف البوابة (اختياري)",
        placeholder: "https://digitalpayments.neoleap.com.sa",
        kind: "text",
        required: false,
        secret: false,
        help: "املأه فقط إذا خصّص لك البنك مضيفاً مختلفاً.",
      },
      ENVIRONMENT_FIELD,
    ],
  },
  {
    id: "paymob",
    name: "Paymob",
    description: "ادفع ببطاقة مدى أو فيزا أو ماستركارد أو Apple Pay",
    logo: "/payments/paymob.svg",
    logoAlt: "Paymob",
    fallbackIcon: CreditCard,
    flow: "redirect",
    credentialFields: [
      {
        key: "secretKey",
        label: "المفتاح السرّي (Secret Key)",
        placeholder: "sk_test_… / sk_live_…",
        kind: "password",
        required: true,
        secret: true,
        help: "من لوحة Paymob ← Settings ← API Keys. يجب أن تطابق بادئته البيئة المختارة.",
      },
      {
        key: "publicKey",
        label: "المفتاح العام (Public Key)",
        placeholder: "pk_test_… / sau_pk_live_…",
        kind: "text",
        required: true,
        secret: false,
        help: "عام بطبيعته: يظهر في رابط صفحة الدفع.",
      },
      {
        key: "apiKey",
        label: "مفتاح الـ API (API Key)",
        kind: "password",
        required: true,
        secret: true,
        help: "يُستخدم للاستعلام عن حالة الدفع فقط.",
      },
      {
        key: "integrationIds",
        label: "معرّفات التكامل (Integration IDs)",
        placeholder: "37591, 37590",
        kind: "text",
        required: true,
        secret: false,
        help:
          "معرّف لكل طريقة دفع من Settings ← Payment Integrations، مفصولة بفواصل. " +
          "معرّف تمارا يوضع في الحقل التالي وليس هنا.",
      },
      {
        key: "tamaraIntegrationId",
        label: "معرّف تكامل تمارا (Tamara Integration ID)",
        placeholder: "40595",
        kind: "text",
        required: false,
        secret: false,
        help:
          "يُظهر تمارا خياراً مستقلاً في صفحة الدفع. صفحة Paymob تُخفي تمارا " +
          "إذا أُرسلت مع طرق أخرى، لذلك تُرسل وحدها.",
      },
      ENVIRONMENT_FIELD,
    ],
  },
  {
    // نفس معرّف الطريقة اليدوية عمداً: ما دام الـ API متصلاً يحلّ محلّها في
    // الـ checkout، وإن فُصل رجعت الطريقة اليدوية (رابط عبر واتساب) تلقائياً.
    id: "emkan",
    name: "إمكان - تقسيط",
    description: "قسّم مشترياتك وأكمل الدفع مباشرة لدى إمكان",
    logo: "/images/payment/emkan.png",
    logoAlt: "إمكان Emkan",
    fallbackIcon: Clock,
    // من رمزي الخطأ 2001 و 2002 في وثائق إمكان
    minAmountSAR: 400,
    maxAmountSAR: 20000,
    flow: "redirect",
    credentialFields: [
      {
        key: "merchantId",
        label: "رقم التاجر (Merchant ID)",
        placeholder: "354",
        kind: "text",
        required: true,
        secret: false,
        help: "يصدر من إمكان عند تسجيل المتجر.",
      },
      {
        key: "apiBaseUrl",
        label: "رابط الـ API (Base URL)",
        placeholder: "https://….emkanfinance.com.sa",
        kind: "text",
        required: true,
        secret: false,
        help:
          "غير منشور في صفحة المطوّرين — اطلبه من إمكان. " +
          "للتجربة رابط وللإنتاج رابط مختلف.",
      },
      {
        key: "paidStatuses",
        label: "رمز حالة \"مدفوع\" (statusCode)",
        kind: "text",
        required: true,
        secret: false,
        help:
          "اسأل إمكان: ما قيمة statusCode بعد اكتمال الدفع؟ افصل بفاصلة إن تعدّدت. " +
          "لا يُسجّل أي طلب مدفوعاً إلا بهذه القيمة، فلا تخمّنها.",
      },
      {
        key: "failedStatuses",
        label: "رموز الإلغاء أو الرفض",
        kind: "text",
        required: false,
        secret: false,
        help: "افصل بفاصلة. بدونها تبقى العملية معلّقة حتى تنتهي بعد ساعتين.",
      },
      {
        key: "username",
        label: "اسم مستخدم الـ API",
        kind: "text",
        required: false,
        secret: false,
        help: "املأه مع كلمة المرور فقط إذا سلّمتك إمكان بيانات Basic Auth.",
      },
      {
        key: "password",
        label: "كلمة مرور الـ API",
        kind: "password",
        required: false,
        secret: true,
      },
      ENVIRONMENT_FIELD,
    ],
  },
];

/**
 * بوابة وهمية تظهر في وضع المحاكي فقط (VITE_USE_EMULATORS=true).
 * تسمح بتشغيل التدفّق كاملاً محلياً دون حساب تاجر حقيقي.
 */
const MOCK_GATEWAY: GatewayDescriptor = {
  id: "mockpay",
  name: "بوابة وهمية (اختبار)",
  description: "للاختبار المحلي فقط — لا تظهر في الإنتاج",
  logo: "/payments/mockpay.svg",
  logoAlt: "بوابة وهمية",
  fallbackIcon: Wallet,
  minAmountSAR: 50,
  flow: "redirect",
  credentialFields: [
    {
      key: "apiKey",
      label: "مفتاح وهمي",
      kind: "text",
      required: true,
      secret: false,
      help: 'أي قيمة تنجح. ابدأها بـ bad_ لاختبار مسار الفشل.',
    },
    ENVIRONMENT_FIELD,
  ],
};

if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true") {
  (PAYMENT_GATEWAYS as GatewayDescriptor[]).push(MOCK_GATEWAY);
}

export const GATEWAY_BY_ID: Readonly<Partial<Record<string, GatewayDescriptor>>> =
  Object.freeze(
    Object.fromEntries(PAYMENT_GATEWAYS.map((g) => [g.id, g])),
  );

/** هل هذا المعرّف بوابة مسجّلة (وليس طريقة يدوية)؟ */
export const isGatewayId = (id: string | undefined): id is GatewayId =>
  !!id && id in GATEWAY_BY_ID;

/**
 * الطرق اليدوية التي ينفّذها المتجر بنفسه. سلوكها لا يتغيّر.
 * cash = الدفع عند الاستلام، bank = تحويل بنكي، emkan = إمكان ما لم يُربط الـ API.
 */
export const MANUAL_METHOD_IDS = ["cash", "bank", "emkan"] as const;

/**
 * طرق أُزيلت من المتجر. لا تحذف هذه القائمة: القوائم المحفوظة في
 * settings.payment.methods ما زالت تحملها، فبدون الفلتر تعود للظهور
 * في الـ checkout ولوحة التحكم.
 *
 * "card" = PayPal. تسميتها تبقى أدناه لعرض الطلبات القديمة.
 */
export const HIDDEN_METHOD_IDS: readonly string[] = ["card"];

/**
 * تمارا عبر Paymob: خيار في الـ checkout فقط، لا بوابة مستقلّة. الطلب يُحفظ
 * ببوابة "paymob" و gatewaySubMethod = "tamara". المعرّف مختلف عن "tamara"
 * لأن ذاك هو التكامل المباشر القديم، وله مسار دفع آخر.
 */
export const PAYMOB_TAMARA_ID = "paymob_tamara";

/** أوصاف الطرق اليدوية في صف طريقة الدفع (كانت ثلاثية شرطية داخل Checkout). */
const MANUAL_METHOD_DESCRIPTIONS: Record<string, string> = {
  cash: "ادفع نقداً عند وصول الطلب",
  bank: "حوّل المبلغ إلى حساب المتجر ثم أرسل الإيصال",
  emkan: "تقسيط عبر إمكان — يتواصل معك فريق المتجر لإكمال الإجراء",
  [PAYMOB_TAMARA_ID]: "قسّم فاتورتك مع تمارا",
};

/** أيقونات الطرق اليدوية (نفس ما يُرسم اليوم في الـ checkout). */
const MANUAL_METHOD_ICONS: Record<string, LucideIcon> = {
  cash: Truck,
  bank: CreditCard,
  emkan: Clock,
};

/** أسماء الطرق اليدوية. */
const MANUAL_METHOD_LABELS: Record<string, string> = {
  cash: "الدفع عند الاستلام",
  bank: "تحويل بنكي",
  emkan: "إمكان - تقسيط",
  card: "بطاقة ائتمان",
  tamara: "تمارا - تقسيط",
  tabby: "تابي - تقسيط",
};

/**
 * الشعارات الرسمية للطرق اليدوية ذات العلامة (public/payments/).
 * الملف يُؤخذ من حزمة علامة المزوّد فقط — لا يُرسم ولا يُولَّد. ما دام الملف
 * غائباً يسقط <img> إلى الأيقونة عبر onError في PaymentMethodMedia.
 */
const MANUAL_METHOD_LOGOS: Record<string, { src: string; alt: string }> = {
  emkan: { src: "/images/payment/emkan.png", alt: "إمكان Emkan" },
  [PAYMOB_TAMARA_ID]: {
    src: "https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg",
    alt: "تمارا Tamara",
  },
};

/** شعار يُعرض في صف طرق الدفع (PaymentLogos). */
export interface PaymentLogo {
  src: string;
  alt: string;
  /** badge = شارة رسمية بخلفيتها، wide = شعار عريض على سطح أبيض */
  shape?: "badge" | "wide";
}

/** شعارات البطاقات (تُدفع عبر Paymob). */
export const CARD_PAYMENT_LOGOS: readonly PaymentLogo[] = [
  { src: "/images/payment/mada.png", alt: "مدى" },
  { src: "/images/payment/credit_card.png", alt: "فيزا وماستركارد" },
];

/**
 * الطرق التي يُعلنها المتجر دائماً في التذييل والسلة والـ checkout، بقرار من
 * صاحب المتجر وبغضّ النظر عن حالة تفعيلها في لوحة التحكم.
 * الملفات رسمية من المزوّد نفسه: لا تُلوَّن ولا تُمدّ ولا يُعاد رسمها.
 */
export const SUPPORTED_PAYMENT_LOGOS: readonly PaymentLogo[] = [
  { src: "/images/payment/apple_pay.svg", alt: "Apple Pay", shape: "badge" },
  { src: "/images/payment/tabby.svg", alt: "تابي Tabby", shape: "badge" },
  { src: "/images/payment/tamara.png", alt: "تمارا Tamara", shape: "badge" },
  { src: "/images/payment/emkan.png", alt: "إمكان Emkan", shape: "wide" },
];

/** شعار أي طريقة دفع (بوابة أو يدوية)، أو null → الأيقونة. */
export function paymentMethodLogo(
  id: string,
): { src: string; alt: string } | null {
  const g = GATEWAY_BY_ID[id];
  if (g) return { src: g.logo, alt: g.logoAlt };
  return MANUAL_METHOD_LOGOS[id] ?? null;
}

/**
 * المصدر الوحيد لاسم طريقة الدفع.
 * يُستخدم في لوحة التحكم (الجدول، النافذة، تصدير CSV) بدل الثلاثيات الشرطية
 * التي كانت تُسمّي أي معرّف غير معروف "بطاقة ائتمان".
 */
export function paymentMethodLabel(
  id: string | undefined,
  subMethod?: string | null,
): string {
  if (!id) return "غير محدد";
  if (subMethod && MANUAL_METHOD_LABELS[subMethod]) {
    return `${MANUAL_METHOD_LABELS[subMethod]} (${GATEWAY_BY_ID[id]?.name ?? id})`;
  }
  return GATEWAY_BY_ID[id]?.name ?? MANUAL_METHOD_LABELS[id] ?? id;
}

/**
 * وصف طريقة الدفع في صف الـ checkout.
 * viaGateway: هل تعمل الطريقة الآن كبوابة؟ إمكان تعمل بالشكلين.
 */
export function paymentMethodDescription(
  id: string,
  viaGateway: boolean,
): string {
  return (
    (viaGateway ? GATEWAY_BY_ID[id]?.description : undefined) ??
    MANUAL_METHOD_DESCRIPTIONS[id] ??
    ""
  );
}

/** أيقونة احتياطية لأي طريقة دفع. */
export function paymentMethodIcon(id: string): LucideIcon {
  return GATEWAY_BY_ID[id]?.fallbackIcon ?? MANUAL_METHOD_ICONS[id] ?? Wallet;
}

/**
 * الحالة العامة الخالية من الأسرار، تُنسخ إلى settings/store ليقرأها المتجر.
 * يكتبها Admin SDK وحده (انظر قاعدة settings/store في firestore.rules).
 */
export interface PublicGatewayStatus {
  enabled: boolean;
  /** true فقط بعد نجاح اختبار اتصال حقيقي على الخادم */
  connected: boolean;
  environment: GatewayEnvironment;
  minAmountSAR?: number;
  /** Firestore Timestamp عند القراءة الخام، Date بعد التحويل */
  lastVerifiedAt?: unknown;
  /** Paymob فقط: معرّف تمارا مضبوط، فتظهر خياراً مستقلاً */
  tamara?: boolean;
}

export type PublicGatewayStatusMap = Partial<
  Record<GatewayId, PublicGatewayStatus>
>;
