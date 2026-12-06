// ==================== محتوى الصفحات القانونية ====================
// الصفحات القانونية بيانات تُقرأ من Firestore (settings/legal) ويحررها الأدمن
// من لوحة التحكم، لا نصوص مكتوبة داخل مكوّنات React. وهي نوعان:
//
//   1) صفحات ثابتة لها مسار في App.tsx: الشحن /shipping، الخصوصية /privacy،
//      الأسئلة الشائعة /faq. نصّها الافتراضي هنا، وزر "استعادة النص الافتراضي"
//      في اللوحة يعيدها إلى ما في هذا الملف.
//
//   2) صفحات يُنشئها الأدمن بنفسه (LegalContent.pages): هو من يكتب المسار
//      (slug) والعنوان والأقسام، ويخدمها المسار الديناميكي /:slug. لا نص
//      افتراضي لها — القائمة تبدأ فارغة، ويبدأ الأدمن من قالب أو من صفحة
//      فارغة. سياسة الاسترجاع صارت من هذا النوع (قالب "returns" أدناه) بعد
//      إزالة مسار /returns الثابت.

export type LegalListType = "none" | "ul" | "ol";

/** قسم واحد داخل صفحة قانونية: عنوان + فقرة + قائمة + ملاحظة مميزة (كلها اختيارية) */
export interface LegalSection {
  id: string;
  heading: string;
  body: string;
  listType: LegalListType;
  items: string[];
  /** نص يظهر داخل صندوق مميز أسفل القسم */
  highlight: string;
}

export interface LegalDocument {
  title: string;
  subtitle: string;
  sections: LegalSection[];
  contactTitle: string;
  contactText: string;
  contactButton: string;
  lastUpdated: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface FaqCategory {
  id: string;
  title: string;
  items: FaqItem[];
}

export interface FaqDocument {
  title: string;
  subtitle: string;
  categories: FaqCategory[];
  contactTitle: string;
  contactText: string;
  contactButton: string;
}

/**
 * صفحة قانونية أنشأها الأدمن من لوحة التحكم. لا مسار لها في App.tsx: المسار
 * الديناميكي `/:slug` يبحث عن `slug` هنا، ويعرض 404 إن لم يجده.
 */
export interface LegalCustomPage {
  id: string;
  /** جزء المسار بعد الدومين بلا "/" — "returns" يعني /returns */
  slug: string;
  /** الاسم في تذييل المتجر وفي قائمة اللوحة */
  label: string;
  /** إظهار الرابط في تذييل المتجر */
  showInFooter: boolean;
  doc: LegalDocument;
}

export interface LegalContent {
  shipping: LegalDocument;
  privacy: LegalDocument;
  faq: FaqDocument;
  /** صفحات الأدمن — تبدأ فارغة ويضيفها هو */
  pages: LegalCustomPage[];
}

/** الصفحات الثابتة ذات البنية الموحّدة (الأسئلة الشائعة بنيتها مختلفة) */
export type LegalDocKey = "shipping" | "privacy";

/** مفاتيح الصفحات الثابتة التي لها مسار في App.tsx */
export type LegalFixedKey = "shipping" | "privacy" | "faq";

export const LEGAL_PAGE_META: Record<
  LegalFixedKey,
  { label: string; path: string }
> = {
  shipping: { label: "سياسة الشحن والتوصيل", path: "/shipping" },
  privacy: { label: "سياسة الخصوصية", path: "/privacy" },
  faq: { label: "الأسئلة الشائعة", path: "/faq" },
};

/**
 * مسارات المتجر الثابتة في App.tsx. المسار الديناميكي `/:slug` أقل أولوية من
 * المسار الثابت في React Router، فصفحة بـ slug="cart" لن تُعرض أبداً — نمنع
 * الاسم في اللوحة بدل أن نترك الأدمن ينشئ صفحة لا تظهر.
 */
export const RESERVED_SLUGS = [
  "about",
  "account",
  "cart",
  "checkout",
  "contact",
  "dashboard",
  "faq",
  "forgot-password",
  "invoice",
  "login",
  "order-confirmation",
  "privacy",
  "product",
  "products",
  "register",
  "shipping",
  "wishlist",
];

/**
 * يحوّل ما يكتبه الأدمن إلى جزء مسار صالح: حروف صغيرة، الفراغات شُرَط، ولا
 * رموز تحتاج ترميزاً في الرابط. العربية مسموحة (المتجر عربي) لكن اللاتينية
 * أنظف في الرابط.
 */
export const normalizeSlug = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9\u0600-\u06FF-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");

/** رسالة الخطأ إن كان المسار غير صالح، أو null إن كان صالحاً */
export const slugError = (
  slug: string,
  otherSlugs: string[],
): string | null => {
  if (!slug) return "اكتب مسار الصفحة (مثل: returns)";
  if (RESERVED_SLUGS.includes(slug))
    return `المسار "${slug}" محجوز لصفحة أخرى في المتجر — اختر غيره`;
  if (otherSlugs.includes(slug))
    return `يوجد صفحة أخرى بالمسار "${slug}" — لا يمكن تكراره`;
  return null;
};

const section = (
  id: string,
  heading: string,
  body = "",
  listType: LegalListType = "none",
  items: string[] = [],
  highlight = "",
): LegalSection => ({ id, heading, body, listType, items, highlight });

// ==================== قالب: سياسة الاسترجاع والاستبدال ====================
// لم تعد صفحة ثابتة. هذا قالب يبدأ منه الأدمن عند إضافة الصفحة من اللوحة،
// ومصدر نصه ضوابط الاسترجاع والاستبدال المعتمدة للمتجر.

const returnsTemplate: LegalDocument = {
  title: "سياسة الاسترجاع والاستبدال",
  subtitle: "ضوابط استرجاع واستبدال الأقمشة لدى متجرنا",
  sections: [
    section(
      "scope",
      "حق المستهلك في الإرجاع",
      "ينص النظام على حق المستهلك في فسخ العقد وإرجاع المنتج خلال **7 أيام** من تاريخ استلامه، بشرط عدم استخدامه أو الاستفادة منه أو تلفه، مع وجود استثناءات مهمة تنطبق مباشرة على الأقمشة.",
    ),
    section(
      "ready",
      "الأقمشة الجاهزة (الطاقات أو القطع المعبأة مسبقاً)",
      "يحق للعميل إرجاعها أو استبدالها خلال **7 أيام** ما دامت بحالتها الأصلية وتغليفها الأصلي، ولم تُغسل أو تُفصّل.",
    ),
    section(
      "cut-to-order",
      "الأقمشة المقصوصة حسب الطلب (بالمتر)",
      "يستثني النظام المنتجات التي تُجهّز بناءً على طلب المستهلك ومواصفاته؛ لذا لا يحق للعميل إرجاع القماش الذي تم قصّه له خصيصاً، إلا في حال وجود عيب مصنعي مثل:",
      "ul",
      [
        "التمزق",
        "البقع",
        "اختلاف اللون عن الطلب",
        "اختلاف النوع عن الطلب",
      ],
    ),
    section(
      "return-shipping",
      "تكاليف شحن الإرجاع",
      "",
      "ul",
      [
        "**إذا كان الإرجاع بسبب عيب في القماش أو خطأ من المتجر:** تتحمل المؤسسة كامل تكاليف الشحن والإرجاع.",
        "**إذا كان الإرجاع برغبة العميل دون عيب:** يتحمل العميل تكلفة الشحن.",
      ],
    ),
    section(
      "refund-window",
      "مدة استرداد المبلغ",
      "يجب إعادة المبلغ للعميل فور استلام المنتج المرتجع وفحصه، وذلك **خلال 7 أيام عمل**.",
      "none",
      [],
      "يتم رد المبلغ إلى نفس وسيلة الدفع الأصلية متى أمكن، أو وفق ما يتم الاتفاق عليه مع العميل.",
    ),
  ],
  contactTitle: "هل تريد إرجاع أو استبدال طلب؟",
  contactText: "راسلنا عبر صفحة التواصل وسنساعدك في كل خطوة",
  contactButton: "تواصل معنا",
  lastUpdated: "نوفمبر 2026",
};

// ==================== سياسة الشحن والتوصيل ====================

const shippingDefault: LegalDocument = {
  title: "سياسة الشحن والتوصيل",
  subtitle: "مدة التجهيز والتوصيل، رسوم الشحن، وإجراءات تعذّر التسليم",
  sections: [
    section(
      "lead-time",
      "مدة التجهيز والتوصيل",
      "المدة المتوقعة لتسليم الطلب:",
      "ul",
      [
        "**(4) أيام عمل** داخل المنطقة الشرقية.",
        "**(7) أيام عمل** لباقي مناطق المملكة.",
      ],
    ),
    section(
      "delay",
      "التأخير عن الموعد المحدد",
      "في حال تأخر التوصيل لأكثر من **7 أيام عمل** عن الموعد المتفق عليه (ما لم يتفق الطرفان على مدة أخرى)، يحق للعميل إلغاء الطلب واسترداد كامل المبلغ فوراً دون أي رسوم إضافية.",
    ),
    section(
      "fees",
      "رسوم الشحن والضريبة",
      "",
      "ul",
      [
        "إذا كانت قيمة الشراء **أكثر من 250 ريال** فقيمة الشحن **مجانية**.",
        "إذا كانت قيمة الشراء أقل من ذلك، تُحتسب رسوم الشحن حسب المنطقة وتكون على العميل.",
      ],
    ),
    section(
      "undelivered",
      "عدم استلام الشحنة",
      "في حال تعذّر تسليم الشحنة بسبب خطأ في العنوان الموضّح لنا من قبل العميل، أو عدم رده، أو عدم استلامه للشحنة:",
      "none",
      [],
      "تُخصم رسوم الشحن عند إعادة المبلغ.",
    ),
    section(
      "tracking",
      "تتبع الشحنة",
      "بعد شحن طلبك ستتلقى رقم تتبع عبر البريد الإلكتروني أو رسالة نصية. يمكنك متابعة حالة شحنتك من حسابك على موقعنا أو من موقع شركة الشحن مباشرة.",
    ),
    section(
      "address",
      "عنوان التوصيل",
      "لضمان توصيل ناجح، يرجى التأكد من:",
      "ul",
      [
        "إدخال العنوان الوطني بشكل صحيح وكامل",
        "توفير رقم هاتف صحيح للتواصل أثناء التوصيل",
        "التواجد في العنوان المحدد أو توكيل شخص لاستلام الطلب",
      ],
    ),
  ],
  contactTitle: "هل تحتاج مساعدة بخصوص الشحن؟",
  contactText: "فريقنا جاهز لمساعدتك",
  contactButton: "تواصل معنا",
  lastUpdated: "نوفمبر 2026",
};

// ==================== سياسة الخصوصية ====================

const privacyDefault: LegalDocument = {
  title: "سياسة الخصوصية",
  subtitle: "كيف نحمي بياناتك ونحترم خصوصيتك",
  sections: [
    section(
      "intro",
      "مقدمة",
      "نلتزم بحماية خصوصية عملائنا وزوار موقعنا الإلكتروني. توضح هذه السياسة كيفية جمع واستخدام وحماية المعلومات الشخصية التي تقدمها لنا عند استخدام موقعنا أو خدماتنا، وذلك وفقاً لنظام حماية البيانات الشخصية في المملكة العربية السعودية.",
    ),
    section(
      "collected",
      "المعلومات التي نجمعها",
      "نقوم بجمع المعلومات التالية عند استخدامك لموقعنا:",
      "ul",
      [
        "الاسم الكامل ومعلومات الاتصال (رقم الهاتف، البريد الإلكتروني)",
        "عنوان الشحن والعنوان الوطني",
        "معلومات الطلبات وتاريخ الشراء",
        "معلومات الحساب (البريد الإلكتروني وكلمة المرور المشفرة)",
        "معلومات التصفح وملفات تعريف الارتباط (Cookies)",
      ],
    ),
    section(
      "usage",
      "كيف نستخدم معلوماتك",
      "نستخدم المعلومات التي نجمعها للأغراض التالية:",
      "ul",
      [
        "معالجة الطلبات وتوصيل الأقمشة إلى عنوانك",
        "إدارة حسابك وتقديم خدمة العملاء",
        "إرسال تحديثات حول طلباتك وحالة الشحن",
        "تحسين تجربة التسوق وتخصيص المحتوى",
        "الامتثال للمتطلبات القانونية والتنظيمية",
      ],
    ),
    section(
      "protection",
      "حماية المعلومات",
      "نتخذ إجراءات أمنية صارمة لحماية معلوماتك الشخصية، تشمل:",
      "ul",
      [
        "تشفير البيانات أثناء النقل باستخدام بروتوكول SSL/TLS",
        "تخزين كلمات المرور بشكل مشفر وآمن",
        "تقييد الوصول إلى البيانات الشخصية على الموظفين المخولين فقط",
        "مراجعة دورية لإجراءات الأمان والحماية",
      ],
      "نحن لا نقوم بتخزين معلومات بطاقات الدفع على خوادمنا. يتم معالجة جميع المدفوعات من خلال بوابات دفع آمنة ومعتمدة.",
    ),
    section(
      "rights",
      "حقوقك",
      "لديك الحقوق التالية فيما يتعلق ببياناتك الشخصية:",
      "ul",
      [
        "الحق في الوصول إلى بياناتك الشخصية ومعرفة كيفية استخدامها",
        "الحق في تصحيح أو تحديث بياناتك الشخصية",
        "الحق في حذف بياناتك الشخصية (مع مراعاة المتطلبات القانونية)",
        "الحق في الاعتراض على معالجة بياناتك لأغراض تسويقية",
        "الحق في سحب موافقتك على جمع البيانات في أي وقت",
      ],
    ),
    section(
      "cookies",
      "ملفات تعريف الارتباط (Cookies)",
      "نستخدم ملفات تعريف الارتباط لتحسين تجربتك على موقعنا. تساعدنا هذه الملفات في تذكر تفضيلاتك، وتحليل حركة المرور على الموقع، وتقديم محتوى مخصص. يمكنك التحكم في إعدادات ملفات تعريف الارتباط من خلال متصفحك.",
    ),
    section(
      "third-parties",
      "مشاركة المعلومات مع أطراف ثالثة",
      "لا نقوم ببيع أو تأجير معلوماتك الشخصية لأي طرف ثالث. قد نشارك معلوماتك فقط مع:",
      "ul",
      [
        "شركات الشحن والتوصيل لإتمام عملية التسليم",
        "مزودي خدمات الدفع الإلكتروني لمعالجة المدفوعات",
        "الجهات الحكومية عند الاقتضاء بموجب القانون",
      ],
    ),
  ],
  contactTitle: "لديك أسئلة حول الخصوصية؟",
  contactText: "لا تتردد في التواصل معنا",
  contactButton: "تواصل معنا",
  lastUpdated: "نوفمبر 2026",
};

// ==================== الأسئلة الشائعة ====================
// الأرقام هنا يجب أن تطابق سياستي الشحن والإرجاع أعلاه.

const faqDefault: FaqDocument = {
  title: "الأسئلة الشائعة",
  subtitle: "إجابات لأهم الأسئلة المتعلقة بالتسوق من متجرنا",
  categories: [
    {
      id: "orders",
      title: "الطلبات والشراء",
      items: [
        {
          id: "how-to-order",
          question: "كيف أقوم بتقديم طلب شراء؟",
          answer:
            "اختر المنتج المطلوب، أضفه إلى سلة التسوق، ثم اتبع خطوات إتمام الطلب بإدخال عنوان الشحن واختيار طريقة الدفع. ستتلقى تأكيداً بالبريد الإلكتروني بعد إتمام الطلب.",
        },
        {
          id: "edit-order",
          question: "هل يمكنني تعديل أو إلغاء طلبي بعد تقديمه؟",
          answer:
            "يمكنك تعديل أو إلغاء طلبك قبل شحنه. بعد الشحن، يمكنك رفض الاستلام أو طلب الإرجاع وفقاً لسياسة الاسترجاع والاستبدال.",
        },
        {
          id: "cut-to-order",
          question: "هل يمكن إرجاع قماش مقصوص بالمتر؟",
          answer:
            "الأقمشة المقصوصة حسب طلبك تُجهّز خصيصاً لك، لذا لا يمكن إرجاعها إلا عند وجود عيب مصنعي مثل التمزق أو البقع أو اختلاف اللون أو النوع عن الطلب.",
        },
      ],
    },
    {
      id: "shipping",
      title: "الشحن والتوصيل",
      items: [
        {
          id: "duration",
          question: "كم تستغرق مدة التوصيل؟",
          answer:
            "4 أيام عمل داخل المنطقة الشرقية، و7 أيام عمل لباقي مناطق المملكة.",
        },
        {
          id: "free-shipping",
          question: "هل يوجد شحن مجاني؟",
          answer:
            "نعم، الشحن مجاني للطلبات التي تزيد قيمتها على 250 ريال. أما الطلبات الأقل من ذلك فتُحتسب رسوم الشحن حسب المنطقة وتكون على العميل.",
        },
        {
          id: "late",
          question: "ماذا لو تأخر طلبي؟",
          answer:
            "في حال تأخر التوصيل لأكثر من 7 أيام عمل عن الموعد المتفق عليه، يحق لك إلغاء الطلب واسترداد كامل المبلغ فوراً دون أي رسوم إضافية.",
        },
        {
          id: "tracking",
          question: "كيف أتتبع شحنتي؟",
          answer:
            "بعد شحن طلبك ستتلقى رقم تتبع عبر البريد الإلكتروني. يمكنك أيضاً متابعة حالة الطلب من حسابك على الموقع.",
        },
      ],
    },
    {
      id: "returns",
      title: "الإرجاع والاستبدال",
      items: [
        {
          id: "policy",
          question: "ما هي سياسة الإرجاع؟",
          answer:
            "يحق لك إرجاع المنتج أو استبداله خلال 7 أيام من تاريخ الاستلام، بشرط عدم استخدامه أو تلفه وبقائه بتغليفه الأصلي دون غسل أو تفصيل.",
        },
        {
          id: "how-to-return",
          question: "كيف أطلب إرجاع منتج؟",
          answer:
            "تواصل معنا عبر صفحة الاتصال مع ذكر رقم الطلب وسبب الإرجاع، وسنرد عليك بتعليمات الإرجاع.",
        },
        {
          id: "return-shipping",
          question: "من يتحمل تكلفة شحن الإرجاع؟",
          answer:
            "إذا كان الإرجاع بسبب عيب في القماش أو خطأ من المتجر فنحن نتحمل كامل تكاليف الشحن والإرجاع. أما إذا كان الإرجاع برغبتك دون وجود عيب فتكون تكلفة الشحن عليك.",
        },
        {
          id: "refund-time",
          question: "متى أسترد المبلغ بعد الإرجاع؟",
          answer:
            "يُعاد المبلغ فور استلام المنتج المرتجع وفحصه، وذلك خلال 7 أيام عمل.",
        },
      ],
    },
    {
      id: "payment",
      title: "الدفع",
      items: [
        {
          id: "methods",
          question: "ما هي طرق الدفع المتاحة؟",
          answer:
            "نقبل الدفع عبر: التحويل البنكي، بطاقات الائتمان (فيزا، ماستركارد)، مدى، والدفع عند الاستلام (في مدن محددة).",
        },
        {
          id: "secure",
          question: "هل الدفع الإلكتروني آمن؟",
          answer:
            "نعم، جميع عمليات الدفع مشفرة ومحمية ببروتوكول SSL. نحن لا نخزن بيانات بطاقتك على خوادمنا، بل تتم المعالجة عبر بوابات دفع معتمدة وآمنة.",
        },
      ],
    },
  ],
  contactTitle: "تحتاج مساعدة إضافية؟",
  contactText: "فريقنا متواجد للإجابة على جميع استفساراتك",
  contactButton: "تواصل معنا",
};

export const DEFAULT_LEGAL_CONTENT: LegalContent = {
  shipping: shippingDefault,
  privacy: privacyDefault,
  faq: faqDefault,
  pages: [],
};

/** مستند فارغ لصفحة جديدة */
export const emptyLegalDocument = (title = ""): LegalDocument => ({
  title,
  subtitle: "",
  sections: [],
  contactTitle: "",
  contactText: "",
  contactButton: "",
  lastUpdated: "",
});

/**
 * قوالب "إضافة صفحة" في اللوحة. القالب نقطة بداية تُنسخ مرة واحدة عند
 * الإضافة، لا رابط دائم: بعد الإضافة يصبح النص ملك الصفحة ويحرره الأدمن.
 */
export interface LegalPageTemplate {
  id: string;
  label: string;
  description: string;
  slug: string;
  doc: LegalDocument;
}

export const LEGAL_PAGE_TEMPLATES: LegalPageTemplate[] = [
  {
    id: "blank",
    label: "صفحة فارغة",
    description: "ابدأ من الصفر: عنوان ومسار، ثم أضف الأقسام بنفسك.",
    slug: "",
    doc: emptyLegalDocument("صفحة جديدة"),
  },
  {
    id: "returns",
    label: "سياسة الاسترجاع والاستبدال",
    description:
      "النص المعتمد لضوابط الاسترجاع والاستبدال — عدّله كما تشاء بعد الإضافة.",
    slug: "returns",
    doc: returnsTemplate,
  },
];

/** نسخة عميقة — حتى لا يعدّل محرر اللوحة الثوابت الافتراضية نفسها */
export const cloneLegalContent = <T>(value: T): T =>
  JSON.parse(JSON.stringify(value)) as T;

/** يكمل حقول مستند قادم من Firestore حتى لا ينهار العرض على حقل ناقص */
const normalizeDoc = (
  stored: Partial<LegalDocument> | null | undefined,
): LegalDocument => ({
  title: stored?.title ?? "",
  subtitle: stored?.subtitle ?? "",
  sections: Array.isArray(stored?.sections)
    ? stored.sections.map((raw, index) => {
        const s = (raw ?? {}) as Partial<LegalSection>;
        return {
          id: s.id || `section-${index}`,
          heading: s.heading ?? "",
          body: s.body ?? "",
          listType:
            s.listType === "ul" || s.listType === "ol" ? s.listType : "none",
          items: Array.isArray(s.items)
            ? s.items.filter((item): item is string => typeof item === "string")
            : [],
          highlight: s.highlight ?? "",
        };
      })
    : [],
  contactTitle: stored?.contactTitle ?? "",
  contactText: stored?.contactText ?? "",
  contactButton: stored?.contactButton ?? "",
  lastUpdated: stored?.lastUpdated ?? "",
});

/**
 * صفحات الأدمن كما تُقرأ من Firestore. لا نص افتراضي يسندها، فأي حقل ناقص
 * يُكمَّل هنا، والصفحة بلا slug صالح تُستبعد (مسار لا يمكن الوصول إليه).
 */
export const normalizeCustomPages = (stored: unknown): LegalCustomPage[] => {
  if (!Array.isArray(stored)) return [];
  return stored
    .map((raw, index): LegalCustomPage | null => {
      if (!raw || typeof raw !== "object") return null;
      const entry = raw as Partial<LegalCustomPage>;
      const slug = normalizeSlug(String(entry.slug ?? ""));
      if (!slug || RESERVED_SLUGS.includes(slug)) return null;
      const doc = normalizeDoc(entry.doc);
      return {
        id: entry.id || `page-${index}`,
        slug,
        label: entry.label || doc.title || slug,
        // الصفحات القديمة قبل إضافة الحقل تظهر في التذييل
        showInFooter: entry.showInFooter !== false,
        doc,
      };
    })
    .filter((page): page is LegalCustomPage => page !== null)
    // slug مكرر يعني مساراً واحداً بصفحتين؛ الأولى تفوز
    .filter(
      (page, index, all) =>
        all.findIndex((other) => other.slug === page.slug) === index,
    );
};

/**
 * يدمج ما هو محفوظ في Firestore فوق الافتراضي.
 * مستند ناقص (مثلاً حُفظت صفحة الشحن وحدها) يجب ألا يُفرغ بقية الصفحات.
 * أما `pages` فلا افتراضي لها: المحفوظ وحده هو المصدر، وغيابه = لا صفحات.
 */
export const mergeLegalContent = (
  stored: Partial<LegalContent> | null | undefined,
): LegalContent => {
  const base = cloneLegalContent(DEFAULT_LEGAL_CONTENT);
  if (!stored) return base;
  return {
    shipping: stored.shipping
      ? { ...base.shipping, ...stored.shipping }
      : base.shipping,
    privacy: stored.privacy ? { ...base.privacy, ...stored.privacy } : base.privacy,
    faq: stored.faq ? { ...base.faq, ...stored.faq } : base.faq,
    pages: normalizeCustomPages(stored.pages),
  };
};
