import React, { useEffect } from "react";
import { X } from "lucide-react";
import PhoneAuthForm from "../PhoneAuth/PhoneAuthForm";
import "./SignInModal.css";

interface SignInModalProps {
  title: string;
  onClose: () => void;
}

/**
 * نافذة دخول عائمة فوق الصفحة مع تمويه ما خلفها.
 *
 * ليست <dialog> أصلية عمداً: showModal() يعطّل كل ما خارجها، وتحدّي reCAPTCHA
 * الذي يسبق رسالة SMS يُضاف إلى body فيختفي تحتها ولا يُضغط. لذلك من يعرضها
 * يضع `inert` على محتواه هو، وطبقتها أدنى من طبقة reCAPTCHA.
 */
const SignInModal: React.FC<SignInModalProps> = ({ title, onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // لا تمرير للصفحة تحت النافذة
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div className="signin-overlay">
      <div
        className="signin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-modal-title"
      >
        <button
          type="button"
          className="signin-close"
          onClick={onClose}
          aria-label="إغلاق والعودة للسلة"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <PhoneAuthForm
          mode="login"
          title={title}
          titleId="signin-modal-title"
          footer={<p>أول مرة هنا؟ ننشئ حسابك بعد تأكيد الرقم.</p>}
          autoFocus
        />
      </div>
    </div>
  );
};

export default SignInModal;
