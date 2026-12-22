import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { signOut } from "firebase/auth";
import type { ConfirmationResult } from "firebase/auth";
import { auth } from "../../config/firebase";
import { useStore } from "../../store/useStore";
import {
  createProfile,
  loadProfile,
  phoneAuthErrorMessage,
  sendPhoneCode,
} from "../../services/phoneAuth";
import { toLatinDigits, toLocalMobile } from "../../utils/phone";
import type { User } from "../../types";
import "../../pages/Login/Login.css";

const RESEND_SECONDS = 60;
const CODE_LENGTH = 6;

type Step = "phone" | "code" | "name";

interface PhoneAuthProps {
  mode: "login" | "register";
}

/** الدخول والتسجيل برقم الجوال: رقم ← رمز SMS ← (الاسم للحساب الجديد). */
const PhoneAuth: React.FC<PhoneAuthProps> = ({ mode }) => {
  const { user, setUser, storeInfo } = useStore();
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

  // من وثّق رقمه ثم أغلق الصفحة قبل كتابة اسمه يكمل من حيث توقف، بلا رسالة
  // SMS ثانية.
  const [step, setStep] = useState<Step>(() =>
    !user && auth.currentUser?.phoneNumber ? "name" : "phone",
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(
    null,
  );
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const run = async (task: () => Promise<void>) => {
    setLoading(true);
    setError("");
    try {
      await task();
    } catch (err) {
      console.error("[PhoneAuth]", err);
      setError(phoneAuthErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const finish = (profile: User) => {
    setUser(profile);
    navigate(redirectTo || (profile.role === "admin" ? "/dashboard" : "/"), {
      replace: true,
    });
  };

  const sendCode = async () => {
    const mobile = toLocalMobile(phone);
    if (!mobile) {
      setError("أدخل رقم جوال سعودي صحيح، مثل 05xxxxxxxx");
      return;
    }
    if (mode === "register" && !name.trim()) {
      setError("الاسم مطلوب");
      return;
    }
    await run(async () => {
      setConfirmation(await sendPhoneCode(mobile));
      setPhone(mobile);
      setCode("");
      setResendIn(RESEND_SECONDS);
      setStep("code");
    });
  };

  const verifyCode = () =>
    run(async () => {
      if (!confirmation) return;
      const { user: firebaseUser } = await confirmation.confirm(code);
      // الرقم المسجّل مسبقاً يدخل بحسابه كما هو، حتى من صفحة التسجيل: لا
      // نستبدل اسمه ولا دوره.
      const profile = await loadProfile(firebaseUser);
      if (profile) finish(profile);
      else if (name.trim())
        finish(await createProfile(firebaseUser, name.trim()));
      else setStep("name");
    });

  const saveName = async () => {
    if (!name.trim()) {
      setError("الاسم مطلوب");
      return;
    }
    await run(async () => {
      const firebaseUser = auth.currentUser;
      if (!firebaseUser) {
        setStep("phone");
        return;
      }
      finish(
        (await loadProfile(firebaseUser)) ??
          (await createProfile(firebaseUser, name.trim())),
      );
    });
  };

  const changeNumber = () =>
    run(async () => {
      // في خطوة الاسم الرقم موثّق والجلسة مفتوحة؛ تغييره يعني الخروج منها.
      if (step === "name") await signOut(auth);
      setConfirmation(null);
      setCode("");
      setStep("phone");
    });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (step === "phone") void sendCode();
    else if (step === "code") void verifyCode();
    else void saveName();
  };

  const title =
    step === "code"
      ? "أدخل رمز التحقق"
      : step === "name"
        ? "أكمل حسابك"
        : mode === "login"
          ? "تسجيل الدخول"
          : "إنشاء حساب جديد";

  const submitLabel =
    step === "phone"
      ? loading
        ? "جاري الإرسال..."
        : "إرسال رمز التحقق"
      : step === "code"
        ? loading
          ? "جاري التحقق..."
          : "تأكيد"
        : loading
          ? "جاري الحفظ..."
          : "إنشاء الحساب";

  const nameField = (
    <div className="form-group">
      <label className="form-label" htmlFor="auth-name">
        الاسم الكامل
      </label>
      <input
        id="auth-name"
        type="text"
        className="form-input"
        placeholder="أدخل اسمك"
        autoComplete="name"
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus={step === "name"}
        required
      />
    </div>
  );

  return (
    <div className="login-page">
      <div className="login-container">
        <Link to="/" className="back-home-btn">
          العودة للرئيسية
        </Link>
        <div className="login-box">
          <div className="login-header">
            <Link to="/" className="login-logo">
              <span className="logo-text">
                {storeInfo.storeName || "متجري"}
              </span>
            </Link>
            <h1>{title}</h1>
            <p>
              {step === "code" ? (
                <>
                  أرسلنا رمزاً برسالة نصية إلى{" "}
                  <bdi dir="ltr" className="auth-phone">
                    {phone}
                  </bdi>
                </>
              ) : step === "name" ? (
                "تم توثيق رقمك. اكتب اسمك لإنشاء الحساب."
              ) : (
                "أدخل رقم جوالك وسنرسل لك رمز تحقق"
              )}
            </p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            {step === "phone" && (
              <>
                {mode === "register" && nameField}
                <div className="form-group">
                  <label className="form-label" htmlFor="auth-phone">
                    رقم الجوال
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    className="form-input"
                    placeholder="05xxxxxxxx"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            {step === "code" && (
              <div className="form-group">
                <label className="form-label" htmlFor="auth-code">
                  رمز التحقق
                </label>
                <input
                  id="auth-code"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  className="form-input otp-input"
                  placeholder="••••••"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) =>
                    setCode(toLatinDigits(e.target.value).slice(0, CODE_LENGTH))
                  }
                  autoFocus
                  required
                />
              </div>
            )}

            {step === "name" && nameField}

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-block"
              disabled={
                loading || (step === "code" && code.length !== CODE_LENGTH)
              }
            >
              {submitLabel}
            </button>
          </form>

          {step === "phone" ? (
            <div className="login-footer">
              {mode === "login" ? (
                <p>
                  ليس لديك حساب؟{" "}
                  <Link to={`/register${redirectQuery}`}>إنشاء حساب جديد</Link>
                </p>
              ) : (
                <p>
                  لديك حساب بالفعل؟{" "}
                  <Link to={`/login${redirectQuery}`}>تسجيل الدخول</Link>
                </p>
              )}
            </div>
          ) : (
            <div className="auth-actions">
              {step === "code" && (
                <button
                  type="button"
                  onClick={() => void sendCode()}
                  disabled={loading || resendIn > 0}
                >
                  {resendIn > 0
                    ? `إعادة الإرسال بعد ${resendIn} ث`
                    : "إعادة إرسال الرمز"}
                </button>
              )}
              <button
                type="button"
                onClick={() => void changeNumber()}
                disabled={loading}
              >
                تغيير الرقم
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PhoneAuth;
