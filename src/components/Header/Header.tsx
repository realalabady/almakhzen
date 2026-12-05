import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Search,
  ShoppingCart,
  User,
  Heart,
  Menu,
  X,
  ChevronDown,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import "./Header.css";

/**
 * ثلاث طبقات كما يتوقعها زائر متجر إلكترونيات:
 * شريط تواصل رفيع، صف البحث والحساب والسلة، ثم صف الأقسام.
 * الأقسام تأتي من Firestore مباشرة، وكل قسم له أقسامه الفرعية في قائمة منسدلة،
 * فما يضيفه المسؤول في اللوحة يظهر هنا بلا تعديل كود.
 */
const Header: React.FC = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openCat, setOpenCat] = useState<string | null>(null);
  const { cart, user, wishlist, searchQuery, setSearchQuery, storeInfo, categories } =
    useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const reduce = useReducedMotion();

  const cartCount = cart.reduce((n, item) => n + item.quantity, 0);
  const storeName = storeInfo.storeName || "ترفي";
  const phone = storeInfo.storePhone;

  useEffect(() => {
    setMenuOpen(false);
    setOpenCat(null);
  }, [location.pathname, location.search]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/products?search=${encodeURIComponent(searchQuery)}`);
  };

  return (
    <header className="header">
      {/* ١. شريط التواصل */}
      <div className="topbar">
        <div className="container topbar-inner">
          <span>شحن مجاني للطلبات فوق ٥٠٠ ريال</span>
          {phone && (
            <a href={`tel:${phone}`} className="topbar-phone">
              تواصل معنا: {phone}
            </a>
          )}
        </div>
      </div>

      {/* ٢. الصف الرئيسي */}
      <div className="container bar">
        <button
          className="bar-burger"
          onClick={() => setMenuOpen((o) => !o)}
          aria-expanded={menuOpen}
          aria-label="القائمة"
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>

        <Link to="/" className="brand" aria-label={storeName}>
          <span className="brand-mark">{storeName}</span>
        </Link>

        <form onSubmit={submitSearch} role="search" className="bar-search">
          <Search size={18} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن جوال، شاحن، كفر…"
            aria-label="ابحث في المتجر"
          />
          <button type="submit">بحث</button>
        </form>

        <div className="bar-actions">
          <Link to="/account" className="icon-btn" aria-label="المفضلة">
            <Heart size={20} />
            {wishlist.length > 0 && (
              <span className="icon-count">{wishlist.length}</span>
            )}
          </Link>
          <Link
            to={user ? "/account" : "/login"}
            className="icon-btn"
            aria-label={user ? "حسابي" : "تسجيل الدخول"}
          >
            <User size={20} />
          </Link>
          <Link to="/cart" className="icon-btn is-cart" aria-label="السلة">
            <ShoppingCart size={20} />
            {cartCount > 0 && <span className="icon-count">{cartCount}</span>}
          </Link>
        </div>
      </div>

      {/* ٣. صف الأقسام */}
      <nav className="catbar" aria-label="الأقسام">
        <div className="container catbar-inner">
          <Link to="/products" className="catbar-link">
            كل المنتجات
          </Link>
          {categories.map((c) => {
            const subs = c.subcategories || [];
            return (
              <div
                key={c.id}
                className="catbar-item"
                onMouseEnter={() => setOpenCat(c.id)}
                onMouseLeave={() => setOpenCat(null)}
              >
                <Link to={`/products?category=${c.id}`} className="catbar-link">
                  {c.name}
                  {subs.length > 0 && <ChevronDown size={14} />}
                </Link>
                {subs.length > 0 && openCat === c.id && (
                  <div className="catbar-drop">
                    <Link
                      to={`/products?category=${c.id}`}
                      className="catbar-drop-link is-all"
                    >
                      عرض الكل
                    </Link>
                    {subs.map((sub) => (
                      <Link
                        key={sub.id}
                        to={`/products?category=${c.id}&subcategory=${sub.id}`}
                        className="catbar-drop-link"
                      >
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      {/* قائمة الجوال */}
      <AnimatePresence mode="wait">
        {menuOpen && (
          <motion.nav
            key="menu"
            className="drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              duration: reduce ? 0.1 : 0.3,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <div className="container drawer-inner">
              <Link to="/products" className="drawer-link">
                كل المنتجات
              </Link>
              {categories.map((c) => {
                const subs = c.subcategories || [];
                const open = openCat === c.id;
                return (
                  <div key={c.id} className="drawer-group">
                    <div className="drawer-row">
                      <Link
                        to={`/products?category=${c.id}`}
                        className="drawer-link"
                      >
                        {c.name}
                      </Link>
                      {subs.length > 0 && (
                        <button
                          className={`drawer-toggle ${open ? "is-open" : ""}`}
                          aria-expanded={open}
                          aria-label={`أقسام ${c.name}`}
                          onClick={() => setOpenCat(open ? null : c.id)}
                        >
                          <ChevronDown size={16} />
                        </button>
                      )}
                    </div>
                    {open &&
                      subs.map((sub) => (
                        <Link
                          key={sub.id}
                          to={`/products?category=${c.id}&subcategory=${sub.id}`}
                          className="drawer-sub"
                        >
                          {sub.name}
                        </Link>
                      ))}
                  </div>
                );
              })}
              <Link to="/contact" className="drawer-link">
                تواصل معنا
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Header;
