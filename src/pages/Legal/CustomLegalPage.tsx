import React from "react";
import { useParams } from "react-router-dom";
import NotFound from "../NotFound/NotFound";
import LegalDocumentView from "./LegalDocumentView";
import { useLegalContentState } from "../../hooks/useLegalContent";
import { normalizeSlug } from "../../data/legalContent";
import "./Legal.css";

/**
 * الصفحات التي ينشئها الأدمن من لوحة التحكم (/dashboard/legal).
 *
 * المسار `/:slug` في App.tsx هو آخر مسار قبل 404، ويقل في الأولوية عن كل
 * مسار ثابت (/cart، /products ...)، فلا يسرق صفحة من المتجر. ما يصل هنا هو
 * أي عنوان من مستوى واحد لم يطابق مساراً ثابتاً: إن وُجد له slug في
 * settings/legal.pages عُرض، وإلا فهو 404 حقيقي.
 */
const CustomLegalPage: React.FC = () => {
  const { slug = "" } = useParams<{ slug: string }>();
  const { content, loaded } = useLegalContentState();

  const page = content.pages.find((p) => p.slug === normalizeSlug(slug));

  // قبل وصول المستند لا نعرف إن كانت الصفحة موجودة. إظهار 404 ثم استبدالها
  // بالمحتوى وميضٌ مزعج، والأسوأ أنه 404 يراه محرك البحث.
  if (!loaded && !page) {
    return (
      <div className="legal-page">
        <div className="legal-loading" role="status" aria-live="polite">
          <span className="legal-spinner" />
          <p>جاري تحميل الصفحة...</p>
        </div>
      </div>
    );
  }

  if (!page) return <NotFound />;

  return <LegalDocumentView doc={page.doc} />;
};

export default CustomLegalPage;
