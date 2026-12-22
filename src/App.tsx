import React, { useEffect, useState, lazy, Suspense } from "react";
import { BrowserRouter as Router, Navigate, Routes, Route } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./config/firebase";
import { STORE_ID } from "./config/store";
import { loadProfile } from "./services/phoneAuth";
import {
  subscribeToProducts,
  subscribeToCategories,
  subscribeToSettings,
} from "./services/firestore";
import { useStore } from "./store/useStore";
import { DEFAULT_CATEGORIES } from "./data/defaultCategories";
import type { Category } from "./types";

// Layouts (loaded immediately - small components)
import Header from "./components/Header/Header";
import Footer from "./components/Footer/Footer";
import { ToastProvider } from "./components/Toast/Toast";

// Lazy loaded components
const DashboardLayout = lazy(() => import("./components/DashboardLayout/DashboardLayout"));

// Store Pages - Lazy Loaded
const Home = lazy(() => import("./pages/Home/Home"));
const Cart = lazy(() => import("./pages/Cart/Cart"));
const Checkout = lazy(() => import("./pages/Checkout/Checkout"));
const PaymentReturn = lazy(() => import("./pages/PaymentReturn/PaymentReturn"));
const Login = lazy(() => import("./pages/Login/Login"));
const Register = lazy(() => import("./pages/Register/Register"));
const AdminLogin = lazy(() => import("./pages/AdminLogin/AdminLogin"));
const ProductsPage = lazy(() => import("./pages/Products/Products"));
const ProductDetail = lazy(() => import("./pages/ProductDetail/ProductDetail"));
const Account = lazy(() => import("./pages/Account/Account"));
const Contact = lazy(() => import("./pages/Contact/Contact"));
const About = lazy(() => import("./pages/About/About"));
const NotFound = lazy(() => import("./pages/NotFound/NotFound"));
const Privacy = lazy(() => import("./pages/Legal/Privacy"));
const Shipping = lazy(() => import("./pages/Legal/Shipping"));
const FAQ = lazy(() => import("./pages/Legal/FAQ"));
// الصفحات التي ينشئها الأدمن من /dashboard/legal — تُخدم من settings/legal
const CustomLegalPage = lazy(() => import("./pages/Legal/CustomLegalPage"));
const OrderConfirmation = lazy(() => import("./pages/OrderConfirmation/OrderConfirmation"));
const InvoiceView = lazy(() => import("./pages/InvoiceView/InvoiceView"));

// Dashboard Pages - Lazy Loaded
const DashboardHome = lazy(() => import("./pages/Dashboard/DashboardHome"));
const Products = lazy(() => import("./pages/Dashboard/Products"));
const Categories = lazy(() => import("./pages/Dashboard/Categories"));
const Orders = lazy(() => import("./pages/Dashboard/Orders"));
const Customers = lazy(() => import("./pages/Dashboard/Customers"));
const Analytics = lazy(() => import("./pages/Dashboard/Analytics"));
const Settings = lazy(() => import("./pages/Dashboard/Settings"));
const CJProducts = lazy(() => import("./pages/Dashboard/CJProducts"));
const CJOrders = lazy(() => import("./pages/Dashboard/CJOrders"));
const CJSettings = lazy(() => import("./pages/Dashboard/CJSettings"));
const LegalPages = lazy(() => import("./pages/Dashboard/LegalPages"));

// Styles
import "./styles/globals.css";

// Loading Spinner Component
const PageLoader: React.FC = () => (
  <div
    style={{
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      height: "50vh",
      fontSize: "16px",
      color: "var(--gray)",
    }}
  >
    <div
      style={{
        width: "40px",
        height: "40px",
        border: "3px solid #f3f3f3",
        borderTop: "3px solid var(--primary)",
        borderRadius: "50%",
        animation: "spin 0.8s linear infinite",
      }}
    />
  </div>
);

// Store Layout Component
const StoreLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <Header />
    <main style={{ minHeight: "60vh" }}>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </main>
    <Footer />
  </>
);

const App: React.FC = () => {
  // دوال فقط، بانتقاء — وإلا يعاد رسم التطبيق كله مع كل تغيير في السلة
  const setUser = useStore((s) => s.setUser);
  const setProducts = useStore((s) => s.setProducts);
  const setCategories = useStore((s) => s.setCategories);
  const setStoreInfo = useStore((s) => s.setStoreInfo);
  const setBusinessInfo = useStore((s) => s.setBusinessInfo);
  const setBanners = useStore((s) => s.setBanners);
  const [loading, setLoading] = useState(true);

  // الاشتراك المركزي في المنتجات والتصنيفات وإعدادات المتجر
  useEffect(() => {
    const unsubProducts = subscribeToProducts((products) =>
      setProducts(products),
    );
    // قبل استيراد الأقسام من اللوحة تظهر الشجرة الافتراضية حتى لا تبقى
    // الصفحة الرئيسية بلا أقسام، والقسم بلا صورة يأخذ صورته الافتراضية إن
    // وُجدت — ما يرفعه المسؤول يبقى هو الأعلى أولوية.
    const unsubCategories = subscribeToCategories((categories) =>
      setCategories(
        (categories.length > 0
          ? categories
          : (DEFAULT_CATEGORIES as unknown as Category[])
        ).map((c) =>
          c.image
            ? c
            : {
                ...c,
                image: DEFAULT_CATEGORIES.find((d) => d.id === c.id)?.image,
              },
        ),
      ),
    );
    const unsubSettings = subscribeToSettings((settings) => {
      if (settings?.store) setStoreInfo(settings.store);
      if (settings?.business) setBusinessInfo(settings.business);
      setBanners(settings?.banners || []);
    });
    return () => {
      unsubProducts();
      unsubCategories();
      unsubSettings();
    };
  }, [setProducts, setCategories, setStoreInfo, setBusinessInfo, setBanners]);

  // الحفاظ على جلسة المستخدم عند تحديث الصفحة
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      // المصادقة مشتركة بين كل المتاجر، أما ملف المستخدم ودوره فلكل متجر على
      // حدة تحت stores/{STORE_ID}/users. لذلك قد ينجح تسجيل الدخول وتفشل قراءة
      // الملف بـ permission-denied — نلتقطها هنا حتى لا تتحول إلى شاشة بيضاء.
      try {
        if (firebaseUser) {
          const profile = await loadProfile(firebaseUser);
          // خرج أو بدّل حسابه أثناء القراءة: هذه نتيجة جلسة انتهت.
          if (auth.currentUser?.uid !== firebaseUser.uid) return;
          // بلا ملف = وثّق رقمه ولم يكتب اسمه بعد؛ صفحة الدخول تُكمل التسجيل.
          // وقد تكون أكملته أثناء هذه القراءة، فلا نمحو ما ضبطته.
          if (profile || useStore.getState().user?.id !== firebaseUser.uid) {
            setUser(profile);
          }
        } else {
          setUser(null);
        }
      } catch (error) {
        console.error(
          `[Auth] تعذّر قراءة ملف المستخدم في stores/${STORE_ID}/users/${firebaseUser?.uid}:`,
          error instanceof Error ? error.message : error,
        );
        setUser(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [setUser]);

  // شاشة التحميل
  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          fontSize: "18px",
          color: "var(--gray)",
        }}
      >
        جاري التحميل...
      </div>
    );
  }

  return (
    <ToastProvider>
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Auth Routes */}
          <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/admin-login" element={<AdminLogin />} />
        {/* العملاء بلا كلمات مرور: الروابط القديمة تذهب إلى الدخول */}
        <Route path="/forgot-password" element={<Navigate to="/login" replace />} />

        {/* Dashboard Routes */}
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route index element={<DashboardHome />} />
          <Route path="products" element={<Products />} />
          <Route path="categories" element={<Categories />} />
          <Route path="orders" element={<Orders />} />
          <Route path="customers" element={<Customers />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="settings" element={<Settings />} />
          <Route path="legal" element={<LegalPages />} />
          <Route path="cj-products" element={<CJProducts />} />
          <Route path="cj-orders" element={<CJOrders />} />
          <Route path="cj-settings" element={<CJSettings />} />
        </Route>

        {/* Store Routes */}
        <Route
          path="/"
          element={
            <StoreLayout>
              <Home />
            </StoreLayout>
          }
        />
        <Route
          path="/cart"
          element={
            <StoreLayout>
              <Cart />
            </StoreLayout>
          }
        />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/payment/return/:gateway" element={<PaymentReturn />} />
        <Route
          path="/order-confirmation/:orderId"
          element={
            <StoreLayout>
              <OrderConfirmation />
            </StoreLayout>
          }
        />
        {/* الفاتورة — بلا ترويسة ولا تذييل: المستند وحده هو ما يُطبع. */}
        <Route path="/invoice/:orderId" element={<InvoiceView />} />
        <Route
          path="/products"
          element={
            <StoreLayout>
              <ProductsPage />
            </StoreLayout>
          }
        />
        <Route
          path="/product/:id"
          element={
            <StoreLayout>
              <ProductDetail />
            </StoreLayout>
          }
        />
        <Route path="/account" element={<Account />} />
        <Route path="/wishlist" element={<Account initialTab="wishlist" />} />
        <Route
          path="/contact"
          element={
            <StoreLayout>
              <Contact />
            </StoreLayout>
          }
        />
        <Route
          path="/about"
          element={
            <StoreLayout>
              <About />
            </StoreLayout>
          }
        />

        {/* Legal Pages */}
        <Route
          path="/privacy"
          element={
            <StoreLayout>
              <Privacy />
            </StoreLayout>
          }
        />
        <Route
          path="/shipping"
          element={
            <StoreLayout>
              <Shipping />
            </StoreLayout>
          }
        />
        <Route
          path="/faq"
          element={
            <StoreLayout>
              <FAQ />
            </StoreLayout>
          }
        />

        {/*
          صفحات الأدمن: أي عنوان من مستوى واحد لم يطابق مساراً ثابتاً أعلاه.
          React Router يرجّح المسار الثابت على `/:slug`، فلا يسرق هذا المسار
          /cart ولا /products. إن لم يوجد slug مطابق في settings/legal.pages
          عُرضت صفحة 404 من داخل المكوّن. لذلك يجب أن يبقى آخر مسار قبل `*`.
        */}
        <Route
          path="/:slug"
          element={
            <StoreLayout>
              <CustomLegalPage />
            </StoreLayout>
          }
        />

        {/* 404 — المسارات متعددة المستويات غير المعروفة */}
        <Route
          path="*"
          element={
            <StoreLayout>
              <NotFound />
            </StoreLayout>
          }
        />
        </Routes>
      </Suspense>
    </Router>
    </ToastProvider>
  );
};

export default App;
