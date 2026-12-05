import React from "react";
import { Link } from "react-router-dom";
import { Heart, ShoppingCart } from "lucide-react";
import type { Product } from "../../types";
import { useStore } from "../../store/useStore";
import "./ProductCard.css";

interface ProductCardProps {
  product: Product;
}

// بطاقة منتج تقني: صورة مربّعة على سطح رمادي، نسبة الخصم، السعر الأحمر،
// حالة التوفّر، وزر إضافة ممتد بعرض البطاقة.
const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { addToCart, toggleWishlist, isInWishlist, categories } = useStore();
  const wishlisted = isInWishlist(product.id);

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

        <button
          className="add-to-cart-btn"
          onClick={() => addToCart(product)}
          disabled={soldOut}
        >
          <ShoppingCart size={16} />
          {soldOut ? "غير متوفر" : "أضف إلى السلة"}
        </button>
      </div>
    </article>
  );
};

export default ProductCard;
