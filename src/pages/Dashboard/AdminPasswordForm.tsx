import React, { useState } from "react";
import {
  MIN_PASSWORD_LENGTH,
  hasPassword,
  loginName,
  passwordErrorMessage,
  savePassword,
} from "../../services/adminPassword";
import { useToast } from "../../components/Toast/Toast";

/** ضبط كلمة مرور الأدمن أو تغييرها، للدخول من ‎/admin-login بلا رمز SMS. */
const AdminPasswordForm: React.FC = () => {
  const { showToast } = useToast();
  const [isSet, setIsSet] = useState(hasPassword);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      showToast(`كلمة المرور ${MIN_PASSWORD_LENGTH} حرفاً على الأقل`, "error");
      return;
    }
    if (password !== confirm) {
      showToast("كلمتا المرور غير متطابقتين", "error");
      return;
    }
    setSaving(true);
    try {
      await savePassword(password);
      setIsSet(true);
      setPassword("");
      setConfirm("");
      showToast("تم حفظ كلمة المرور", "success");
    } catch (err) {
      console.error("[AdminPassword]", err);
      showToast(passwordErrorMessage(err), "error", 8000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="security-info">
        <p>
          <strong>الدخول بكلمة المرور:</strong> {isSet ? "مفعّل" : "غير مفعّل"}
        </p>
        <p>
          بعد ضبطها ادخل من <bdi dir="ltr">/admin-login</bdi> بـ{" "}
          <bdi dir="ltr">{loginName()}</bdi> وكلمة المرور، بلا رمز SMS.
        </p>
      </div>
      {/* لمدير كلمات المرور: يحفظ كلمة المرور مع اسم الدخول الصحيح */}
      <input
        type="text"
        autoComplete="username"
        value={loginName()}
        readOnly
        hidden
      />
      <div className="form-row">
        <div className="form-group">
          <label htmlFor="new-password">
            {isSet ? "كلمة المرور الجديدة" : "كلمة المرور"}
          </label>
          <input
            id="new-password"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={`${MIN_PASSWORD_LENGTH}+`}
          />
        </div>
        <div className="form-group">
          <label htmlFor="confirm-password">تأكيد كلمة المرور</label>
          <input
            id="confirm-password"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
      </div>
      <div className="form-group">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving
            ? "جاري الحفظ..."
            : isSet
              ? "تغيير كلمة المرور"
              : "حفظ كلمة المرور"}
        </button>
      </div>
    </form>
  );
};

export default AdminPasswordForm;
