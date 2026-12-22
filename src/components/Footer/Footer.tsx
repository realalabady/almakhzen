import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Smartphone, Phone, MessageCircle, ScanLine } from "lucide-react";
import { useStore, DEFAULT_STORE_INFO } from "../../store/useStore";
import { DEFAULT_BUSINESS_INFO, crVerifyLink } from "../../config/business";
import { useLegalContent } from "../../hooks/useLegalContent";
import { getSettings } from "../../services/firestore";
import {
  PAYMENT_GATEWAYS,
  paymentMethodLogo,
} from "../../constants/paymentGateways";
import type { PublicGatewayStatusMap } from "../../constants/paymentGateways";
import "./Footer.css";

// علامات المنصّات مرسومة هنا مباشرة: lucide لم يعد يوزّع أيقونات العلامات.
const TIKTOK =
  "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z";
const X_MARK =
  "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";
const INSTAGRAM =
  "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z";

const SOCIAL = [
  {
    label: "تيك توك",
    href: "https://www.tiktok.com/@almakhzan.al5as",
    path: TIKTOK,
  },
  { label: "إكس", href: "https://x.com/almakhzan_al5as", path: X_MARK },
  {
    label: "انستقرام",
    href: "https://www.instagram.com/almakhzan_al5as",
    path: INSTAGRAM,
  },
];

// الروابط الثابتة فقط. سياسة الاسترجاع وأي صفحة قانونية أخرى يضيفها الأدمن
// من لوحة التحكم (/dashboard/legal) وتُضاف هنا تلقائياً عند تفعيل
// "إظهار في تذييل المتجر" — لذلك لا يوجد /returns مكتوب هنا.
const PAGES = [
  { to: "/about", label: "من نحن - المخزن الخاص" },
  { to: "/privacy", label: "سياسة الاستخدام والخصوصية" },
];

const PAYMENTS = [
  { src: "/images/payment/mada.png", label: "مدى" },
  { src: "/images/payment/credit_card.png", label: "فيزا وماستركارد" },
  { src: "/images/payment/stc_pay.png", label: "STC Pay" },
  { src: "/images/payment/apple_pay.png", label: "Apple Pay" },
];

interface FooterPayment {
  src: string;
  label: string;
}

/**
 * شعارات الطرق المتاحة فعلاً في هذا المتجر — لا نُعلن طريقة لا يستطيع
 * العميل استخدامها:
 *  - إمكان: إن كانت مفعّلة في payment.methods (الـ checkout يُلحقها إن غابت).
 *  - البوابات (MIS Pay): connected ∧ enabled !== false، نفس شرط الـ checkout
 *    دون الحد الأدنى. تُقرأ طازجة: بوابة فُصلت تختفي من التذييل أيضاً.
 */
function useFooterPaymentLogos(): FooterPayment[] {
  const [extra, setExtra] = useState<FooterPayment[]>([]);
  useEffect(() => {
    let alive = true;
    getSettings()
      .then((s) => {
        const methods = (s?.payment?.methods ?? []) as {
          id: string;
          enabled: boolean;
        }[];
        const emkan = methods.find((m) => m.id === "emkan");
        const ids: string[] = [];
        if (!emkan || emkan.enabled) ids.push("emkan");
        const status =
          (s as { paymentGateways?: PublicGatewayStatusMap } | null)
            ?.paymentGateways || {};
        for (const g of PAYMENT_GATEWAYS) {
          const st = status[g.id];
          if (st?.connected && st.enabled !== false && !ids.includes(g.id)) {
            ids.push(g.id);
          }
        }
        const logos = ids
          .map((id) => paymentMethodLogo(id))
          .filter((l): l is { src: string; alt: string } => !!l)
          .map((l) => ({ src: l.src, label: l.alt }));
        if (alive) setExtra(logos);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return [...PAYMENTS, ...extra];
}

const Footer: React.FC = () => {
  const { storeInfo, businessInfo } = useStore();
  const legal = useLegalContent();
  const payments = useFooterPaymentLogos();
  // صفحات الأدمن المختارة للظهور في التذييل، بعد الروابط الثابتة
  const adminPages = legal.pages
    .filter((page) => page.showInFooter)
    .map((page) => ({ to: `/${page.slug}`, label: page.label }));
  const storeName = storeInfo.storeName || "المخزن الخاص";
  const phone = storeInfo.storePhone || DEFAULT_STORE_INFO.storePhone;
  const digits = phone.replace(/[^\d]/g, "");
  // إعدادات Firestore قد تصل بحقول فارغة قبل أول حفظ من اللوحة؛ عندها نعرض
  // قيم الشهادة الافتراضية بدل إخفاء السجل التجاري كلياً.
  const crNumber = businessInfo.crNumber || DEFAULT_BUSINESS_INFO.crNumber;
  const crVerifyUrl = crVerifyLink(
    businessInfo.crVerifyUrl || DEFAULT_BUSINESS_INFO.crVerifyUrl,
  );

  return (
    <footer className="footer band">
      <div className="container footer-grid">
        <div className="footer-brand">
          <img
            className="footer-logo"
            src="/logo-white.webp"
            alt={storeName}
            width={200}
            height={200}
          />
          <p className="footer-about">
            متجر إلكترونيات يوفر جوالات أصلية، شواحن سريعة، سماعات، داش كام
            وإكسسوارات تقنية بأسعار منافسة وجودة مضمونة. تسوق أحدث منتجات
            التقنية بسهولة وأمان.
          </p>
        </div>

        <div>
          <h4 className="footer-title">روابط مهمة</h4>
          <ul className="footer-links">
            {[...PAGES, ...adminPages].map((p) => (
              <li key={p.to}>
                <Link to={p.to}>{p.label}</Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="footer-title">تواصل معنا</h4>
          <ul className="footer-contact">
            <li>
              <a href={`tel:${digits}`}>
                <Smartphone size={18} />
                <span>
                  <small>الجوال</small>
                  <bdi dir="ltr">{phone}</bdi>
                </span>
              </a>
            </li>
            <li>
              <a href={`tel:${digits}`}>
                <Phone size={18} />
                <span>
                  <small>الهاتف</small>
                  <bdi dir="ltr">{digits}</bdi>
                </span>
              </a>
            </li>
            <li>
              <a
                href={`https://api.whatsapp.com/send?phone=${digits}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={18} />
                <span>
                  <small>واتساب</small>
                  <bdi dir="ltr">{phone}</bdi>
                </span>
              </a>
            </li>
          </ul>

          <div className="footer-social">
            {SOCIAL.map((s) => (
              <a
                key={s.href}
                href={s.href}
                target="_blank"
                rel="noreferrer"
                aria-label={s.label}
                title={s.label}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="17"
                  height="17"
                  aria-hidden="true"
                >
                  <path fill="currentColor" d={s.path} />
                </svg>
              </a>
            ))}
          </div>
        </div>

        {crNumber && (
          <div className="footer-cr">
            <h4 className="footer-title">السجل التجاري</h4>
            <div className="footer-cr-row">
              <div>
                <img
                  className="footer-sbc"
                  src="/images/sbc-logo.svg"
                  alt="المركز السعودي للتنافسية والأعمال"
                  width={247}
                  height={48}
                  loading="lazy"
                />
                <p className="footer-cr-num">{crNumber}</p>
              </div>
              {crVerifyUrl && (
              <a
                className="footer-cr-qr"
                href={crVerifyUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`التحقق من السجل التجاري ${crNumber} لدى المركز السعودي للتنافسية والأعمال`}
              >
                {/* shortcut: الباركود يُرسم من خدمة خارجية بدل حزمة QR محلية،
                    فيبقى صحيحاً إذا غيّر المسؤول الرابط من اللوحة.
                    استبدلها بحزمة محلية إن لزم العمل دون إنترنت خارجي. */}
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=4&data=${encodeURIComponent(
                    crVerifyUrl,
                  )}`}
                  alt=""
                  width={128}
                  height={128}
                  loading="lazy"
                />
                <span className="footer-cr-scan">
                  <ScanLine size={13} aria-hidden="true" />
                  امسح للتحقق من المتجر
                </span>
              </a>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-content">
          <p>
            جميع الحقوق محفوظة | {new Date().getFullYear()} {storeName}
          </p>
          <ul className="footer-pay" aria-label="طرق الدفع المتاحة">
            {payments.map((p) => (
              <li key={p.src}>
                <img
                  src={p.src}
                  alt={p.label}
                  title={p.label}
                  loading="lazy"
                  decoding="async"
                  // شعار بوابة لم يصل ملفه الرسمي بعد: نُخفي الخانة بدل صورة مكسورة.
                  onError={(e) => {
                    const li = e.currentTarget.parentElement;
                    if (li) li.style.display = "none";
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
