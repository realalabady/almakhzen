import React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useStore } from "../../store/useStore";
import PhoneAuthForm from "./PhoneAuthForm";
import "../../pages/Login/Login.css";

interface PhoneAuthProps {
  mode: "login" | "register";
}

/** صفحة الدخول أو التسجيل الكاملة. */
const PhoneAuth: React.FC<PhoneAuthProps> = ({ mode }) => {
  const storeName = useStore((s) => s.storeInfo.storeName);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // وجهة بعد الدخول (مثل صفحة العودة من بوابة الدفع). مسار داخلي فقط:
  // "//host" أو رابط كامل يُرفض حتى لا يصبح الدخول قناة تحويل مفتوحة.
  const rawRedirect = searchParams.get("redirect") || "";
  const redirectTo =
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.startsWith("/\\")
      ? rawRedirect
      : "";
  const redirectQuery = redirectTo
    ? `?redirect=${encodeURIComponent(redirectTo)}`
    : "";

  return (
    <div className="login-page">
      <div className="login-container">
        <Link to="/" className="back-home-btn">
          العودة للرئيسية
        </Link>
        <PhoneAuthForm
          mode={mode}
          onSuccess={(profile) =>
            navigate(
              redirectTo || (profile.role === "admin" ? "/dashboard" : "/"),
              { replace: true },
            )
          }
          logo={
            <Link to="/" className="login-logo">
              <span className="logo-text">{storeName || "متجري"}</span>
            </Link>
          }
          footer={
            mode === "login" ? (
              <p>
                ليس لديك حساب؟{" "}
                <Link to={`/register${redirectQuery}`}>إنشاء حساب جديد</Link>
              </p>
            ) : (
              <p>
                لديك حساب بالفعل؟{" "}
                <Link to={`/login${redirectQuery}`}>تسجيل الدخول</Link>
              </p>
            )
          }
        />
      </div>
    </div>
  );
};

export default PhoneAuth;
