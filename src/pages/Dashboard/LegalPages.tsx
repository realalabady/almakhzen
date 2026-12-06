import React, { useEffect, useMemo, useState } from "react";
import {
  Save,
  Loader,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  RotateCcw,
  ExternalLink,
  FileText,
  FilePlus2,
  Link2,
  Truck,
  ShieldCheck,
  HelpCircle,
  X,
} from "lucide-react";
import { useToast } from "../../components/Toast/Toast";
import { getLegalContent, updateLegalContent } from "../../services/firestore";
import { invalidateLegalContentCache } from "../../hooks/useLegalContent";
import {
  DEFAULT_LEGAL_CONTENT,
  LEGAL_PAGE_META,
  LEGAL_PAGE_TEMPLATES,
  cloneLegalContent,
  mergeLegalContent,
  normalizeSlug,
  slugError,
  type FaqCategory,
  type LegalContent,
  type LegalCustomPage,
  type LegalDocKey,
  type LegalDocument,
  type LegalFixedKey,
  type LegalListType,
  type LegalPageTemplate,
  type LegalSection,
} from "../../data/legalContent";
import "./LegalPages.css";

/**
 * الصفحة فيها نوعان من التبويبات:
 *   • fixed: الصفحات الثابتة التي لها مسار في App.tsx (الشحن، الخصوصية، الأسئلة).
 *   • page: صفحة أنشأها الأدمن — مسارها (slug) من كتابته، ويخدمها `/:slug`.
 */
type Tab = { kind: "fixed"; key: LegalFixedKey } | { kind: "page"; id: string };

const FIXED_TABS: { key: LegalFixedKey; icon: typeof FileText }[] = [
  { key: "shipping", icon: Truck },
  { key: "privacy", icon: ShieldCheck },
  { key: "faq", icon: HelpCircle },
];

const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const emptySection = (): LegalSection => ({
  id: newId("section"),
  heading: "قسم جديد",
  body: "",
  listType: "none",
  items: [],
  highlight: "",
});

/** نقل عنصر داخل مصفوفة؛ يعيد نفس المصفوفة إذا كانت الوجهة خارج الحدود */
const move = <T,>(list: T[], index: number, delta: number): T[] => {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
};

/**
 * تنقية أثناء الكتابة: تمنع ما لا يصلح في الرابط لكنها لا تحذف الشرطة في
 * نهاية النص، وإلا تعذّر كتابة "return-policy" حرفاً حرفاً. التطبيع الكامل
 * (normalizeSlug) يجري عند مغادرة الحقل.
 */
const liveSlug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9؀-ۿ-]/g, "");

/** مسار فريد مبني على القالب: "returns" مأخوذ ⇒ "returns-2" */
const uniqueSlug = (base: string, taken: string[]): string => {
  const seed = normalizeSlug(base);
  if (!seed) return "";
  if (!taken.includes(seed)) return seed;
  for (let i = 2; i < 100; i += 1) {
    const candidate = `${seed}-${i}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return newId(seed);
};

const LegalPages: React.FC = () => {
  const { showToast } = useToast();
  const [content, setContent] = useState<LegalContent>(() =>
    cloneLegalContent(DEFAULT_LEGAL_CONTENT),
  );
  const [activeTab, setActiveTab] = useState<Tab>({
    kind: "fixed",
    key: "shipping",
  });
  const [picker, setPicker] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // تُحمّل مرة واحدة (getDoc لا onSnapshot): اشتراك حي أثناء الكتابة يعني أن
  // حفظك الخاص يعيد كتابة ما تحت يدك ويفقد ما لم يُحفظ بعد.
  useEffect(() => {
    const load = async () => {
      try {
        const stored = await getLegalContent();
        const merged = mergeLegalContent(stored);
        setContent(merged);
        setSavedSnapshot(JSON.stringify(merged));
      } catch (error) {
        console.error("Error loading legal content:", error);
        showToast("تعذّر تحميل محتوى الصفحات القانونية", "error");
        setSavedSnapshot(
          JSON.stringify(cloneLegalContent(DEFAULT_LEGAL_CONTENT)),
        );
      } finally {
        setLoading(false);
      }
    };
    load();
    // showToast ثابت من الـ context؛ التحميل مرة واحدة عند فتح الصفحة.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isDirty = useMemo(
    () => !loading && JSON.stringify(content) !== savedSnapshot,
    [content, savedSnapshot, loading],
  );

  // تحذير عند مغادرة الصفحة وفيها تعديلات غير محفوظة
  useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const activePage: LegalCustomPage | undefined =
    activeTab.kind === "page"
      ? content.pages.find((page) => page.id === activeTab.id)
      : undefined;

  // التبويب المختار قد يُحذف (زر الحذف) — نرجع إلى أول صفحة ثابتة
  useEffect(() => {
    if (activeTab.kind === "page" && !activePage) {
      setActiveTab({ kind: "fixed", key: "shipping" });
    }
  }, [activeTab, activePage]);

  /** خطأ المسار لكل صفحة، إن وُجد — يُستعمل في العرض وفي منع الحفظ */
  const slugErrors = useMemo(() => {
    const map = new Map<string, string>();
    content.pages.forEach((page) => {
      const others = content.pages
        .filter((other) => other.id !== page.id)
        .map((other) => normalizeSlug(other.slug));
      const error = slugError(normalizeSlug(page.slug), others);
      if (error) map.set(page.id, error);
    });
    return map;
  }, [content.pages]);

  const previewPath =
    activeTab.kind === "fixed"
      ? LEGAL_PAGE_META[activeTab.key].path
      : activePage && !slugErrors.has(activePage.id)
        ? `/${normalizeSlug(activePage.slug)}`
        : "";

  const activeLabel =
    activeTab.kind === "fixed"
      ? LEGAL_PAGE_META[activeTab.key].label
      : activePage?.label || "صفحة بلا اسم";

  const handleSave = async () => {
    // مسار غير صالح = صفحة لا يمكن للعميل الوصول إليها. نرفض الحفظ وننقل
    // الأدمن إلى الصفحة المعطوبة بدل أن ننشر مساراً مكسوراً.
    const broken = content.pages.find((page) => slugErrors.has(page.id));
    if (broken) {
      setActiveTab({ kind: "page", id: broken.id });
      showToast(slugErrors.get(broken.id) || "مسار صفحة غير صالح", "error");
      return;
    }

    setSaving(true);
    try {
      // نحفظ المسار مطبّعاً، لا كما كُتب: الرابط هو ما سيُنشر.
      const payload: LegalContent = {
        ...content,
        pages: content.pages.map((page) => ({
          ...page,
          slug: normalizeSlug(page.slug),
          label:
            page.label.trim() || page.doc.title || normalizeSlug(page.slug),
        })),
      };
      await updateLegalContent(payload);
      setContent(payload);
      setSavedSnapshot(JSON.stringify(payload));
      // التذييل وصفحات المتجر تقرأ من ذاكرة مشتركة — تُفرَّغ لترى الجديد
      invalidateLegalContentCache();
      showToast("تم حفظ الصفحات القانونية ونشرها في المتجر", "success");
    } catch (error) {
      console.error("Error saving legal content:", error);
      showToast("تعذّر الحفظ. تأكد من صلاحيات الأدمن ثم أعد المحاولة", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = () => {
    if (activeTab.kind !== "fixed") return;
    const key = activeTab.key;
    if (
      !window.confirm(
        `استعادة النص الافتراضي لصفحة "${LEGAL_PAGE_META[key].label}"؟ سيُستبدل ما هو مكتوب الآن في هذه الصفحة فقط، ولن يُنشر حتى تضغط "حفظ ونشر".`,
      )
    ) {
      return;
    }
    setContent((prev) => ({
      ...prev,
      [key]: cloneLegalContent(DEFAULT_LEGAL_CONTENT[key]),
    }));
    showToast("تمت استعادة النص الافتراضي — اضغط حفظ لنشره", "info");
  };

  // ==================== صفحات الأدمن ====================

  const addPage = (template: LegalPageTemplate) => {
    const taken = content.pages.map((page) => normalizeSlug(page.slug));
    const page: LegalCustomPage = {
      id: newId("page"),
      slug: uniqueSlug(template.slug, taken),
      label: template.id === "blank" ? "صفحة جديدة" : template.label,
      showInFooter: true,
      doc: cloneLegalContent(template.doc),
    };
    setContent((prev) => ({ ...prev, pages: [...prev.pages, page] }));
    setActiveTab({ kind: "page", id: page.id });
    setPicker(false);
    showToast(
      page.slug
        ? `أُضيفت الصفحة — مسارها /${page.slug}. اضغط "حفظ ونشر" لتظهر للعملاء`
        : 'أُضيفت الصفحة — اكتب مسارها ثم اضغط "حفظ ونشر"',
      "info",
    );
  };

  const patchPage = (id: string, patch: Partial<LegalCustomPage>) =>
    setContent((prev) => ({
      ...prev,
      pages: prev.pages.map((page) =>
        page.id === id ? { ...page, ...patch } : page,
      ),
    }));

  const deletePage = (page: LegalCustomPage) => {
    if (
      !window.confirm(
        `حذف صفحة "${page.label}" نهائياً؟ سيختفي المسار /${normalizeSlug(
          page.slug,
        )} من المتجر بعد الحفظ.`,
      )
    ) {
      return;
    }
    setContent((prev) => ({
      ...prev,
      pages: prev.pages.filter((item) => item.id !== page.id),
    }));
    setActiveTab({ kind: "fixed", key: "shipping" });
    showToast("حُذفت الصفحة — اضغط حفظ لنشر الحذف", "info");
  };

  // ==================== محرر الصفحات ذات الأقسام ====================
  // يعمل على أي LegalDocument: صفحة ثابتة أو صفحة أنشأها الأدمن. لذلك يأخذ
  // دوال التعديل بدل مفتاح داخل LegalContent.

  const renderDocEditor = (
    doc: LegalDocument,
    patchDoc: (patch: Partial<LegalDocument>) => void,
    setSections: (sections: LegalSection[]) => void,
  ) => {
    const patchSection = (index: number, patch: Partial<LegalSection>) =>
      setSections(
        doc.sections.map((section, i) =>
          i === index ? { ...section, ...patch } : section,
        ),
      );

    return (
      <>
        <div className="legal-admin-card">
          <div className="legal-admin-card-head">
            <FileText size={20} />
            <h2>رأس الصفحة</h2>
          </div>
          <div className="legal-admin-body">
            <div className="legal-admin-row">
              <div className="legal-admin-field">
                <label>عنوان الصفحة</label>
                <input
                  type="text"
                  value={doc.title}
                  onChange={(e) => patchDoc({ title: e.target.value })}
                />
              </div>
              <div className="legal-admin-field">
                <label>آخر تحديث</label>
                <input
                  type="text"
                  value={doc.lastUpdated}
                  placeholder="نوفمبر 2026"
                  onChange={(e) => patchDoc({ lastUpdated: e.target.value })}
                />
              </div>
            </div>
            <div className="legal-admin-field">
              <label>الوصف تحت العنوان</label>
              <input
                type="text"
                value={doc.subtitle}
                onChange={(e) => patchDoc({ subtitle: e.target.value })}
              />
            </div>
          </div>
        </div>

        {doc.sections.length === 0 && (
          <p className="legal-admin-empty">
            لا أقسام بعد. أضف أول قسم وستظهر الصفحة للعملاء بعنوانها وأقسامها.
          </p>
        )}

        {doc.sections.map((section, index) => (
          <div className="legal-admin-card" key={section.id}>
            <div className="legal-admin-card-head">
              <span className="legal-admin-index">{index + 1}</span>
              <h2 className="legal-admin-section-title">
                {section.heading || "قسم بلا عنوان"}
              </h2>
              <div className="legal-admin-actions">
                <button
                  type="button"
                  title="تحريك لأعلى"
                  disabled={index === 0}
                  onClick={() => setSections(move(doc.sections, index, -1))}
                >
                  <ChevronUp size={18} />
                </button>
                <button
                  type="button"
                  title="تحريك لأسفل"
                  disabled={index === doc.sections.length - 1}
                  onClick={() => setSections(move(doc.sections, index, 1))}
                >
                  <ChevronDown size={18} />
                </button>
                <button
                  type="button"
                  className="danger"
                  title="حذف القسم"
                  onClick={() => {
                    if (window.confirm("حذف هذا القسم؟")) {
                      setSections(doc.sections.filter((_, i) => i !== index));
                    }
                  }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            <div className="legal-admin-body">
              <div className="legal-admin-field">
                <label>عنوان القسم</label>
                <input
                  type="text"
                  value={section.heading}
                  onChange={(e) =>
                    patchSection(index, { heading: e.target.value })
                  }
                />
              </div>

              <div className="legal-admin-field">
                <label>
                  الفقرة
                  <span className="legal-admin-hint">
                    أحِط النص بـ ** لإبرازه، مثل: **7 أيام**
                  </span>
                </label>
                <textarea
                  rows={3}
                  value={section.body}
                  onChange={(e) =>
                    patchSection(index, { body: e.target.value })
                  }
                />
              </div>

              <div className="legal-admin-field">
                <label>نوع القائمة</label>
                <select
                  value={section.listType}
                  onChange={(e) =>
                    patchSection(index, {
                      listType: e.target.value as LegalListType,
                    })
                  }
                >
                  <option value="none">بدون قائمة</option>
                  <option value="ul">نقاط</option>
                  <option value="ol">خطوات مرقّمة</option>
                </select>
              </div>

              {section.listType !== "none" && (
                <div className="legal-admin-field">
                  <label>بنود القائمة</label>
                  {section.items.map((item, itemIndex) => (
                    <div className="legal-admin-item-row" key={itemIndex}>
                      <span className="legal-admin-bullet">
                        {section.listType === "ol" ? `${itemIndex + 1}.` : "•"}
                      </span>
                      <input
                        type="text"
                        value={item}
                        onChange={(e) =>
                          patchSection(index, {
                            items: section.items.map((value, i) =>
                              i === itemIndex ? e.target.value : value,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        className="danger"
                        title="حذف البند"
                        onClick={() =>
                          patchSection(index, {
                            items: section.items.filter(
                              (_, i) => i !== itemIndex,
                            ),
                          })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="legal-admin-add small"
                    onClick={() =>
                      patchSection(index, { items: [...section.items, ""] })
                    }
                  >
                    <Plus size={16} />
                    إضافة بند
                  </button>
                </div>
              )}

              <div className="legal-admin-field">
                <label>
                  ملاحظة مميزة
                  <span className="legal-admin-hint">
                    تظهر داخل صندوق ملوّن أسفل القسم — اتركها فارغة لإخفائها
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={section.highlight}
                  onChange={(e) =>
                    patchSection(index, { highlight: e.target.value })
                  }
                />
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="legal-admin-add"
          onClick={() => setSections([...doc.sections, emptySection()])}
        >
          <Plus size={18} />
          إضافة قسم جديد
        </button>

        <div className="legal-admin-card">
          <div className="legal-admin-card-head">
            <HelpCircle size={20} />
            <h2>صندوق التواصل في نهاية الصفحة</h2>
          </div>
          <div className="legal-admin-body">
            <div className="legal-admin-row">
              <div className="legal-admin-field">
                <label>العنوان</label>
                <input
                  type="text"
                  value={doc.contactTitle}
                  onChange={(e) => patchDoc({ contactTitle: e.target.value })}
                />
              </div>
              <div className="legal-admin-field">
                <label>نص الزر</label>
                <input
                  type="text"
                  value={doc.contactButton}
                  onChange={(e) => patchDoc({ contactButton: e.target.value })}
                />
              </div>
            </div>
            <div className="legal-admin-field">
              <label>النص التوضيحي</label>
              <input
                type="text"
                value={doc.contactText}
                onChange={(e) => patchDoc({ contactText: e.target.value })}
              />
            </div>
          </div>
        </div>
      </>
    );
  };

  /** بطاقة إعدادات صفحة الأدمن: الاسم، المسار، الظهور في التذييل، الحذف */
  const renderPageSettings = (page: LegalCustomPage) => {
    const error = slugErrors.get(page.id);
    return (
      <div className="legal-admin-card">
        <div className="legal-admin-card-head">
          <Link2 size={20} />
          <h2>إعدادات الصفحة ومسارها</h2>
          <div className="legal-admin-actions">
            <button
              type="button"
              className="danger"
              title="حذف الصفحة"
              onClick={() => deletePage(page)}
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>
        <div className="legal-admin-body">
          <div className="legal-admin-row">
            <div className="legal-admin-field">
              <label>
                اسم الصفحة
                <span className="legal-admin-hint">
                  يظهر في تذييل المتجر وفي هذه القائمة
                </span>
              </label>
              <input
                type="text"
                value={page.label}
                onChange={(e) => patchPage(page.id, { label: e.target.value })}
              />
            </div>
            <div className="legal-admin-field">
              <label>
                مسار الصفحة
                <span className="legal-admin-hint">
                  حروف إنجليزية صغيرة وأرقام وشرطات، مثل: returns
                </span>
              </label>
              <div className="legal-admin-slug">
                <span className="legal-admin-slug-prefix">/</span>
                <input
                  type="text"
                  value={page.slug}
                  placeholder="returns"
                  className={error ? "has-error" : ""}
                  onChange={(e) =>
                    patchPage(page.id, { slug: liveSlug(e.target.value) })
                  }
                  onBlur={(e) =>
                    patchPage(page.id, { slug: normalizeSlug(e.target.value) })
                  }
                />
              </div>
              {error ? (
                <p className="legal-admin-error">{error}</p>
              ) : (
                <p className="legal-admin-hint">
                  ستكون الصفحة على: /{normalizeSlug(page.slug)}
                </p>
              )}
            </div>
          </div>

          <label className="legal-admin-checkbox">
            <input
              type="checkbox"
              checked={page.showInFooter}
              onChange={(e) =>
                patchPage(page.id, { showInFooter: e.target.checked })
              }
            />
            <span>إظهار رابط الصفحة في تذييل المتجر</span>
          </label>
        </div>
      </div>
    );
  };

  // ==================== محرر الأسئلة الشائعة ====================

  const setFaqCategories = (categories: FaqCategory[]) =>
    setContent((prev) => ({ ...prev, faq: { ...prev.faq, categories } }));

  const patchCategory = (index: number, patch: Partial<FaqCategory>) =>
    setFaqCategories(
      content.faq.categories.map((category, i) =>
        i === index ? { ...category, ...patch } : category,
      ),
    );

  const renderFaqEditor = () => {
    const { faq } = content;
    return (
      <>
        <div className="legal-admin-card">
          <div className="legal-admin-card-head">
            <FileText size={20} />
            <h2>رأس الصفحة</h2>
          </div>
          <div className="legal-admin-body">
            <div className="legal-admin-field">
              <label>عنوان الصفحة</label>
              <input
                type="text"
                value={faq.title}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    faq: { ...prev.faq, title: e.target.value },
                  }))
                }
              />
            </div>
            <div className="legal-admin-field">
              <label>الوصف تحت العنوان</label>
              <input
                type="text"
                value={faq.subtitle}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    faq: { ...prev.faq, subtitle: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        </div>

        {faq.categories.map((category, catIndex) => (
          <div className="legal-admin-card" key={category.id}>
            <div className="legal-admin-card-head">
              <span className="legal-admin-index">{catIndex + 1}</span>
              <h2 className="legal-admin-section-title">
                {category.title || "تصنيف بلا اسم"}
              </h2>
              <div className="legal-admin-actions">
                <button
                  type="button"
                  title="تحريك لأعلى"
                  disabled={catIndex === 0}
                  onClick={() =>
                    setFaqCategories(move(faq.categories, catIndex, -1))
                  }
                >
                  <ChevronUp size={18} />
                </button>
                <button
                  type="button"
                  title="تحريك لأسفل"
                  disabled={catIndex === faq.categories.length - 1}
                  onClick={() =>
                    setFaqCategories(move(faq.categories, catIndex, 1))
                  }
                >
                  <ChevronDown size={18} />
                </button>
                <button
                  type="button"
                  className="danger"
                  title="حذف التصنيف"
                  onClick={() => {
                    if (window.confirm("حذف هذا التصنيف وكل أسئلته؟")) {
                      setFaqCategories(
                        faq.categories.filter((_, i) => i !== catIndex),
                      );
                    }
                  }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            <div className="legal-admin-body">
              <div className="legal-admin-field">
                <label>اسم التصنيف</label>
                <input
                  type="text"
                  value={category.title}
                  onChange={(e) =>
                    patchCategory(catIndex, { title: e.target.value })
                  }
                />
              </div>

              {category.items.map((item, itemIndex) => (
                <div className="legal-admin-qa" key={item.id}>
                  <div className="legal-admin-qa-head">
                    <span>سؤال {itemIndex + 1}</span>
                    <div className="legal-admin-actions">
                      <button
                        type="button"
                        title="تحريك لأعلى"
                        disabled={itemIndex === 0}
                        onClick={() =>
                          patchCategory(catIndex, {
                            items: move(category.items, itemIndex, -1),
                          })
                        }
                      >
                        <ChevronUp size={16} />
                      </button>
                      <button
                        type="button"
                        title="تحريك لأسفل"
                        disabled={itemIndex === category.items.length - 1}
                        onClick={() =>
                          patchCategory(catIndex, {
                            items: move(category.items, itemIndex, 1),
                          })
                        }
                      >
                        <ChevronDown size={16} />
                      </button>
                      <button
                        type="button"
                        className="danger"
                        title="حذف السؤال"
                        onClick={() =>
                          patchCategory(catIndex, {
                            items: category.items.filter(
                              (_, i) => i !== itemIndex,
                            ),
                          })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="السؤال"
                    value={item.question}
                    onChange={(e) =>
                      patchCategory(catIndex, {
                        items: category.items.map((value, i) =>
                          i === itemIndex
                            ? { ...value, question: e.target.value }
                            : value,
                        ),
                      })
                    }
                  />
                  <textarea
                    rows={3}
                    placeholder="الإجابة"
                    value={item.answer}
                    onChange={(e) =>
                      patchCategory(catIndex, {
                        items: category.items.map((value, i) =>
                          i === itemIndex
                            ? { ...value, answer: e.target.value }
                            : value,
                        ),
                      })
                    }
                  />
                </div>
              ))}

              <button
                type="button"
                className="legal-admin-add small"
                onClick={() =>
                  patchCategory(catIndex, {
                    items: [
                      ...category.items,
                      { id: newId("faq"), question: "", answer: "" },
                    ],
                  })
                }
              >
                <Plus size={16} />
                إضافة سؤال
              </button>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="legal-admin-add"
          onClick={() =>
            setFaqCategories([
              ...faq.categories,
              { id: newId("cat"), title: "تصنيف جديد", items: [] },
            ])
          }
        >
          <Plus size={18} />
          إضافة تصنيف جديد
        </button>

        <div className="legal-admin-card">
          <div className="legal-admin-card-head">
            <HelpCircle size={20} />
            <h2>صندوق التواصل في نهاية الصفحة</h2>
          </div>
          <div className="legal-admin-body">
            <div className="legal-admin-row">
              <div className="legal-admin-field">
                <label>العنوان</label>
                <input
                  type="text"
                  value={faq.contactTitle}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      faq: { ...prev.faq, contactTitle: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="legal-admin-field">
                <label>نص الزر</label>
                <input
                  type="text"
                  value={faq.contactButton}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      faq: { ...prev.faq, contactButton: e.target.value },
                    }))
                  }
                />
              </div>
            </div>
            <div className="legal-admin-field">
              <label>النص التوضيحي</label>
              <input
                type="text"
                value={faq.contactText}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    faq: { ...prev.faq, contactText: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        </div>
      </>
    );
  };

  // ==================== العرض ====================

  const renderActiveEditor = () => {
    if (activeTab.kind === "fixed") {
      if (activeTab.key === "faq") return renderFaqEditor();
      const key: LegalDocKey = activeTab.key;
      return renderDocEditor(
        content[key],
        (patch) =>
          setContent((prev) => ({
            ...prev,
            [key]: { ...prev[key], ...patch },
          })),
        (sections) =>
          setContent((prev) => ({
            ...prev,
            [key]: { ...prev[key], sections },
          })),
      );
    }

    if (!activePage) return null;
    const id = activePage.id;
    const patchDoc = (patch: Partial<LegalDocument>) =>
      setContent((prev) => ({
        ...prev,
        pages: prev.pages.map((page) =>
          page.id === id ? { ...page, doc: { ...page.doc, ...patch } } : page,
        ),
      }));
    return (
      <>
        {renderPageSettings(activePage)}
        {renderDocEditor(activePage.doc, patchDoc, (sections) =>
          patchDoc({ sections }),
        )}
      </>
    );
  };

  if (loading) {
    return (
      <div className="legal-admin-page">
        <div className="legal-admin-loading">
          <Loader className="spinner" size={28} />
          <p>جاري تحميل محتوى الصفحات...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="legal-admin-page">
      <div className="page-header">
        <div>
          <h1>الصفحات القانونية</h1>
          <p className="legal-admin-lead">
            كل ما تكتبه هنا يظهر مباشرة للعملاء في صفحات المتجر، ويمكنك إضافة
            صفحات جديدة بمسارها الخاص.
          </p>
        </div>
        <div className="legal-admin-head-actions">
          {isDirty && (
            <span className="legal-admin-dirty">تغييرات غير محفوظة</span>
          )}
          {previewPath && (
            <a
              className="btn btn-outline"
              href={previewPath}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={18} />
              معاينة الصفحة
            </a>
          )}
          {activeTab.kind === "fixed" && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleRestoreDefaults}
            >
              <RotateCcw size={18} />
              استعادة النص الافتراضي
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? (
              <Loader className="spinner" size={18} />
            ) : (
              <Save size={18} />
            )}
            حفظ ونشر
          </button>
        </div>
      </div>

      <div className="legal-admin-layout">
        <div className="legal-admin-tabs">
          <p className="legal-admin-tabs-title">صفحات المتجر الثابتة</p>
          {FIXED_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`tab-btn ${
                activeTab.kind === "fixed" && activeTab.key === tab.key
                  ? "active"
                  : ""
              }`}
              onClick={() => setActiveTab({ kind: "fixed", key: tab.key })}
            >
              <tab.icon size={20} />
              <span>{LEGAL_PAGE_META[tab.key].label}</span>
            </button>
          ))}

          <p className="legal-admin-tabs-title">صفحات أضفتها</p>
          {content.pages.length === 0 && (
            <p className="legal-admin-tabs-empty">
              لا صفحات بعد — أضف صفحة واختر مسارها.
            </p>
          )}
          {content.pages.map((page) => (
            <button
              key={page.id}
              type="button"
              className={`tab-btn ${
                activeTab.kind === "page" && activeTab.id === page.id
                  ? "active"
                  : ""
              }`}
              onClick={() => setActiveTab({ kind: "page", id: page.id })}
            >
              <FileText size={20} />
              <span className="legal-admin-tab-text">
                {page.label || "صفحة بلا اسم"}
                <small>
                  {slugErrors.has(page.id)
                    ? "مسار غير صالح"
                    : `/${normalizeSlug(page.slug)}`}
                </small>
              </span>
            </button>
          ))}

          <button
            type="button"
            className="legal-admin-add small full"
            onClick={() => setPicker(true)}
          >
            <FilePlus2 size={16} />
            إضافة صفحة جديدة
          </button>
        </div>

        <div className="legal-admin-content">
          <h2 className="legal-admin-active-title">{activeLabel}</h2>
          {renderActiveEditor()}
        </div>
      </div>

      {picker && (
        <div
          className="legal-admin-picker-backdrop"
          role="presentation"
          onClick={() => setPicker(false)}
        >
          <div
            className="legal-admin-picker"
            role="dialog"
            aria-modal="true"
            aria-label="إضافة صفحة جديدة"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="legal-admin-picker-head">
              <h3>إضافة صفحة جديدة</h3>
              <button
                type="button"
                title="إغلاق"
                onClick={() => setPicker(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="legal-admin-picker-lead">
              ابدأ من قالب جاهز أو من صفحة فارغة. المسار والعنوان والأقسام كلها
              قابلة للتعديل بعد الإضافة.
            </p>
            {LEGAL_PAGE_TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                className="legal-admin-template"
                onClick={() => addPage(template)}
              >
                <span className="legal-admin-template-label">
                  {template.label}
                  {template.slug && <small>/{template.slug}</small>}
                </span>
                <span className="legal-admin-template-desc">
                  {template.description}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default LegalPages;
