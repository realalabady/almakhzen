import {
  EmailAuthProvider,
  linkWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from "firebase/auth";
import { auth } from "../config/firebase";
import { loadProfile, phoneAuthErrorMessage } from "./phoneAuth";
import { toE164, toLocalMobile } from "../utils/phone";
import type { User } from "../types";

/**
 * دخول الأدمن بكلمة مرور بدل رمز SMS في كل مرة.
 *
 * كلمة المرور تُربط بحساب الجوال نفسه (الـ uid نفسه)، فالدور والبيانات لا
 * تتغير، والدخول برمز SMS يبقى يعمل ومنه تُستعاد كلمة المرور المنسية.
 */

// Firebase لا يقبل كلمة مرور بلا بريد، فنشتق له اسم دخول من الرقم. ليس
// صندوق بريد حقيقياً، وpaymentGatewayApi.ts يتجاهله عند إنشاء الطلب.
const LOGIN_EMAIL_DOMAIN = "@admin.alma5zen.com";

export const MIN_PASSWORD_LENGTH = 12;

const NOT_ADMIN = "admin/not-admin";

/** اسم الدخول لدى Firebase من رقم الجوال، أو البريد كما هو لحساب قديم به بريد. */
const toLoginEmail = (identifier: string): string => {
  const value = identifier.trim();
  if (value.includes("@")) return value;
  const mobile = toLocalMobile(value);
  return mobile ? `${toE164(mobile).slice(1)}${LOGIN_EMAIL_DOMAIN}` : "";
};

export const hasPassword = (): boolean =>
  !!auth.currentUser?.providerData.some((p) => p.providerId === "password");

/** ما يكتبه الأدمن في خانة الدخول: رقمه، أو بريده إن كان حسابه القديم به بريد. */
export const loginName = (): string => {
  const current = auth.currentUser;
  if (current?.email && !current.email.endsWith(LOGIN_EMAIL_DOMAIN)) {
    return current.email;
  }
  return toLocalMobile(current?.phoneNumber || "");
};

/** يضبط كلمة مرور للحساب الحالي، أو يغيّرها إن وُجدت. */
export const savePassword = async (password: string): Promise<void> => {
  const current = auth.currentUser;
  if (!current) {
    throw Object.assign(new Error("No session"), {
      code: "auth/requires-recent-login",
    });
  }
  if (hasPassword()) {
    await updatePassword(current, password);
    return;
  }
  await linkWithCredential(
    current,
    EmailAuthProvider.credential(toLoginEmail(loginName()), password),
  );
};

/** يدخل بكلمة المرور. لحسابات الإدارة وحدها؛ العملاء يدخلون برمز SMS. */
export const signInAdmin = async (
  identifier: string,
  password: string,
): Promise<User> => {
  const { user } = await signInWithEmailAndPassword(
    auth,
    toLoginEmail(identifier),
    password,
  );
  const profile = await loadProfile(user);
  if (profile?.role !== "admin") {
    await signOut(auth);
    throw Object.assign(new Error("Not an admin"), { code: NOT_ADMIN });
  }
  return profile;
};

const WRONG_LOGIN = "رقم الجوال أو كلمة المرور غير صحيحة";

const ERROR_MESSAGES: Record<string, string> = {
  [NOT_ADMIN]: "هذا الحساب ليس حساب إدارة.",
  "auth/invalid-credential": WRONG_LOGIN,
  "auth/wrong-password": WRONG_LOGIN,
  "auth/user-not-found": WRONG_LOGIN,
  "auth/invalid-email": WRONG_LOGIN,
  "auth/requires-recent-login":
    "لأمان حسابك: سجّل الخروج ثم ادخل من جديد، وبعدها احفظ كلمة المرور مباشرة.",
  "auth/weak-password": "كلمة المرور ضعيفة. اختر أطول منها.",
  "auth/password-does-not-meet-requirements":
    "كلمة المرور ضعيفة. أضف حروفاً كبيرة وأرقاماً ورموزاً.",
  "auth/email-already-in-use":
    "تعذّر ضبط كلمة المرور: اسم الدخول مستخدم في حساب آخر.",
  "auth/operation-not-allowed": "الدخول بكلمة المرور غير مفعّل في Firebase.",
};

export const passwordErrorMessage = (error: unknown): string => {
  const code = (error as { code?: string })?.code || "";
  return ERROR_MESSAGES[code] || phoneAuthErrorMessage(error);
};
