import type { Category } from "../types";

/**
 * شجرة أقسام المتجر كما يريدها المسؤول: أقسام رئيسية وأقسام فرعية.
 * تُستورد مرة واحدة من لوحة التحكم (الأقسام ← استيراد الأقسام الافتراضية)
 * فتُكتب في Firestore، ثم تصبح قابلة للتعديل والحذف من اللوحة كأي قسم آخر.
 * المعرّفات ثابتة بالإنجليزية حتى تبقى روابط /products?category=... صالحة.
 */
export const DEFAULT_CATEGORIES: Omit<Category, "createdAt" | "updatedAt">[] = [
  {
    id: "offers",
    name: "العروض والتخفيضات",
    nameEn: "Offers & Discounts",
    icon: "Percent",
    image: "/images/categories/offers.svg",
    order: 1,
    subcategories: [],
  },
  {
    id: "flexible-payment",
    name: "منتجات مميزة - الدفع المرن (تابي | تمارا | أقساط)",
    nameEn: "Featured — Flexible Payment",
    icon: "CreditCard",
    image: "/images/categories/flexible-payment.svg",
    order: 2,
    subcategories: [],
  },
  {
    id: "phones",
    name: "جوالات",
    nameEn: "Phones",
    icon: "Smartphone",
    image: "/images/categories/phones.svg",
    order: 3,
    subcategories: [
      { id: "galaxy", name: "جالكسي", nameEn: "Galaxy" },
      { id: "redmi", name: "ريدمي", nameEn: "Redmi" },
      { id: "iphone", name: "ايفون", nameEn: "iPhone" },
    ],
  },
  {
    id: "tablets",
    name: "ايباد وتابلت",
    nameEn: "iPad & Tablets",
    icon: "Tablet",
    image: "/images/categories/tablets.webp",
    order: 4,
    subcategories: [
      {
        id: "android-gaming-tablets",
        name: "تابلت العاب اندرويد",
        nameEn: "Android Gaming Tablets",
      },
      {
        id: "android-kids-tablets",
        name: "تابلت اطفال اندرويد",
        nameEn: "Android Kids Tablets",
      },
      {
        id: "android-study-tablets",
        name: "تابلت دراسة اندرويد",
        nameEn: "Android Study Tablets",
      },
      { id: "apple-ipad", name: "ايباد ابل", nameEn: "Apple iPad" },
      {
        id: "ipad-accessories",
        name: "ملحقات ايباد",
        nameEn: "iPad Accessories",
      },
    ],
  },
  {
    id: "chargers",
    name: "الشواحن والمنصات",
    nameEn: "Chargers & Docks",
    icon: "BatteryCharging",
    image: "/images/categories/chargers.webp",
    order: 5,
    subcategories: [
      {
        id: "power-connectors",
        name: "توصيلات كهربائية",
        nameEn: "Power Connectors",
      },
      { id: "charging-docks", name: "منصات شحن", nameEn: "Charging Docks" },
      {
        id: "wireless-chargers",
        name: "شواحن لاسلكية",
        nameEn: "Wireless Chargers",
      },
      { id: "car-chargers", name: "شواحن سيارة", nameEn: "Car Chargers" },
      { id: "power-banks", name: "بور بانك", nameEn: "Power Banks" },
      { id: "charging-cables", name: "كيابل شحن", nameEn: "Charging Cables" },
      {
        id: "wall-adapters",
        name: "افياش شحن جدارية",
        nameEn: "Wall Adapters",
      },
      {
        id: "apple-original-chargers",
        name: "شواحن ابل الاصلية",
        nameEn: "Apple Original Chargers",
      },
    ],
  },
  {
    id: "cases",
    name: "كفرات وحمايات",
    nameEn: "Cases & Protection",
    icon: "ShieldCheck",
    image: "/images/categories/cases.webp",
    order: 6,
    subcategories: [
      {
        id: "android-cases",
        name: "كفرات وحمايات اندرويد",
        nameEn: "Android Cases",
      },
      {
        id: "samsung-cases",
        name: "كفرات وحمايات سمسونج",
        nameEn: "Samsung Cases",
      },
      {
        id: "iphone-cases",
        name: "كفرات وحمايات ايفون",
        nameEn: "iPhone Cases",
      },
      {
        id: "iphone-protection-bundles",
        name: "بكجات حماية ايفون",
        nameEn: "iPhone Protection Bundles",
      },
    ],
  },
  {
    id: "dashcams",
    name: "داش كام وملحقاتها",
    nameEn: "Dash Cams & Accessories",
    icon: "Video",
    image: "/images/categories/dashcams.webp",
    order: 7,
    subcategories: [
      { id: "pro-dashcams", name: "داشات احترافية", nameEn: "Pro Dash Cams" },
      {
        id: "premium-dashcams",
        name: "داشات فل الفل",
        nameEn: "Premium Dash Cams",
      },
      {
        id: "dashcam-accessories",
        name: "ملحقات داش كام",
        nameEn: "Dash Cam Accessories",
      },
    ],
  },
  {
    id: "smart-products",
    name: "منتجات ذكية للسيارة والبيت",
    nameEn: "Smart Car & Home",
    icon: "Home",
    image: "/images/categories/smart-products.svg",
    order: 8,
    subcategories: [
      {
        id: "smart-home",
        name: "منتجات المنزل الذكي",
        nameEn: "Smart Home Products",
      },
      {
        id: "smart-car",
        name: "منتجات السيارة الذكية",
        nameEn: "Smart Car Products",
      },
    ],
  },
  {
    id: "smart-misc",
    name: "منتجات ذكية منوعة",
    nameEn: "Assorted Smart Products",
    icon: "Cpu",
    image: "/images/categories/smart-misc.svg",
    order: 9,
    subcategories: [],
  },
  {
    id: "kids-offers",
    name: "عروض الاطفال",
    nameEn: "Kids Offers",
    icon: "Baby",
    image: "/images/categories/kids-offers.svg",
    order: 10,
    subcategories: [],
  },
  {
    id: "home-cameras",
    name: "كاميرات مراقبة منزلية",
    nameEn: "Home Security Cameras",
    icon: "Camera",
    image: "/images/categories/home-cameras.svg",
    order: 11,
    subcategories: [],
  },
];
