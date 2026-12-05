import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  BadgePercent,
  Headset,
} from "lucide-react";
import ProductCard from "../../components/ProductCard/ProductCard";
import { useStore } from "../../store/useStore";
import type { Banner, Product } from "../../types";
import "./Home.css";

const ease = [0.22, 1, 0.36, 1] as [number, number, number, number];
const SLIDE_MS = 6000;

const PROMISES = [
  { icon: ShieldCheck, title: "منتجات أصلية", note: "بضمان الوكيل" },
  { icon: Truck, title: "توصيل سريع", note: "شحن لكل المملكة" },
  { icon: BadgePercent, title: "أسعار منافسة", note: "عروض تتجدد" },
  { icon: Headset, title: "دعم فني", note: "قبل الشراء وبعده" },
];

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

const Home: React.FC = () => {
  const { products, categories, banners } = useStore();
  const reduce = useReducedMotion();
  const [slide, setSlide] = useState(0);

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

  // تبديل تلقائي للشرائح، ويتوقف إن طلب المستخدم تقليل الحركة.
  useEffect(() => {
    if (reduce || heroes.length < 2) return;
    const id = window.setInterval(
      () => setSlide((i) => (i + 1) % heroes.length),
      SLIDE_MS,
    );
    return () => window.clearInterval(id);
  }, [reduce, heroes.length]);

  useEffect(() => {
    if (slide >= heroes.length) setSlide(0);
  }, [heroes.length, slide]);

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

  const rise = (i = 0) => ({
    initial: reduce ? false : { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.5, delay: Math.min(i, 6) * 0.05, ease },
  });

  const hero = heroes[slide];

  const Shelf: React.FC<{
    title: string;
    items: Product[];
    to: string;
  }> = ({ title, items, to }) =>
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
              <motion.div key={p.id} {...rise(i)}>
                <ProductCard product={p} />
              </motion.div>
            ))}
          </div>
        </div>
      </section>
    );

  return (
    <div className="home">
      {/* ١. الواجهة: بانرات يرفعها المسؤول، كل واحد برابطه */}
      {heroes.length > 0 && hero && (
        <section className="hero">
          <div className="container">
            <div className="hero-stage">
              <AnimatePresence mode="sync">
                <motion.div
                  key={hero.id}
                  className="hero-layer"
                  initial={reduce ? { opacity: 1 } : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.6, ease }}
                >
                  <BannerLink banner={hero} className="hero-link">
                    <picture>
                      {hero.imageMobile && (
                        <source
                          media="(max-width: 700px)"
                          srcSet={hero.imageMobile}
                        />
                      )}
                      <img
                        src={hero.image}
                        alt={hero.alt || "عرض"}
                        className="hero-img"
                        decoding="async"
                        fetchPriority="high"
                      />
                    </picture>
                  </BannerLink>
                </motion.div>
              </AnimatePresence>

              {heroes.length > 1 && (
                <>
                  <button
                    className="hero-arrow is-prev"
                    aria-label="الشريحة السابقة"
                    onClick={() =>
                      setSlide((i) => (i - 1 + heroes.length) % heroes.length)
                    }
                  >
                    <ChevronRight size={20} />
                  </button>
                  <button
                    className="hero-arrow is-next"
                    aria-label="الشريحة التالية"
                    onClick={() => setSlide((i) => (i + 1) % heroes.length)}
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <div className="hero-dots">
                    {heroes.map((b, i) => (
                      <button
                        key={b.id}
                        className={`hero-dot ${i === slide ? "is-on" : ""}`}
                        aria-label={`الشريحة ${i + 1}`}
                        aria-current={i === slide}
                        onClick={() => setSlide(i)}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* بديل الواجهة قبل رفع أي بانر — لا صور وهمية */}
      {heroes.length === 0 && (
        <section className="hero">
          <div className="container">
            <div className="hero-fallback">
              <h1>تقنية بدون تعقيد</h1>
              <p>
                جوالات، تابلت، شواحن، كفرات، داش كام ومنتجات ذكية — أصلية
                وبأسعار واضحة.
              </p>
              <Link to="/products" className="btn btn-primary btn-lg">
                تسوّق الآن
              </Link>
              <span className="hero-hint">
                لإظهار بانر هنا: لوحة التحكم ← الإعدادات ← البانرات.
              </span>
            </div>
          </div>
        </section>
      )}

      {/* ٢. الوعود */}
      <section className="promises">
        <div className="container promise-row">
          {PROMISES.map((p) => (
            <div key={p.title} className="promise">
              <p.icon size={22} />
              <div>
                <strong>{p.title}</strong>
                <span>{p.note}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ٣. الأقسام: من قاعدة البيانات، فما يُضاف من لوحة التحكم يظهر هنا */}
      {categories.length > 0 && (
        <section className="section-tight cats">
          <div className="container">
            <header className="section-head">
              <h2>تسوّق حسب القسم</h2>
              <Link to="/products" className="section-link">
                كل الأقسام
              </Link>
            </header>
            <div className="cat-rail">
              {categories.map((c, i) => (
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
      <Shelf title="أحدث المنتجات" items={latest} to="/products" />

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
