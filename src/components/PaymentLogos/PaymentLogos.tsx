import type { PaymentLogo } from "../../constants/paymentGateways";
import "./PaymentLogos.css";

interface Props {
  logos: readonly PaymentLogo[];
  /** وصف الصف لقارئ الشاشة */
  label?: string;
}

/** صف شعارات طرق الدفع: التذييل والسلة وملخص الطلب في الـ checkout. */
const PaymentLogos: React.FC<Props> = ({
  logos,
  label = "طرق الدفع المدعومة",
}) => (
  <ul className="payment-logos" aria-label={label}>
    {logos.map((logo) => (
      <li key={logo.src} className={logo.shape && `pay-${logo.shape}`}>
        <img
          src={logo.src}
          alt={logo.alt}
          title={logo.alt}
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
);

export default PaymentLogos;
