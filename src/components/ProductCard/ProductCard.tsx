import React from "react";
import { Link } from "react-router-dom";
import { Heart, ShoppingCart, Minus, Plus, Trash2 } from "lucide-react";
import type { Product } from "../../types";
import { useStore } from "../../store/useStore";
import { useToast } from "../Toast/Toast";
import "./ProductCard.css";

interface ProductCardProps {
  product: Product;
}

// بطاقة منتج تقني: صورة مربّعة على سطح رمادي، نسبة الخصم، السعر الأحمر،
// حالة التوفّر، وزر إضافة ممتد بعرض البطاقة.
const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  // اشتراك انتقائي: البطاقة تُرسم فقط إذا تغيّرت كميتها أو مفضّلتها
  const addToCart = useStore((s) => s.addToCart);
  const updateQuantity = useStore((s) => s.updateQuantity);
  const toggleWishlist = useStore((s) => s.toggleWishlist);
  const categories = useStore((s) => s.categories);
  const wishlisted = useStore((s) => s.isInWishlist(product.id));
  const { showToast } = useToast();

  // الكمية الحالية لهذا المنتج في السلة (بدون متغيرات — البطاقة لا تختار متغيرات)
  const cartQty = useStore(
    (s) =>
      s.cart.find(
        (item) =>
          item.product.id === product.id &&
          (!item.selectedVariants ||
            Object.keys(item.selectedVariants).length === 0)
      )?.quantity ?? 0
  );

  const categoryName =
    categories.find((c) => c.id === product.category)?.name || product.category;

  const discount = product.oldPrice
    ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)
    : 0;

  const formatPrice = (price: number) =>
    new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
      maximumFractionDigits: 0,
    }).format(price);

  const soldOut = product.stock === 0;
  const maxQty =
    typeof product.stock === "number" && product.stock > 0
      ? product.stock
      : Infinity;

  const handleAdd = () => {
    addToCart(product);
    showToast(`تمت إضافة "${product.name}" إلى السلة`, "success", 2500);
  };

  const handleIncrease = () => {
    if (cartQty >= maxQty) {
      showToast("وصلت للحد الأقصى المتوفر من هذا المنتج", "info", 2500);
      return;
    }
    updateQuantity(product.id, cartQty + 1);
  };

  const handleDecrease = () => {
    if (cartQty <= 1) {
      updateQuantity(product.id, 0);
      showToast(`تمت إزالة "${product.name}" من السلة`, "info", 2500);
      return;
    }
    updateQuantity(product.id, cartQty - 1);
  };

  return (
    <article className="product-card">
      <div className="product-media">
        <Link
          to={`/product/${product.id}`}
          className="product-image photo-frame"
          aria-label={product.name}
        >
          {product.images[0] ? (
            <img
              src={product.images[0]}
              alt={product.name}
              loading="lazy"
              className="photo"
              width="600"
              height="600"
            />
          ) : (
            <span className="product-image-empty meta">لا توجد صورة</span>
          )}
        </Link>

        {discount > 0 && !soldOut && (
          <span className="product-tag product-tag-sale">‎−{discount}٪</span>
        )}
        {soldOut && <span className="product-tag product-tag-out">نفدت</span>}

        <button
          className={`wish-btn ${wishlisted ? "is-saved" : ""}`}
          aria-label={wishlisted ? "إزالة من المفضلة" : "أضف إلى المفضلة"}
          aria-pressed={wishlisted}
          onClick={() => toggleWishlist(product.id)}
        >
          <Heart size={17} fill={wishlisted ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="product-content">
        {categoryName && (
          <span className="product-category">{categoryName}</span>
        )}

        <h3 className="product-title">
          <Link to={`/product/${product.id}`}>{product.name}</Link>
        </h3>

        <div className="product-pricing">
          <span className="current-price price">
            {formatPrice(product.price)}
          </span>
          {product.oldPrice && (
            <span className="old-price price">
              {formatPrice(product.oldPrice)}
            </span>
          )}
        </div>

        <span className={`stock-pill ${soldOut ? "is-out" : ""}`}>
          {soldOut ? "غير متوفر" : "متوفر"}
        </span>

        {cartQty > 0 && !soldOut ? (
          <div className="qty-stepper" role="group" aria-label="الكمية في السلة">
            <button
              type="button"
              className="qty-btn"
              onClick={handleIncrease}
              disabled={cartQty >= maxQty}
              aria-label="زيادة الكمية"
            >
              <Plus size={16} />
            </button>
            <span className="qty-value" aria-live="polite">
              {cartQty}
            </span>
            <button
              type="button"
              className="qty-btn"
              onClick={handleDecrease}
              aria-label={cartQty <= 1 ? "إزالة من السلة" : "إنقاص الكمية"}
            >
              {cartQty <= 1 ? <Trash2 size={15} /> : <Minus size={16} />}
            </button>
          </div>
        ) : (
          <button
            className="add-to-cart-btn"
            onClick={handleAdd}
            disabled={soldOut}
          >
            <ShoppingCart size={16} />
            {soldOut ? "غير متوفر" : "أضف إلى السلة"}
          </button>
        )}
      </div>
    </article>
  );
};

export default ProductCard;
