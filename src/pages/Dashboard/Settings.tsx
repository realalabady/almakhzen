import React, { useState, useEffect } from "react";
import {
  Store,
  Bell,
  CreditCard,
  Truck,
  Shield,
  Save,
  Loader,
  Clock,
  Mail,
  FileText,
  Upload,
  Image as ImageIcon,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { useStore, DEFAULT_STORE_INFO } from "../../store/useStore";
import {
  getSettings,
  updateSettings,
  getEmailSettings,
  updateEmailSettings,
} from "../../services/firestore";
import { saveTamaraSettings, testTamaraConnection } from "../../services/tamara";
import { saveTabbySettings, testTabbyConnection } from "../../services/tabby";
import GatewaySettingsCard from "../../components/GatewaySettingsCard/GatewaySettingsCard";
import { HIDDEN_METHOD_IDS, PAYMENT_GATEWAYS } from "../../constants/paymentGateways";
import {
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from "firebase/auth";
import { auth } from "../../config/firebase";
import type { StoreSettings } from "../../services/firestore";
import { uploadImage, uploadImages } from "../../services/storage";
import {
  DEFAULT_BUSINESS_INFO,
  crVerifyLink,
  isValidVatNumber,
} from "../../config/business";
import type { BusinessInfo } from "../../config/business";
import type { Banner } from "../../types";
import "./Settings.css";

/** وجهات جاهزة لكل بانر: كل صورة تأخذ الزائر حيث يقرّر المسؤول. */
const LINK_TARGETS = (
  categories: { id: string; name: string }[],
  products: { id: string; name: string }[],
) => [
  { value: "/", label: "الصفحة الرئيسية" },
  { value: "/products", label: "كل المنتجات" },
  ...categories.map((c) => ({
    value: `/products?category=${c.id}`,
    label: `قسم: ${c.name}`,
  })),
  ...products.map((p) => ({
    value: `/product/${p.id}`,
    label: `منتج: ${p.name}`,
  })),
];

const Settings: React.FC = () => {
  const { user, categories, products } = useStore();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("store");

  const [storeSettings, setStoreSettings] = useState(DEFAULT_STORE_INFO);

  // الهوية النظامية — تُطبع على كل فاتورة، فالقيم الافتراضية هي أرقام الشهادة
  // الحقيقية حتى لا يصدر مستند ناقص قبل أول حفظ.
  const [businessSettings, setBusinessSettings] = useState<BusinessInfo>(
    DEFAULT_BUSINESS_INFO,
  );
  const [logoUploading, setLogoUploading] = useState(false);
  const crPreviewLink = crVerifyLink(businessSettings.crVerifyUrl);

  // البانرات: الصور العريضة في الصفحة الرئيسية وروابطها.
  const [banners, setBanners] = useState<Banner[]>([]);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bannerUploadingId, setBannerUploadingId] = useState<string | null>(
    null,
  );

  const [shippingSettings, setShippingSettings] = useState({
    freeShippingThreshold: 200,
    defaultShippingCost: 25,
    enableFreeShipping: true,
    estimatedDays: "3-5",
  });

  const [notificationSettings, setNotificationSettings] = useState({
    orderNotifications: true,
    lowStockAlert: true,
    customerMessages: true,
    marketingEmails: false,
    lowStockThreshold: 5,
  });

  const [paymentMethods, setPaymentMethods] = useState([
    { id: "cash", name: "الدفع عند الاستلام", enabled: true },
    { id: "bank", name: "التحويل البنكي", enabled: true },
    { id: "tamara", name: "تمارا - قسّمها على 3", enabled: true },
    { id: "tabby", name: "تابي - قسّمها على 4", enabled: true },
    { id: "emkan", name: "إمكان - قسّمها على 5", enabled: true },
  ]);

  const [tamaraSettings, setTamaraSettings] = useState({
    apiToken: "",
    isConnected: false,
  });
  const [tamaraLoading, setTamaraLoading] = useState(false);

  const [tabbySettings, setTabbySettings] = useState({
    publicKey: "",
    secretKey: "",
    isConnected: false,
  });
  const [tabbyLoading, setTabbyLoading] = useState(false);

  const [emailSettings, setEmailSettings] = useState({
    smtpHost: "",
    smtpPort: 587,
    smtpUser: "",
    smtpPassword: "",
    fromEmail: "",
    fromName: "متجري",
  });
  const [emailLoading, setEmailLoading] = useState(false);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    current: "",
    newPass: "",
    confirm: "",
  });
  const [passwordLoading, setPasswordLoading] = useState(false);

  // جلب الإعدادات من Firestore
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const settings = await getSettings();
        if (settings) {
          if (settings.store)
            setStoreSettings((prev) => ({ ...prev, ...settings.store }));
          if (settings.shipping) setShippingSettings(settings.shipping);
          if (settings.notifications)
            setNotificationSettings(settings.notifications);
          if (settings.payment?.methods) {
            // القوائم المحفوظة القديمة قد تحمل طرقاً أُزيلت (PayPal).
            const saved = settings.payment.methods.filter(
              (m: { id: string }) => !HIDDEN_METHOD_IDS.includes(m.id),
            );
            setPaymentMethods(
              // إمكان أُضيفت لاحقاً: تُلحق بالقوائم المحفوظة القديمة كي تظهر هنا.
              saved.some((m: { id: string }) => m.id === "emkan")
                ? saved
                : [
                    ...saved,
                    { id: "emkan", name: "إمكان - قسّمها على 5", enabled: true },
                  ],
            );
          }
          if (settings.business)
            setBusinessSettings({
              ...DEFAULT_BUSINESS_INFO,
              ...settings.business,
            });
          if (settings.banners) setBanners(settings.banners);
        }
        // Email SMTP settings live in a separate admin-only doc.
        const email = await getEmailSettings();
        if (email) setEmailSettings(email);
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();
  }, []);

  const handleSave = async () => {
    // رقم ضريبي مكتوب خطأً يعني فاتورة ضريبية باطلة. نرفض الحفظ هنا، و
    // buildInvoiceSnapshot يفحصه مرة ثانية قبل أي طباعة.
    const vat = (businessSettings.vatNumber || "").trim();
    if (vat && !isValidVatNumber(vat)) {
      alert(
        "الرقم الضريبي غير صحيح: يجب أن يكون 15 رقماً يبدأ بـ 3 وينتهي بـ 3. اتركه فارغاً إن لم يكن المتجر مسجّلاً في ضريبة القيمة المضافة.",
      );
      return;
    }

    setLoading(true);
    try {
      const settingsData: StoreSettings = {
        store: storeSettings,
        shipping: shippingSettings,
        notifications: notificationSettings,
        payment: { methods: paymentMethods },
        business: { ...businessSettings, vatNumber: vat },
        banners: banners.map((b, i) => ({ ...b, order: i + 1 })),
      };
      await updateSettings(settingsData);
      alert("تم حفظ الإعدادات بنجاح");
    } catch (error) {
      console.error("Error saving settings:", error);
      alert("حدث خطأ أثناء حفظ الإعدادات");
    } finally {
      setLoading(false);
    }
  };

  // شعار الفاتورة. storage.rules يسمح بالصور دون 5MB تحت stores/{id}/storefront.
  const handleLogoUpload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      alert("الشعار يجب أن يكون صورة (PNG أو SVG أو JPG).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("حجم الشعار يجب أن يكون أقل من 5 ميجابايت.");
      return;
    }
    setLogoUploading(true);
    try {
      const url = await uploadImage(file, "storefront");
      setBusinessSettings((prev) => ({ ...prev, logoUrl: url }));
      alert("تم رفع الشعار. اضغط «حفظ التغييرات» لتثبيته.");
    } catch (error) {
      console.error("Error uploading logo:", error);
      alert("تعذّر رفع الشعار. حاول مرة أخرى.");
    } finally {
      setLogoUploading(false);
    }
  };

  // ---------- البانرات ----------
  const addBanner = (placement: Banner["placement"]) =>
    setBanners((prev) => [
      ...prev,
      {
        id: `banner-${Date.now()}`,
        image: "",
        alt: "",
        link: "/products",
        placement,
        active: true,
        order: prev.length + 1,
      },
    ]);

  /** رفع عدة صور دفعة واحدة، كل صورة تصير شريحة واجهة جاهزة للربط. */
  const addHeroImages = async (files: File[]) => {
    const valid = files.filter(
      (f) => f.type.startsWith("image/") && f.size <= 5 * 1024 * 1024,
    );
    if (valid.length < files.length)
      alert("تم تجاهل ملفات ليست صوراً أو أكبر من 5 ميجابايت.");
    if (valid.length === 0) return;
    setBulkUploading(true);
    try {
      const urls = await uploadImages(valid, "storefront");
      setBanners((prev) => [
        ...prev,
        ...urls.map((url, i) => ({
          id: `banner-${Date.now()}-${i}`,
          image: url,
          alt: "",
          link: "/products",
          placement: "hero" as const,
          active: true,
          order: prev.length + i + 1,
        })),
      ]);
    } catch (error) {
      console.error("Error uploading banners:", error);
      alert("تعذّر رفع الصور. حاول مرة أخرى.");
    } finally {
      setBulkUploading(false);
    }
  };

  const patchBanner = (id: string, patch: Partial<Banner>) =>
    setBanners((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    );

  const removeBanner = (id: string) =>
    setBanners((prev) => prev.filter((b) => b.id !== id));

  const moveBanner = (id: string, dir: -1 | 1) =>
    setBanners((prev) => {
      const i = prev.findIndex((b) => b.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const handleBannerUpload = async (
    id: string,
    file: File,
    field: "image" | "imageMobile",
  ) => {
    if (!file.type.startsWith("image/")) {
      alert("البانر يجب أن يكون صورة.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("حجم الصورة يجب أن يكون أقل من 5 ميجابايت.");
      return;
    }
    setBannerUploadingId(id);
    try {
      const url = await uploadImage(file, "storefront");
      patchBanner(id, { [field]: url } as Partial<Banner>);
    } catch (error) {
      console.error("Error uploading banner:", error);
      alert("تعذّر رفع الصورة. حاول مرة أخرى.");
    } finally {
      setBannerUploadingId(null);
    }
  };

  const togglePaymentMethod = (id: string) => {
    setPaymentMethods((prev) =>
      prev.map((method) =>
        method.id === id ? { ...method, enabled: !method.enabled } : method,
      ),
    );
  };

  // اختبار وحفظ إعدادات تمارا
  const handleTestTamara = async () => {
    if (!tamaraSettings.apiToken) {
      alert("يرجى إدخال مفتاح API");
      return;
    }
    setTamaraLoading(true);
    try {
      const result = await testTamaraConnection(tamaraSettings.apiToken);
      if (result.success) {
        setTamaraSettings((prev) => ({ ...prev, isConnected: true }));
        alert("تم الاتصال بتمارا بنجاح!");
      }
    } catch (error: any) {
      console.error("Tamara test error:", error);
      alert(`فشل الاتصال: ${error.message || "خطأ غير معروف"}`);
      setTamaraSettings((prev) => ({ ...prev, isConnected: false }));
    } finally {
      setTamaraLoading(false);
    }
  };

  const handleSaveTamara = async () => {
    if (!tamaraSettings.apiToken) {
      alert("يرجى إدخال مفتاح API");
      return;
    }
    setTamaraLoading(true);
    try {
      await saveTamaraSettings(tamaraSettings.apiToken);
      alert("تم حفظ إعدادات تمارا بنجاح");
    } catch (error: any) {
      console.error("Tamara save error:", error);
      alert(`فشل الحفظ: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setTamaraLoading(false);
    }
  };

  // اختبار وحفظ إعدادات تابي
  const handleTestTabby = async () => {
    if (!tabbySettings.publicKey || !tabbySettings.secretKey) {
      alert("يرجى إدخال مفاتيح API");
      return;
    }
    setTabbyLoading(true);
    try {
      const result = await testTabbyConnection(tabbySettings.publicKey, tabbySettings.secretKey);
      if (result.success) {
        setTabbySettings((prev) => ({ ...prev, isConnected: true }));
        alert("تم الاتصال بتابي بنجاح!");
      }
    } catch (error: any) {
      console.error("Tabby test error:", error);
      alert(`فشل الاتصال: ${error.message || "خطأ غير معروف"}`);
      setTabbySettings((prev) => ({ ...prev, isConnected: false }));
    } finally {
      setTabbyLoading(false);
    }
  };

  const handleSaveTabby = async () => {
    if (!tabbySettings.publicKey || !tabbySettings.secretKey) {
      alert("يرجى إدخال مفاتيح API");
      return;
    }
    setTabbyLoading(true);
    try {
      await saveTabbySettings(tabbySettings.publicKey, tabbySettings.secretKey);
      alert("تم حفظ إعدادات تابي بنجاح");
    } catch (error: any) {
      console.error("Tabby save error:", error);
      alert(`فشل الحفظ: ${error.message || "خطأ غير معروف"}`);
    } finally {
      setTabbyLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPass !== passwordForm.confirm) {
      alert("كلمتا المرور غير متطابقتين");
      return;
    }
    if (passwordForm.newPass.length < 6) {
      alert("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
      return;
    }
    setPasswordLoading(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.email)
        throw new Error("لم يتم العثور على المستخدم");
      const credential = EmailAuthProvider.credential(
        currentUser.email,
        passwordForm.current,
      );
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, passwordForm.newPass);
      alert("تم تغيير كلمة المرور بنجاح");
      setShowPasswordModal(false);
      setPasswordForm({ current: "", newPass: "", confirm: "" });
    } catch (error: unknown) {
      console.error("Password change error:", error);
      const msg =
        (error as { code?: string })?.code === "auth/wrong-password"
          ? "كلمة المرور الحالية غير صحيحة"
          : "حدث خطأ أثناء تغيير كلمة المرور";
      alert(msg);
    } finally {
      setPasswordLoading(false);
    }
  };

  const lastLogin = auth.currentUser?.metadata?.lastSignInTime
    ? new Date(auth.currentUser.metadata.lastSignInTime).toLocaleString("ar-SA")
    : "غير متوفر";

  const tabs = [
    { id: "store", label: "المتجر", icon: Store },
    { id: "banners", label: "البانرات والصور العريضة", icon: ImageIcon },
    { id: "business", label: "الفاتورة والهوية النظامية", icon: FileText },
    { id: "shipping", label: "الشحن", icon: Truck },
    { id: "notifications", label: "الإشعارات", icon: Bell },
    { id: "payment", label: "الدفع", icon: CreditCard },
    { id: "email", label: "البريد الإلكتروني", icon: Mail },
    { id: "security", label: "الأمان", icon: Shield },
  ];

  return (
    <div className="settings-page">
      {/* Page Header */}
      <div className="page-header">
        <h1>الإعدادات</h1>
        <button
          className="btn btn-primary"
          onClick={handleSave}
          disabled={loading}
        >
          {loading ? (
            <Loader className="spinner" size={18} />
          ) : (
            <Save size={18} />
          )}
          حفظ التغييرات
        </button>
      </div>

      <div className="settings-layout">
        {/* Tabs */}
        <div className="settings-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`tab-btn ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <tab.icon size={20} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="settings-content">
          {/* Store Settings */}
          {activeTab === "store" && (
            <div className="settings-card">
              <div className="card-header">
                <Store size={22} />
                <h2>إعدادات المتجر</h2>
              </div>
              <div className="settings-form">
                <div className="form-row">
                  <div className="form-group">
                    <label>اسم المتجر</label>
                    <input
                      type="text"
                      value={storeSettings.storeName}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storeName: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>البريد الإلكتروني</label>
                    <input
                      type="email"
                      value={storeSettings.storeEmail}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storeEmail: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>رقم الهاتف</label>
                    <input
                      type="tel"
                      value={storeSettings.storePhone}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storePhone: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>العنوان</label>
                    <input
                      type="text"
                      value={storeSettings.storeAddress}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          storeAddress: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>العملة</label>
                    <select
                      value={storeSettings.currency}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          currency: e.target.value,
                        })
                      }
                    >
                      <option value="SAR">ريال سعودي (SAR)</option>
                      <option value="AED">درهم إماراتي (AED)</option>
                      <option value="KWD">دينار كويتي (KWD)</option>
                      <option value="USD">دولار أمريكي (USD)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>اللغة</label>
                    <select
                      value={storeSettings.language}
                      onChange={(e) =>
                        setStoreSettings({
                          ...storeSettings,
                          language: e.target.value,
                        })
                      }
                    >
                      <option value="ar">العربية</option>
                      <option value="en">English</option>
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>لون شريط الإعلانات</label>
                    {/* اللون يظهر أعلى كل صفحة في المتجر */}
                    <div className="color-field">
                      <input
                        type="color"
                        className="color-swatch"
                        value={storeSettings.tickerColor || "#111111"}
                        onChange={(e) =>
                          setStoreSettings({
                            ...storeSettings,
                            tickerColor: e.target.value,
                          })
                        }
                      />
                      <input
                        type="text"
                        value={storeSettings.tickerColor || "#111111"}
                        onChange={(e) =>
                          setStoreSettings({
                            ...storeSettings,
                            tickerColor: e.target.value,
                          })
                        }
                        placeholder="#111111"
                      />
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() =>
                          setStoreSettings({
                            ...storeSettings,
                            tickerColor: "#111111",
                          })
                        }
                      >
                        أسود
                      </button>
                    </div>
                  </div>
                  <div className="form-group" />
                </div>
              </div>
            </div>
          )}

          {/* Shipping Settings */}
          {/* Business / legal identity — يُطبع على الفواتير */}
          {/* Banners */}
          {activeTab === "banners" && (
            <div className="settings-card">
              <div className="card-header">
                <h2>البانرات والصور العريضة</h2>
                <p>
                  صور الواجهة والأشرطة العريضة في الصفحة الرئيسية. كل صورة
                  تحمل رابطها، فأنت من يقرّر أين تأخذ الزائر: قسم، صفحة عروض،
                  أو منتج بعينه. صور الواجهة تمرّ في الصف المنحني أعلى الصفحة
                  ويمكن النقر على كل صورة فيه. المقاس المقترح: 2400×600
                  (4:1) للواجهة وللشريط معاً.
                </p>
              </div>

              <div className="card-body">
                <div className="banner-toolbar">
                  <button
                    className="btn btn-secondary"
                    onClick={() => addBanner("hero")}
                  >
                    <Plus size={16} /> شريحة واجهة
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => addBanner("strip")}
                  >
                    <Plus size={16} /> شريط عريض
                  </button>
                  <label className="btn btn-primary">
                    {bulkUploading ? "جارٍ الرفع…" : "رفع عدة صور للواجهة"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      disabled={bulkUploading}
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = "";
                        if (files.length) void addHeroImages(files);
                      }}
                    />
                  </label>
                </div>

                {banners.length === 0 && (
                  <p className="banner-empty">
                    لا توجد بانرات بعد. أضف شريحة واجهة لتظهر في أعلى الصفحة
                    الرئيسية.
                  </p>
                )}

                <div className="banner-list">
                  {banners.map((banner, index) => (
                    <div key={banner.id} className="banner-row">
                      <div className="banner-thumb">
                        {banner.image ? (
                          <img src={banner.image} alt={banner.alt || "بانر"} />
                        ) : (
                          <span>لا صورة</span>
                        )}
                      </div>

                      <div className="banner-fields">
                        <div className="form-row">
                          <div className="form-group">
                            <label>الموضع</label>
                            <select
                              className="form-select"
                              value={banner.placement}
                              onChange={(e) =>
                                patchBanner(banner.id, {
                                  placement: e.target
                                    .value as Banner["placement"],
                                })
                              }
                            >
                              <option value="hero">
                                شريحة واجهة (أعلى الصفحة)
                              </option>
                              <option value="strip">
                                شريط عريض (بين الأقسام)
                              </option>
                            </select>
                          </div>
                          <div className="form-group">
                            <label>وجهة هذه الصورة عند الضغط</label>
                            <select
                              className="form-select"
                              value={
                                LINK_TARGETS(categories, products).some(
                                  (t) => t.value === banner.link,
                                )
                                  ? banner.link
                                  : "custom"
                              }
                              onChange={(e) => {
                                if (e.target.value === "custom") return;
                                patchBanner(banner.id, {
                                  link: e.target.value,
                                });
                              }}
                            >
                              {LINK_TARGETS(categories, products).map((t) => (
                                <option key={t.value} value={t.value}>
                                  {t.label}
                                </option>
                              ))}
                              <option value="custom">رابط مخصّص…</option>
                            </select>
                            <input
                              type="text"
                              className="form-input banner-link-raw"
                              value={banner.link}
                              placeholder="/products?category=phones"
                              onChange={(e) =>
                                patchBanner(banner.id, { link: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        <div className="form-row">
                          <div className="form-group">
                            <label>وصف الصورة (للقارئ الآلي)</label>
                            <input
                              type="text"
                              className="form-input"
                              value={banner.alt}
                              placeholder="عروض الشواحن حتى ٥٠٪"
                              onChange={(e) =>
                                patchBanner(banner.id, { alt: e.target.value })
                              }
                            />
                          </div>
                          <div className="form-group banner-upload-group">
                            <label>الصورة</label>
                            <label className="btn btn-secondary">
                              {bannerUploadingId === banner.id ? (
                                <Loader className="spinner" size={16} />
                              ) : (
                                <Upload size={16} />
                              )}
                              {bannerUploadingId === banner.id
                                ? "جاري الرفع…"
                                : "رفع صورة"}
                              <input
                                type="file"
                                accept="image/*"
                                hidden
                                disabled={bannerUploadingId === banner.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file)
                                    handleBannerUpload(
                                      banner.id,
                                      file,
                                      "image",
                                    );
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </div>
                        </div>

                        <label className="banner-active">
                          <input
                            type="checkbox"
                            checked={banner.active}
                            onChange={(e) =>
                              patchBanner(banner.id, {
                                active: e.target.checked,
                              })
                            }
                          />
                          ظاهر في المتجر
                        </label>
                      </div>

                      <div className="banner-actions">
                        <button
                          className="action-btn"
                          title="أعلى"
                          disabled={index === 0}
                          onClick={() => moveBanner(banner.id, -1)}
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          className="action-btn"
                          title="أسفل"
                          disabled={index === banners.length - 1}
                          onClick={() => moveBanner(banner.id, 1)}
                        >
                          <ArrowDown size={16} />
                        </button>
                        <button
                          className="action-btn danger"
                          title="حذف"
                          onClick={() => removeBanner(banner.id)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "business" && (
            <div className="settings-card">
              <div className="card-header">
                <FileText size={22} />
                <h2>الفاتورة والهوية النظامية</h2>
              </div>
              <div className="settings-form">
                <p className="settings-note">
                  هذه البيانات تُطبع على كل فاتورة يحمّلها العميل. تأكّد من
                  مطابقتها لشهادة السجل التجاري حرفاً بحرف.
                </p>

                <div className="form-row">
                  <div className="form-group">
                    <label>الاسم القانوني (عربي)</label>
                    <input
                      type="text"
                      value={businessSettings.legalName}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          legalName: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>الاسم القانوني (إنجليزي)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={businessSettings.legalNameEn}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          legalNameEn: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>رقم السجل التجاري</label>
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      value={businessSettings.crNumber}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          crNumber: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>الرقم الوطني الموحد</label>
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      value={businessSettings.crUnifiedNumber}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          crUnifiedNumber: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>رمز التحقق من السجل (من باركود الشهادة)</label>
                  <div className="cr-verify-field">
                    <div className="cr-verify-input">
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="yCpbA1mXQOPGGxaQyIMbsQ== أو الرابط كاملاً"
                        value={businessSettings.crVerifyUrl}
                        onChange={(e) =>
                          setBusinessSettings({
                            ...businessSettings,
                            crVerifyUrl: e.target.value,
                          })
                        }
                      />
                      <p className="form-hint">
                        خدمة المركز لا تقبل رقم السجل الصريح، بل الرمز المشفّر
                        داخل باركود شهادتك. افتح الشهادة، امسح باركودها، وانسخ
                        قيمة <code dir="ltr">nCrNumber</code> من الرابط — أو
                        الصق الرابط كاملاً. يظهر الباركود في التذييل وعلى
                        الفواتير.
                      </p>
                      {crPreviewLink && (
                        <a
                          className="cr-verify-test"
                          href={crPreviewLink}
                          target="_blank"
                          rel="noreferrer"
                          dir="ltr"
                        >
                          {crPreviewLink}
                        </a>
                      )}
                    </div>
                    {crPreviewLink && (
                      <img
                        className="cr-verify-qr"
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=2&data=${encodeURIComponent(
                          crPreviewLink,
                        )}`}
                        alt="معاينة الباركود"
                        width={110}
                        height={110}
                      />
                    )}
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>العنوان (عربي)</label>
                    <input
                      type="text"
                      value={businessSettings.addressAr}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          addressAr: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label>العنوان (إنجليزي)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={businessSettings.addressEn}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          addressEn: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                {/* ==================== ضريبة القيمة المضافة ==================== */}
                <h3 className="settings-subhead">ضريبة القيمة المضافة</h3>
                <p className="settings-note">
                  اتركه فارغاً إن لم يكن المتجر مسجّلاً. عند تركه فارغاً تصدر
                  الفاتورة بعنوان «فاتورة» بلا أي سطر ضريبة — وهذا هو الصحيح
                  نظاماً، لأن إظهار ضريبة دون تسجيل مخالفة. عند إدخال رقم صحيح
                  تتحول تلقائياً إلى «فاتورة ضريبية مبسطة».
                </p>

                <div className="form-row">
                  <div className="form-group">
                    <label>الرقم الضريبي (15 رقماً)</label>
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      placeholder="3XXXXXXXXXXXXX3"
                      value={businessSettings.vatNumber}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          vatNumber: e.target.value,
                        })
                      }
                    />
                    {businessSettings.vatNumber.trim() !== "" && (
                      <span
                        className={
                          isValidVatNumber(businessSettings.vatNumber)
                            ? "settings-valid"
                            : "settings-invalid"
                        }
                      >
                        {isValidVatNumber(businessSettings.vatNumber)
                          ? "رقم صحيح — ستصدر فواتير ضريبية مبسطة"
                          : "غير صحيح: 15 رقماً يبدأ بـ 3 وينتهي بـ 3"}
                      </span>
                    )}
                  </div>
                  <div className="form-group">
                    <label>نسبة الضريبة %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={businessSettings.vatRate}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          vatRate: Number(e.target.value) || 0,
                        })
                      }
                    />
                    <span className="settings-note">
                      الأسعار المعروضة شاملة للضريبة نظاماً، فتُستخرج الضريبة من
                      الإجمالي ولا تُضاف إليه — المبلغ المحصّل لا يتغيّر.
                    </span>
                  </div>
                </div>

                {/* ==================== شكل الفاتورة ==================== */}
                <h3 className="settings-subhead">شكل الفاتورة</h3>

                <div className="form-row">
                  <div className="form-group">
                    <label>بادئة رقم الفاتورة</label>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={6}
                      value={businessSettings.invoicePrefix}
                      onChange={(e) =>
                        setBusinessSettings({
                          ...businessSettings,
                          invoicePrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                    <span className="settings-note">
                      مثال: {businessSettings.invoicePrefix || "INV"}-20261124-51932
                    </span>
                  </div>
                  <div className="form-group">
                    <label>شعار الفاتورة</label>
                    <div className="settings-logo-row">
                      {businessSettings.logoUrl ? (
                        <img
                          className="settings-logo-preview"
                          src={businessSettings.logoUrl}
                          alt="شعار المتجر"
                        />
                      ) : (
                        <span className="settings-note">
                          بلا شعار — تُطبع الفاتورة باسم المتجر بخط أميري.
                        </span>
                      )}
                      <label className="btn btn-outline settings-upload">
                        {logoUploading ? (
                          <Loader className="spinner" size={16} />
                        ) : (
                          <Upload size={16} />
                        )}
                        {logoUploading ? "جاري الرفع…" : "رفع شعار"}
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          disabled={logoUploading}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleLogoUpload(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {businessSettings.logoUrl && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() =>
                            setBusinessSettings({
                              ...businessSettings,
                              logoUrl: "",
                            })
                          }
                        >
                          إزالة
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="form-group">
                  <label>ملاحظة تُطبع أسفل كل فاتورة (اختياري)</label>
                  <textarea
                    rows={2}
                    value={businessSettings.invoiceNotes}
                    onChange={(e) =>
                      setBusinessSettings({
                        ...businessSettings,
                        invoiceNotes: e.target.value,
                      })
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === "shipping" && (
            <div className="settings-card">
              <div className="card-header">
                <Truck size={22} />
                <h2>إعدادات الشحن</h2>
              </div>
              <div className="settings-form">
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={shippingSettings.enableFreeShipping}
                      onChange={(e) =>
                        setShippingSettings({
                          ...shippingSettings,
                          enableFreeShipping: e.target.checked,
                        })
                      }
                    />
                    <span>تفعيل الشحن المجاني</span>
                  </label>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>الحد الأدنى للشحن المجاني (ر.س)</label>
                    <input
                      type="number"
                      value={shippingSettings.freeShippingThreshold}
                      onChange={(e) =>
                        setShippingSettings({
                          ...shippingSettings,
                          freeShippingThreshold: Number(e.target.value),
                        })
                      }
                      disabled={!shippingSettings.enableFreeShipping}
                    />
                  </div>
                  <div className="form-group">
                    <label>تكلفة الشحن الافتراضية (ر.س)</label>
                    <input
                      type="number"
                      value={shippingSettings.defaultShippingCost}
                      onChange={(e) =>
                        setShippingSettings({
                          ...shippingSettings,
                          defaultShippingCost: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>مدة التوصيل المتوقعة</label>
                  <input
                    type="text"
                    value={shippingSettings.estimatedDays}
                    onChange={(e) =>
                      setShippingSettings({
                        ...shippingSettings,
                        estimatedDays: e.target.value,
                      })
                    }
                    placeholder="مثال: 3-5 أيام"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Notification Settings */}
          {activeTab === "notifications" && (
            <div className="settings-card">
              <div className="card-header">
                <Bell size={22} />
                <h2>إعدادات الإشعارات</h2>
              </div>
              <div className="settings-form">
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.orderNotifications}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          orderNotifications: e.target.checked,
                        })
                      }
                    />
                    <span>إشعارات الطلبات الجديدة</span>
                  </label>
                </div>
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.lowStockAlert}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          lowStockAlert: e.target.checked,
                        })
                      }
                    />
                    <span>تنبيه انخفاض المخزون</span>
                  </label>
                </div>
                {notificationSettings.lowStockAlert && (
                  <div className="form-group sub-setting">
                    <label>الحد الأدنى للتنبيه</label>
                    <input
                      type="number"
                      value={notificationSettings.lowStockThreshold}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          lowStockThreshold: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                )}
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.customerMessages}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          customerMessages: e.target.checked,
                        })
                      }
                    />
                    <span>رسائل العملاء</span>
                  </label>
                </div>
                <div className="form-group checkbox-group">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notificationSettings.marketingEmails}
                      onChange={(e) =>
                        setNotificationSettings({
                          ...notificationSettings,
                          marketingEmails: e.target.checked,
                        })
                      }
                    />
                    <span>رسائل تسويقية</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Payment Settings */}
          {activeTab === "payment" && (
            <div className="settings-card">
              <div className="card-header">
                <CreditCard size={22} />
                <h2>إعدادات الدفع</h2>
              </div>
              <div className="settings-form">
                <p className="settings-description">
                  اختر طرق الدفع المتاحة للعملاء في المتجر
                </p>
                <div className="payment-methods">
                  {paymentMethods.map((method) => (
                    <div key={method.id} className="payment-method">
                      <div className="method-info">
                        <span className="method-name">{method.name}</span>
                        <span className="method-desc">
                          {method.id === "cash" &&
                            "يدفع العميل عند استلام الطلب"}
                          {method.id === "bank" && "تحويل مباشر للحساب البنكي"}
                          {method.id === "tamara" && "اشترِ الآن وادفع لاحقاً"}
                          {method.id === "emkan" &&
                            "يدوي: ترسل رابط إمكان للعميل عبر واتساب. يحلّ محلّه الدفع المباشر عند ربط إمكان بالأسفل"}
                        </span>
                      </div>
                      <label className="toggle">
                        <input
                          type="checkbox"
                          checked={method.enabled}
                          onChange={() => togglePaymentMethod(method.id)}
                        />
                        <span className="toggle-slider"></span>
                      </label>
                    </div>
                  ))}
                </div>

                {/* Tamara Settings */}
                <div className="tamara-settings">
                  <h3>
                    <Clock size={18} />
                    إعدادات تمارا
                  </h3>
                  <div className="form-group">
                    <label>مفتاح API</label>
                    <input
                      type="password"
                      value={tamaraSettings.apiToken}
                      onChange={(e) =>
                        setTamaraSettings((prev) => ({
                          ...prev,
                          apiToken: e.target.value,
                          isConnected: false,
                        }))
                      }
                      placeholder="أدخل مفتاح API من تمارا"
                    />
                  </div>
                  <div className="tamara-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestTamara}
                      disabled={tamaraLoading}
                    >
                      {tamaraLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveTamara}
                      disabled={tamaraLoading}
                    >
                      {tamaraLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ الإعدادات"
                      )}
                    </button>
                  </div>
                  {tamaraSettings.isConnected && (
                    <p className="success-text">✓ متصل بتمارا</p>
                  )}
                </div>

                {/* Tabby Settings */}
                <div className="tabby-settings">
                  <h3>
                    <Clock size={18} />
                    إعدادات تابي
                  </h3>
                  <div className="form-group">
                    <label>المفتاح العام (Public Key)</label>
                    <input
                      type="text"
                      value={tabbySettings.publicKey}
                      onChange={(e) =>
                        setTabbySettings((prev) => ({
                          ...prev,
                          publicKey: e.target.value,
                          isConnected: false,
                        }))
                      }
                      placeholder="pk_xxxxx..."
                    />
                  </div>
                  <div className="form-group">
                    <label>المفتاح السري (Secret Key)</label>
                    <input
                      type="password"
                      value={tabbySettings.secretKey}
                      onChange={(e) =>
                        setTabbySettings((prev) => ({
                          ...prev,
                          secretKey: e.target.value,
                          isConnected: false,
                        }))
                      }
                      placeholder="sk_xxxxx..."
                    />
                  </div>
                  <div className="tabby-actions">
                    <button
                      className="btn btn-outline"
                      onClick={handleTestTabby}
                      disabled={tabbyLoading}
                    >
                      {tabbyLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "اختبار الاتصال"
                      )}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={handleSaveTabby}
                      disabled={tabbyLoading}
                    >
                      {tabbyLoading ? (
                        <Loader className="spinner" size={16} />
                      ) : (
                        "حفظ الإعدادات"
                      )}
                    </button>
                  </div>
                  {tabbySettings.isConnected && (
                    <p className="success-text">✓ متصل بتابي</p>
                  )}
                </div>

                {/* بوابات السجل (MIS Pay): حفظ ← اختبار اتصال حقيقي على الخادم ← تفعيل.
                    لا تظهر للعميل إلا بعد نجاح الاختبار. */}
                {PAYMENT_GATEWAYS.map((gateway) => (
                  <GatewaySettingsCard key={gateway.id} gateway={gateway} />
                ))}
              </div>
            </div>
          )}

          {/* Email Settings */}
          {activeTab === "email" && (
            <div className="settings-card">
              <div className="card-header">
                <Mail size={22} />
                <h2>إعدادات البريد الإلكتروني</h2>
              </div>
              <p className="section-desc" style={{ marginBottom: "20px", color: "#64748b" }}>
                إعداد SMTP لإرسال إشعارات الطلبات للعملاء تلقائياً
              </p>
              <div className="settings-form">
                <div className="form-row">
                  <div className="form-group">
                    <label>خادم SMTP</label>
                    <input
                      type="text"
                      value={emailSettings.smtpHost}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpHost: e.target.value })
                      }
                      placeholder="smtp.gmail.com"
                    />
                  </div>
                  <div className="form-group">
                    <label>منفذ SMTP</label>
                    <input
                      type="number"
                      value={emailSettings.smtpPort}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpPort: parseInt(e.target.value) || 587 })
                      }
                      placeholder="587"
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>اسم المستخدم / البريد</label>
                    <input
                      type="email"
                      value={emailSettings.smtpUser}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpUser: e.target.value })
                      }
                      placeholder="your@email.com"
                    />
                  </div>
                  <div className="form-group">
                    <label>كلمة مرور التطبيق</label>
                    <input
                      type="password"
                      value={emailSettings.smtpPassword}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtpPassword: e.target.value })
                      }
                      placeholder="••••••••••••••••"
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>بريد المرسل</label>
                    <input
                      type="email"
                      value={emailSettings.fromEmail}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, fromEmail: e.target.value })
                      }
                      placeholder="noreply@example.com"
                    />
                  </div>
                  <div className="form-group">
                    <label>اسم المرسل</label>
                    <input
                      type="text"
                      value={emailSettings.fromName}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, fromName: e.target.value })
                      }
                      placeholder="متجري"
                    />
                  </div>
                </div>
                <div className="info-box" style={{ marginTop: "20px", padding: "15px", background: "#f1f5f9", borderRadius: "8px" }}>
                  <h4 style={{ marginBottom: "10px", fontSize: "14px" }}>💡 إعدادات Gmail</h4>
                  <ul style={{ fontSize: "13px", color: "#64748b", paddingRight: "20px" }}>
                    <li>خادم SMTP: <code>smtp.gmail.com</code></li>
                    <li>المنفذ: <code>587</code></li>
                    <li>يجب تفعيل المصادقة الثنائية وإنشاء "كلمة مرور التطبيق" من حسابك</li>
                  </ul>
                </div>
                <div className="form-actions" style={{ marginTop: "20px" }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      setEmailLoading(true);
                      try {
                        await updateEmailSettings(emailSettings);
                        alert("تم حفظ إعدادات البريد بنجاح");
                      } catch (error) {
                        console.error("Error saving email settings:", error);
                        alert("حدث خطأ أثناء الحفظ");
                      } finally {
                        setEmailLoading(false);
                      }
                    }}
                    disabled={emailLoading}
                  >
                    {emailLoading ? <Loader className="spinner" size={18} /> : <Save size={18} />}
                    حفظ إعدادات البريد
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Security Settings */}
          {activeTab === "security" && (
            <div className="settings-card">
              <div className="card-header">
                <Shield size={22} />
                <h2>إعدادات الأمان</h2>
              </div>
              <div className="settings-form">
                <div className="security-info">
                  <p>
                    <strong>البريد الإلكتروني:</strong> {user?.email}
                  </p>
                  <p>
                    <strong>الدور:</strong>{" "}
                    {user?.role === "admin" ? "مدير النظام" : "عميل"}
                  </p>
                  <p>
                    <strong>آخر تسجيل دخول:</strong> {lastLogin}
                  </p>
                </div>
                <div className="form-group">
                  <button
                    className="btn btn-outline"
                    onClick={() => setShowPasswordModal(true)}
                  >
                    تغيير كلمة المرور
                  </button>
                </div>
                <div className="form-group">
                  <button
                    className="btn btn-outline"
                    disabled
                    onClick={() => alert("هذه الميزة ستكون متاحة قريباً")}
                  >
                    تفعيل المصادقة الثنائية (قريباً)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Password Change Modal */}
      {showPasswordModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowPasswordModal(false)}
        >
          <div className="modal small" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>تغيير كلمة المرور</h2>
              <button
                className="close-btn"
                onClick={() => setShowPasswordModal(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleChangePassword}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">كلمة المرور الحالية</label>
                  <input
                    type="password"
                    className="form-input"
                    value={passwordForm.current}
                    onChange={(e) =>
                      setPasswordForm({
                        ...passwordForm,
                        current: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">كلمة المرور الجديدة</label>
                  <input
                    type="password"
                    className="form-input"
                    value={passwordForm.newPass}
                    onChange={(e) =>
                      setPasswordForm({
                        ...passwordForm,
                        newPass: e.target.value,
                      })
                    }
                    required
                    minLength={6}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">تأكيد كلمة المرور</label>
                  <input
                    type="password"
                    className="form-input"
                    value={passwordForm.confirm}
                    onChange={(e) =>
                      setPasswordForm({
                        ...passwordForm,
                        confirm: e.target.value,
                      })
                    }
                    required
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowPasswordModal(false)}
                  disabled={passwordLoading}
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={passwordLoading}
                >
                  {passwordLoading ? (
                    <Loader className="spinner" size={18} />
                  ) : (
                    "تغيير كلمة المرور"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
