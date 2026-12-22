import React, { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import type { ConfirmationResult } from "firebase/auth";
import { ShieldCheck } from "lucide-react";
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

interface PhoneAuthFormProps {
  mode: "login" | "register";
  /** بعد حفظ المستخدم في المتجر. */
  onSuccess?: (profile: User) => void;
  /** عنوان خطوة الرقم، إن اختلف عن الافتراضي. */
  title?: string;
  /** يربط العنوان بالنافذة التي تحمله (aria-labelledby). */
  titleId?: string;
  logo?: React.ReactNode;
  /** يظهر أسفل خطوة الرقم فقط. */
  footer?: React.ReactNode;
  autoFocus?: boolean;
}

/**
 * الدخول والتسجيل برقم الجوال: رقم ← رمز SMS ← (الاسم للحساب الجديد).
 * البطاقة وحدها، بلا صفحة حولها ولا تنقّل: صفحة الدخول ونافذة إتمام الطلب
 * تعرضانها وتقرر كل منهما ما يحدث بعد الدخول.
 */
const PhoneAuthForm: React.FC<PhoneAuthFormProps> = ({
  mode,
  onSuccess,
  title,
  titleId,
  logo,
  footer,
  autoFocus = false,
}) => {
  const { user, setUser } = useStore();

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
    onSuccess?.(profile);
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

  const heading =
    step === "code"
      ? "أدخل رمز التحقق"
      : step === "name"
        ? "أكمل حسابك"
        : title ||
          (mode === "login" ? "تسجيل الدخول" : "إنشاء حساب جديد");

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
    <div className="login-box">
      <div className="login-header">
        {logo}
        <h1 id={titleId}>{heading}</h1>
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
                autoFocus={autoFocus}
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

        {/* Firebase يرسل الرسالة باسم Google ولا يسمح بتغييره، فننبّه العميل
            قبل وصولها حتى لا يظنها من جهة أخرى. */}
        {step !== "name" && (
          <div className="auth-note">
            <ShieldCheck size={20} aria-hidden="true" />
            <p>
              <strong>تحقق آمن عبر Google</strong>
              رسالة الرمز تصلك باسم Google، فهي الخدمة التي نستخدمها لتأكيد
              رقمك.
            </p>
          </div>
        )}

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
        footer && <div className="login-footer">{footer}</div>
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
  );
};

export default PhoneAuthForm;
