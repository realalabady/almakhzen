import React from "react";
import { Link } from "react-router-dom";
import { useStore } from "../../store/useStore";
import "./Footer.css";

const SERVICE =
  "شحن ٢-٥ أيام عمل لكل مناطق المملكة، ومجاني فوق ٥٠٠ ر.س. استبدال أو استرجاع خلال ٧ أيام على المنتج بحالته الأصلية.";

// السجل التجاري — من businessInfo (الإعدادات)، وقيمه الافتراضية هي أرقام شهادة
// وزارة التجارة في src/config/business.ts. مصدر واحد مع الفاتورة، فلا يختلف
// التذييل عن المستند المطبوع.
const SHOP_LINKS = [
  { to: "/products?category=phones", label: "جوالات" },
  { to: "/products?category=tablets", label: "ايباد وتابلت" },
  { to: "/products?category=chargers", label: "الشواحن والمنصات" },
  { to: "/products?category=cases", label: "كفرات وحمايات" },
  { to: "/products?category=dashcams", label: "داش كام وملحقاتها" },
  { to: "/products?category=offers", label: "العروض والتخفيضات" },
];

const Footer: React.FC = () => {
  const { storeInfo, businessInfo } = useStore();
  const storeName = storeInfo.storeName || "ترفي";
  const crNumber = businessInfo.crNumber;
  const crUnified = businessInfo.crUnifiedNumber;
  const crVerifyUrl = businessInfo.crVerifyUrl;

  return (
    <footer className="footer band">
      <div className="footer-service">
        <div className="container">
          <p>{SERVICE}</p>
        </div>
      </div>

      <div className="footer-main">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-section footer-brand">
              <h3 className="footer-wordmark display">{storeName}</h3>
              <p className="footer-about">
                متجر إلكترونيات: جوالات أصلية، تابلت، شواحن سريعة، كفرات
                وحمايات، داش كام ومنتجات ذكية — بمواصفات مكتوبة وأسعار واضحة.
              </p>
              <div className="footer-social">
                <a href="https://instagram.com" target="_blank" rel="noreferrer">
                  إنستقرام
                </a>
                <a href="https://x.com" target="_blank" rel="noreferrer">
                  إكس
                </a>
                <a href="https://wa.me/" target="_blank" rel="noreferrer">
                  واتساب
                </a>
              </div>
            </div>

            <div className="footer-section">
              <h4 className="footer-title meta">الأقسام</h4>
              <ul className="footer-links">
                {SHOP_LINKS.map((l) => (
                  <li key={l.label}>
                    <Link to={l.to}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="footer-section">
              <h4 className="footer-title meta">المتجر</h4>
              <ul className="footer-links">
                <li>
                  <Link to="/about">عن ترفي</Link>
                </li>
                <li>
                  <Link to="/contact">تواصل</Link>
                </li>
                <li>
                  <Link to="/faq">أسئلة متكررة</Link>
                </li>
                <li>
                  <Link to="/shipping">الشحن</Link>
                </li>
                <li>
                  <Link to="/returns">الاسترجاع</Link>
                </li>
                <li>
                  <Link to="/privacy">الخصوصية</Link>
                </li>
              </ul>
            </div>

            <div className="footer-section">
              <h4 className="footer-title meta">تواصل</h4>
              <ul className="footer-contact">
                <li>{storeInfo.storeAddress || "المملكة العربية السعودية"}</li>
                {storeInfo.storePhone && (
                  <li>
                    <a
                      href={`tel:${storeInfo.storePhone.replace(/\s+/g, "")}`}
                      dir="ltr"
                    >
                      <bdi dir="ltr">{storeInfo.storePhone}</bdi>
                    </a>
                  </li>
                )}
                {storeInfo.storeEmail && (
                  <li>
                    <a href={`mailto:${storeInfo.storeEmail}`}>
                      {storeInfo.storeEmail}
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div className="footer-cr">
        <div className="container footer-cr-inner">
          <a
            className="footer-cr-qr"
            href={crVerifyUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`التحقق من السجل التجاري رقم ${crNumber} لدى المركز السعودي للأعمال`}
          >
            <img src="/images/cr-qr.svg" alt="" width={104} height={104} />
          </a>

          <div className="footer-cr-body">
            <img
              className="footer-cr-logo"
              src="/images/sbc-logo.svg"
              alt="المركز السعودي للتنافسية والأعمال"
              width={247}
              height={48}
            />
            <dl className="footer-cr-nums">
              <div>
                <dt>السجل التجاري</dt>
                <dd>{crNumber}</dd>
              </div>
              <div>
                <dt>الرقم الوطني الموحد</dt>
                <dd>{crUnified}</dd>
              </div>
            </dl>
          </div>

          <a
            className="footer-cr-verify"
            href={crVerifyUrl}
            target="_blank"
            rel="noreferrer"
          >
            تحقّق من السجل لدى المركز السعودي للأعمال
          </a>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-content">
          <p className="meta">
            © {new Date().getFullYear()} {storeName} · جميع الحقوق محفوظة
          </p>
          <p className="meta footer-line">تقنية بدون تعقيد</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
