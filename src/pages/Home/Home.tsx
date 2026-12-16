import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import ProductCard from "../../components/ProductCard/ProductCard";
import TiltedHero from "../../components/TiltedHero/TiltedHero";
import { useStore } from "../../store/useStore";
import type { Banner, Product } from "../../types";
import "./Home.css";

const ease = [0.22, 1, 0.36, 1] as [number, number, number, number];

/** صور مؤقتة للواجهة قبل أن يرفع المسؤول بانراته — تختفي عند أول بانر حقيقي. */
const SAMPLE_HERO = [
  "tech-1", "tech-2", "tech-3", "tech-4", "tech-5", "tech-6",
  "tech-7", "tech-8", "tech-9", "tech-10", "tech-11", "tech-12",
].map((seed) => ({
  src: `https://picsum.photos/seed/${seed}/800/450`,
  alt: "صورة مؤقتة",
  link: "/products",
}));

/** رابط البانر قد يكون داخلياً (/products) أو خارجياً (https://…). */
const BannerLink: React.FC<{
  banner: Banner;
  className?: string;
  children: React.ReactNode;
}> = ({ banner, className, children }) => {
  const external = /^https?:\/\//i.test(banner.link);
  if (external) {
    return (
      <a
        href={banner.link}
        className={className}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
      </a>
    );
  }
  return (
    <Link to={banner.link || "/products"} className={className}>
      {children}
    </Link>
  );
};

const riseProps = (i: number, reduce: boolean | null) => ({
  initial: reduce ? false : { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15 },
  transition: { duration: 0.5, delay: Math.min(i, 6) * 0.05, ease },
});

// خارج Home عمداً: تعريف المكوّن داخل Home يجعله نوعاً جديداً في كل رسم،
// فيُعاد تركيب الرف كاملاً (الصور + حركة الظهور) مع أي تغيير في المتجر
// مثل إضافة منتج للسلة — فتبدو الصفحة وكأنها أُعيد تحميلها.
const Shelf: React.FC<{
  title: string;
  items: Product[];
  to: string;
  reduce: boolean | null;
}> = ({ title, items, to, reduce }) =>
  items.length === 0 ? null : (
    <section className="section-tight">
      <div className="container">
        <header className="section-head">
          <h2>{title}</h2>
          <Link to={to} className="section-link">
            عرض الكل
          </Link>
        </header>
        <div className="grid grid-5">
          {items.map((p, i) => (
            <motion.div key={p.id} {...riseProps(i, reduce)}>
              <ProductCard product={p} />
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );

const Home: React.FC = () => {
  // اشتراك انتقائي: تغيّر السلة لا يعيد رسم الصفحة الرئيسية
  const products = useStore((s) => s.products);
  const categories = useStore((s) => s.categories);
  const banners = useStore((s) => s.banners);
  const bannersLoaded = useStore((s) => s.bannersLoaded);
  // الأقسام التي أظهرها المسؤول فقط (الافتراضي: ظاهر)
  const shownCategories = categories.filter((c) => c.hidden !== true);
  const reduce = useReducedMotion();

  const heroes = useMemo(
    () =>
      banners
        .filter((b) => b.active && b.placement === "hero" && b.image)
        .sort((a, b) => a.order - b.order),
    [banners],
  );
  const strips = useMemo(
    () =>
      banners
        .filter((b) => b.active && b.placement === "strip" && b.image)
        .sort((a, b) => a.order - b.order),
    [banners],
  );

  const byDate = (a: Product, b: Product) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

  const latest = useMemo(
    () => [...products].sort(byDate).slice(0, 10),
    [products],
  );
  const offers = useMemo(
    () =>
      products
        .filter((p) => p.oldPrice && p.oldPrice > p.price)
        .sort(
          (a, b) =>
            (b.oldPrice! - b.price) / b.oldPrice! -
            (a.oldPrice! - a.price) / a.oldPrice!,
        )
        .slice(0, 10),
    [products],
  );
  const featured = useMemo(
    () => products.filter((p) => p.featured).slice(0, 10),
    [products],
  );

  const rise = (i = 0) => riseProps(i, reduce);

  // مصفوفة صور الواجهة ثابتة المرجع — وإلا يعيد TiltedHero تهيئته مع كل رسم
  const heroImages = useMemo(
    () =>
      heroes.length > 0
        ? heroes.map((b) => ({
            src: b.image,
            alt: b.alt || "عرض",
            link: b.link || "/products",
          }))
        : bannersLoaded
          ? SAMPLE_HERO
          : [],
    [heroes, bannersLoaded],
  );

  return (
    <div className="home">
      {/* ١. الواجهة: بانرات يرفعها المسؤول، كل واحد برابطه */}
      <section className="hero">
        <TiltedHero
          images={heroImages}
          axis={48}
          speed={7}
          tileHeight={30}
          aspectRatio={4}
          gap={30}
          className="hero-tilt"
        >
          <div className="hero-copy">
            <h1>
              <span className="hero-line is-up">تقنية بدون تعقيد</span>
              <span className="hero-line is-down">أصلية وبسعر واضح</span>
            </h1>
            <p className="hero-note">
              {heroes.length > 0 || !bannersLoaded
                ? "اختر أي صورة لتصل إلى عرضها مباشرة."
                : "صور مؤقتة — ارفع بانراتك من لوحة التحكم ← الإعدادات ← البانرات."}
            </p>
          </div>
        </TiltedHero>
      </section>

      {/* ٢. الأقسام: من قاعدة البيانات، فما يُضاف من لوحة التحكم يظهر هنا */}
      {shownCategories.length > 0 && (
        <section className="section-tight cats">
          <div className="container">
            <header className="section-head">
              <h2>تسوّق حسب القسم</h2>
              <Link to="/products" className="section-link">
                كل الأقسام
              </Link>
            </header>
            <div className="cat-rail">
              {shownCategories.map((c, i) => (
                <motion.div key={c.id} {...rise(i)}>
                  <Link to={`/products?category=${c.id}`} className="cat">
                    <span className="cat-thumb">
                      {c.image ? (
                        <img src={c.image} alt={c.name} loading="lazy" />
                      ) : (
                        <span className="cat-blank">{c.name.slice(0, 1)}</span>
                      )}
                    </span>
                    <span className="cat-label">{c.name}</span>
                  </Link>
                </motion.div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ٤. أحدث المنتجات */}
      <Shelf title="أحدث المنتجات" items={latest} to="/products" reduce={reduce} />

      {/* ٥. أول شريط عريض */}
      {strips[0] && (
        <section className="strip-wrap">
          <div className="container">
            <BannerLink banner={strips[0]} className="strip">
              <img
                src={strips[0].image}
                alt={strips[0].alt || "عرض"}
                loading="lazy"
              />
            </BannerLink>
          </div>
        </section>
      )}

      {/* ٦. العروض */}
      <Shelf
        title="العروض والتخفيضات"
        items={offers}
        to="/products?category=offers"
        reduce={reduce}
      />

      {/* ٧. بقية الأشرطة */}
      {strips.slice(1).map((b) => (
        <section className="strip-wrap" key={b.id}>
          <div className="container">
            <BannerLink banner={b} className="strip">
              <img src={b.image} alt={b.alt || "عرض"} loading="lazy" />
            </BannerLink>
          </div>
        </section>
      ))}

      {/* ٨. المختارة */}
      <Shelf
        title="منتجات مميزة"
        items={featured}
        to="/products?featured=true"
        reduce={reduce}
      />

      {products.length === 0 && (
        <section className="section">
          <div className="container">
            <p className="quiet-note">
              لا توجد منتجات بعد. أضف أول منتج من لوحة التحكم ليظهر هنا.
            </p>
          </div>
        </section>
      )}
    </div>
  );
};

export default Home;
