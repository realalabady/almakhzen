import {
  RecaptchaVerifier,
  linkWithPhoneNumber,
  signInWithPhoneNumber,
} from "firebase/auth";
import type { ConfirmationResult, User as FirebaseUser } from "firebase/auth";
import { updateDoc } from "firebase/firestore";
import { auth } from "../config/firebase";
import { storeDoc } from "../config/store";
import { createOrUpdateUser, getUserById } from "./firestore";
import { toE164, toLocalMobile } from "../utils/phone";
import type { User } from "../types";

/**
 * يرسل رمز التحقق برسالة نصية.
 *
 * من لديه جلسة قديمة (بريد أو Google) بلا رقم موثّق يُربط الرقم بحسابه نفسه،
 * فيبقى دوره وطلباته. أما الدخول العادي بالرقم فكان سينشئ له حساباً جديداً
 * فارغاً — وهذا بالنسبة للأدمن فقدان للوحة التحكم.
 */
export const sendPhoneCode = async (
  localMobile: string,
): Promise<ConfirmationResult> => {
  // عنصر جديد لكل إرسال: reCAPTCHA يرفض الرسم مرتين في العنصر نفسه، فتفشل
  // إعادة الإرسال لو أُعيد استخدامه.
  const slot = document.body.appendChild(document.createElement("div"));
  const verifier = new RecaptchaVerifier(auth, slot, { size: "invisible" });
  try {
    const current = auth.currentUser;
    const phone = toE164(localMobile);
    return current && !current.phoneNumber
      ? await linkWithPhoneNumber(current, phone, verifier)
      : await signInWithPhoneNumber(auth, phone, verifier);
  } finally {
    verifier.clear();
    slot.remove();
  }
};

/**
 * ملف المستخدم في هذا المتجر، أو null إن لم يُكمل التسجيل بعد.
 * الرقم الموثّق في Firebase Auth هو المرجع دائماً، لا ما حُفظ في الملف.
 */
export const loadProfile = async (
  firebaseUser: FirebaseUser,
): Promise<User | null> => {
  const profile = await getUserById(firebaseUser.uid);
  if (!profile) return null;

  const verified = toLocalMobile(firebaseUser.phoneNumber || "");
  if (!verified || verified === profile.phone) return profile;

  await updateDoc(storeDoc("users", profile.id), { phone: verified });
  return { ...profile, phone: verified };
};

/** ينشئ ملف عميل جديد بالاسم والرقم الموثّق. */
export const createProfile = async (
  firebaseUser: FirebaseUser,
  name: string,
): Promise<User> => {
  const profile: User = {
    id: firebaseUser.uid,
    email: firebaseUser.email || "",
    name,
    phone: toLocalMobile(firebaseUser.phoneNumber || ""),
    role: "customer",
    addresses: [],
    createdAt: new Date(),
  };
  await createOrUpdateUser(profile);
  return profile;
};

const ERROR_MESSAGES: Record<string, string> = {
  "auth/invalid-phone-number": "رقم الجوال غير صحيح",
  "auth/invalid-verification-code": "رمز التحقق غير صحيح",
  "auth/missing-verification-code": "أدخل رمز التحقق",
  "auth/code-expired": "انتهت صلاحية الرمز. اطلب رمزاً جديداً.",
  "auth/too-many-requests": "محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.",
  "auth/quota-exceeded": "تعذّر إرسال الرسائل الآن. حاول لاحقاً.",
  "auth/captcha-check-failed": "فشل التحقق الأمني. حدّث الصفحة وحاول مجدداً.",
  // reCAPTCHA مرفوض: نطاق غير مصرّح به. ‎localhost مرفوض دائماً للجوال، فجرّب
  // محلياً على 127.0.0.1.
  "auth/invalid-app-credential":
    "فشل التحقق الأمني. حدّث الصفحة وحاول مجدداً.",
  "auth/network-request-failed": "تعذّر الاتصال. تحقق من الإنترنت.",
  "auth/user-disabled": "هذا الحساب موقوف. تواصل مع المتجر.",
  "auth/operation-not-allowed": "الدخول برقم الجوال غير متاح حالياً.",
  "auth/credential-already-in-use":
    "هذا الرقم مرتبط بحساب آخر. سجّل الخروج أولاً ثم ادخل به.",
  "auth/account-exists-with-different-credential":
    "هذا الرقم مرتبط بحساب آخر. سجّل الخروج أولاً ثم ادخل به.",
};

export const phoneAuthErrorMessage = (error: unknown): string => {
  const code = (error as { code?: string })?.code || "";
  return ERROR_MESSAGES[code] || "حدث خطأ. يرجى المحاولة مرة أخرى.";
};
