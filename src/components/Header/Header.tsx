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
  Gift,
  Truck,
  Tag,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import "./Header.css";

/**
 * ثلاث طبقات كما يتوقعها زائر متجر إلكترونيات:
 * شريط تواصل رفيع، صف البحث والحساب والسلة، ثم صف الأقسام.
 * الأقسام تأتي من Firestore مباشرة، وكل قسم له أقسامه الفرعية في قائمة منسدلة،
 * فما يضيفه المسؤول في اللوحة يظهر هنا بلا تعديل كود.
 */
/** عدد الأقسام الظاهرة في الشريط قبل أن تنتقل البقية إلى «المزيد». */
const CATBAR_MAX = 5;
const MORE = "__more__";

/** شريط الإعلانات الأحمر أسفل القائمة — نفس رسائل الموقع. */
const ANNOUNCEMENTS = [
  { icon: Gift, text: "استمتع بالتسوق الآن واحصل على خصم حصري على أول طلب" },
  { icon: Truck, text: "احصل على شحن مجاني عند شرائك بمبلغ ٥٠٠ ريال وما فوق" },
  { icon: Tag, text: "أحدث العروض والتخفيضات، تسوق الآن بأفضل الأسعار" },
];

const Header: React.FC = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [openCat, setOpenCat] = useState<string | null>(null);
  const { cart, user, wishlist, searchQuery, setSearchQuery, storeInfo, categories } =
    useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const reduce = useReducedMotion();

  const cartCount = cart.reduce((n, item) => n + item.quantity, 0);
  const storeName = storeInfo.storeName || "المخزن الخاص";
  const phone = storeInfo.storePhone;

  useEffect(() => {
    setMenuOpen(false);
    setOpenCat(null);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchOpen(false);
    navigate(`/products?search=${encodeURIComponent(searchQuery)}`);
  };

  return (
    <>
      {/* ١. شريط الإعلانات — أعلى الصفحة كلها */}
      <div
        className="ticker"
        aria-label="إعلانات المتجر"
        style={{ background: storeInfo.tickerColor || "#111111" }}
      >
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <div className="ticker-run" key={copy} aria-hidden={copy === 1}>
              {ANNOUNCEMENTS.map(({ icon: Icon, text }) => (
                <span className="ticker-item" key={text}>
                  <Icon size={18} />
                  {text}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ٢. شريط التواصل — لا يُرسم شريط فارغ إن لم يُضبط الرقم في اللوحة */}
      {phone && (
        <div className="topbar">
          <div className="container topbar-inner">
            <a
              href={`tel:${phone.replace(/\s+/g, "")}`}
              className="topbar-phone"
            >
              تواصل معنا: <bdi dir="ltr">{phone}</bdi>
            </a>
          </div>
        </div>
      )}

      {/* ٢. الصف الرئيسي — وحده يلتصق بأعلى الشاشة */}
      <header className="header">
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
          <img className="brand-logo" src="/logo.png" alt={storeName} />
        </Link>

        <div className="bar-actions">
          <Link to="/account" className="icon-btn" aria-label="المفضلة">
            <Heart size={20} />
            {wishlist.length > 0 && (
              <span className="icon-count">{wishlist.length}</span>
            )}
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSearchOpen((o) => !o)}
            aria-expanded={searchOpen}
            aria-label="بحث"
          >
            <Search size={20} />
          </button>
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

      {/* صف البحث — يفتحه زر البحث، كما في الموقع */}
      {searchOpen && (
        <div className="searchrow">
          <form
            onSubmit={submitSearch}
            role="search"
            className="container bar-search"
          >
            <Search size={18} />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن جوال، شاحن، كفر…"
              aria-label="ابحث في المتجر"
            />
            <button type="submit">بحث</button>
          </form>
        </div>
      )}

      {/* ٣. صف الأقسام — خمسة أقسام ثم «المزيد»، كما في الموقع */}
      </header>

      <nav className="catbar" aria-label="الأقسام">
        <div className="container catbar-inner">
          {categories.slice(0, CATBAR_MAX).map((c) => {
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

          {categories.length > CATBAR_MAX && (
            <div
              className="catbar-item"
              onMouseEnter={() => setOpenCat(MORE)}
              onMouseLeave={() => setOpenCat(null)}
            >
              <span className="catbar-link">
                المزيد
                <ChevronDown size={14} />
              </span>
              {openCat === MORE && (
                <div className="catbar-drop">
                  <Link to="/products" className="catbar-drop-link is-all">
                    كل المنتجات
                  </Link>
                  {categories.slice(CATBAR_MAX).map((c) => (
                    <Link
                      key={c.id}
                      to={`/products?category=${c.id}`}
                      className="catbar-drop-link"
                    >
                      {c.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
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
    </>
  );
};

export default Header;
