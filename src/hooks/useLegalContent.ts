import { useEffect, useState } from "react";
import { getLegalContent } from "../services/firestore";
import {
  DEFAULT_LEGAL_CONTENT,
  cloneLegalContent,
  mergeLegalContent,
  type LegalContent,
} from "../data/legalContent";

/**
 * قراءة واحدة مشتركة لمستند settings/legal.
 *
 * التذييل يستعمل نفس البيانات في كل صفحة من المتجر (روابط صفحات الأدمن)، فلو
 * قرأ كل مكوّن بنفسه صار لكل تنقّل قراءتان أو أكثر لمستند لا يتغير أثناء
 * التصفح. الوعد يُحفظ هنا فيُقرأ المستند مرة واحدة لكل تحميل للصفحة.
 */
let cache: Promise<LegalContent> | null = null;

const loadLegalContent = (): Promise<LegalContent> => {
  if (!cache) {
    cache = getLegalContent()
      .then((stored) => mergeLegalContent(stored))
      .catch((error) => {
        // قبل نشر قواعد settings/legal تعود القراءة بـ permission-denied.
        // الصفحة تبقى على النص الافتراضي بدل أن تنهار.
        console.error(
          "[Legal] تعذّرت قراءة settings/legal، سيُعرض النص الافتراضي:",
          error instanceof Error ? error.message : error,
        );
        // لا نُبقي وعداً فاشلاً في الذاكرة: تنقّل تالٍ يستحق محاولة جديدة.
        cache = null;
        return cloneLegalContent(DEFAULT_LEGAL_CONTENT);
      });
  }
  return cache;
};

/** تُستدعى بعد الحفظ من اللوحة حتى يرى الأدمن نصه الجديد بلا إعادة تحميل */
export const invalidateLegalContentCache = () => {
  cache = null;
};

export interface LegalContentState {
  content: LegalContent;
  /** false قبل وصول المستند — صفحة الأدمن تحتاجها حتى لا تُظهر 404 قبل القراءة */
  loaded: boolean;
}

/**
 * محتوى الصفحات القانونية كما يراه الزائر، مع حالة التحميل.
 *
 * يبدأ بالنص الافتراضي فوراً (لا وميض صفحة فارغة ولا انتظار الشبكة)، ثم
 * يستبدله بما حفظه الأدمن من لوحة التحكم. الصفحات التي ينشئها الأدمن
 * (content.pages) لا يسندها نص افتراضي، فهي فارغة حتى يصل المستند — ومن هنا
 * الحاجة إلى `loaded`.
 */
export const useLegalContentState = (): LegalContentState => {
  const [state, setState] = useState<LegalContentState>(() => ({
    content: cloneLegalContent(DEFAULT_LEGAL_CONTENT),
    loaded: false,
  }));

  useEffect(() => {
    let active = true;
    loadLegalContent().then((content) => {
      if (active) setState({ content, loaded: true });
    });
    return () => {
      active = false;
    };
  }, []);

  return state;
};

/** المحتوى وحده — للصفحات الثابتة التي لها نص افتراضي يُعرض أثناء القراءة */
export const useLegalContent = (): LegalContent => useLegalContentState().content;
