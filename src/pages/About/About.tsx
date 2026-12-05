import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../../store/useStore";
import { useReveal } from "../../hooks/useReveal";
import "./About.css";

// كيف نختار المنتج — معايير لا شعارات.
const CRITERIA = [
  {
    k: "الأصالة",
    v: "لا ندرج منتجاً إلا من مورّد معروف، ونكتب الضمان ومدّته في صفحة المنتج. المقلّد لا يدخل المتجر مهما كان هامشه.",
  },
  {
    k: "المواصفة كاملة",
    v: "السعة، قدرة الشحن بالواط، المنفذ، التوافق، ومدة البطارية — مكتوبة بالأرقام قبل الشراء، لا بعبارات عامة.",
  },
  {
    k: "السعر الواضح",
    v: "السعر النهائي ظاهر، والخصم محسوب من السعر السابق الحقيقي. الدفع المرن (تابي وتمارا) متاح على المؤهّل منها.",
  },
  {
    k: "ما بعد البيع",
    v: "استبدال أو استرجاع خلال ٧ أيام بالحالة الأصلية، ودعم فني يجيب قبل الشراء وبعده.",
  },
];

const About: React.FC = () => {
  const { storeInfo } = useStore();
  const storeName = storeInfo.storeName || "المخزن الخاص";
  const revealRef = useReveal<HTMLDivElement>();

  return (
    <div className="about-page" ref={revealRef}>
      <section className="about-hero">
        <div className="container about-hero-grid">
          <div className="reveal">
            <span className="meta about-eyebrow">عن {storeName}</span>
            <h1 className="display about-title">
              نبيع التقنية بمواصفتها، لا بوصفها
            </h1>
            <p className="about-lede">
              {storeName} متجر إلكترونيات: جوالات، تابلت، شواحن ومنصات، كفرات
              وحمايات، داش كام ومنتجات ذكية. نختار المنتج، ونكتب مواصفته
              وضمانه كما هي، ثم نترك القرار لك.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="fold-rule" />
          <div className="criteria">
            <h2 className="display criteria-title">كيف نختار المنتج</h2>
            <dl className="criteria-list">
              {CRITERIA.map((c) => (
                <div key={c.k} className="criteria-row reveal">
                  <dt className="criteria-key display">{c.k}</dt>
                  <dd className="criteria-value">{c.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container about-close">
          <div className="reveal">
            <h2 className="display">
              الجهاز يُشترى مرة، ويُستعمل كل يوم
            </h2>
            <p>
              لذلك لا نستعجل التشكيلة. ندخل المنتج إذا استحق، ونخرجه إذا نزل
              مستواه أو تكرّرت شكاواه. إن لم تجد ما تبحث عنه، اسأل — غالباً
              نعرف أين نجده.
            </p>
            <div className="about-actions">
              <Link to="/products" className="btn btn-primary btn-lg">
                تصفّح المنتجات
              </Link>
              <Link to="/contact" className="btn btn-secondary btn-lg">
                اسألنا
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default About;
