import React, { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useStore } from "../../store/useStore";
import { passwordErrorMessage, signInAdmin } from "../../services/adminPassword";
import "../Login/Login.css";

/** دخول الإدارة برقم الجوال وكلمة المرور، بلا رسالة SMS. */
const AdminLogin: React.FC = () => {
  const user = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const storeName = useStore((s) => s.storeInfo.storeName);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (user?.role === "admin") return <Navigate to="/dashboard" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!identifier.trim() || !password) {
      setError("أدخل رقم الجوال وكلمة المرور");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setUser(await signInAdmin(identifier, password));
    } catch (err) {
      console.error("[AdminLogin]", err);
      setPassword("");
      setError(passwordErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-container">
        <Link to="/" className="back-home-btn">
          العودة للرئيسية
        </Link>
        <div className="login-box">
          <div className="login-header">
            <Link to="/" className="login-logo">
              <span className="logo-text">{storeName || "متجري"}</span>
            </Link>
            <h1>دخول الإدارة</h1>
            <p>برقم الجوال وكلمة المرور</p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="admin-id">
                رقم الجوال
              </label>
              <input
                id="admin-id"
                type="text"
                dir="ltr"
                className="form-input"
                placeholder="05xxxxxxxx"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="admin-password">
                كلمة المرور
              </label>
              <input
                id="admin-password"
                type="password"
                dir="ltr"
                className="form-input"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-lg btn-block"
              disabled={loading}
            >
              {loading ? "جاري الدخول..." : "دخول"}
            </button>
          </form>

          <div className="login-footer">
            <p>
              نسيت كلمة المرور أو لم تضبطها بعد؟{" "}
              <Link to="/login">ادخل برمز SMS</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
