import React from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useStore } from "../../store/useStore";
import { PICKUP_LOCATION } from "../../config/pickup";
import PaymentLogos from "../../components/PaymentLogos/PaymentLogos";
import {
  CARD_PAYMENT_LOGOS,
  SUPPORTED_PAYMENT_LOGOS,
} from "../../constants/paymentGateways";
import "./Cart.css";

const CART_PAYMENTS = [...CARD_PAYMENT_LOGOS, ...SUPPORTED_PAYMENT_LOGOS];

const Cart: React.FC = () => {
  const {
    cart,
    removeFromCart,
    updateQuantity,
    getCartTotal,
    clearCart,
    categories,
  } = useStore();
  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
    }).format(price);
  };

  if (cart.length === 0) {
    return (
      <div className="cart-page">
        <div className="container">
          <div className="empty-cart">
            <h2>سلة التسوق فارغة</h2>
            <p>لم تقم بإضافة أي منتجات إلى سلة التسوق بعد</p>
            <Link to="/products" className="btn btn-primary btn-lg">
              تصفح المنتجات
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const subtotal = getCartTotal();
  // استلام من المتجر فقط — لا رسوم شحن
  const total = subtotal;

  return (
    <div className="cart-page">
      <div className="container">
        <div className="cart-header">
          <h1>سلة التسوق</h1>
          <span>{cart.length} منتج</span>
        </div>

        <div className="cart-content">
          {/* Cart Items */}
          <div className="cart-items">
            {cart.map((item, index) => (
              <div key={`${item.product.id}-${index}`} className="cart-item">
                <img
                  src={
                    item.product.images?.[0] ||
                    "https://via.placeholder.com/100"
                  }
                  alt={item.product.name}
                  className="item-image"
                />
                <div className="item-details">
                  <Link
                    to={`/product/${item.product.id}`}
                    className="item-name"
                  >
                    {item.product.name}
                  </Link>
                  <span className="item-category">
                    {categories.find((c) => c.id === item.product.category)
                      ?.name || item.product.category}
                  </span>
                  {/* عرض المتغيرات المختارة */}
                  {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                    <div className="item-variants">
                      {Object.entries(item.selectedVariants).map(([key, value]) => (
                        <span key={key} className="variant-tag">
                          {key}: {value}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="item-price-mobile">
                    {formatPrice(item.product.price)}
                  </div>
                </div>
                <div className="item-quantity">
                  <button
                    className="qty-btn"
                    aria-label="إنقاص الكمية"
                    onClick={() =>
                      updateQuantity(item.product.id, item.quantity - 1, item.selectedVariants)
                    }
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <span className="qty-value">{item.quantity}</span>
                  <button
                    className="qty-btn"
                    aria-label="زيادة الكمية"
                    onClick={() =>
                      updateQuantity(item.product.id, item.quantity + 1, item.selectedVariants)
                    }
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </div>
                <div className="item-price">
                  {formatPrice(item.product.price * item.quantity)}
                </div>
                <button
                  className="remove-btn"
                  aria-label="حذف المنتج من السلة"
                  onClick={() => removeFromCart(item.product.id, item.selectedVariants)}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            ))}

            <div className="cart-actions">
              <Link to="/products" className="btn btn-outline">
                متابعة التسوق
              </Link>
              <button
                className="btn btn-outline btn-danger"
                onClick={clearCart}
              >
                إفراغ السلة
              </button>
            </div>
          </div>

          {/* Cart Summary */}
          <div className="cart-summary">
            <h3>ملخص الطلب</h3>

            <div className="summary-row">
              <span>المجموع الفرعي</span>
              <span>{formatPrice(subtotal)}</span>
            </div>

            <div className="summary-row">
              <span>الاستلام من المتجر</span>
              <span className="free">مجاني</span>
            </div>

            <div className="free-shipping-notice">
              لا يتوفر توصيل — استلم طلبك من: {PICKUP_LOCATION.addressAr}
            </div>

            <div className="summary-total">
              <span>الإجمالي</span>
              <span>{formatPrice(total)}</span>
            </div>

            <Link to="/checkout" className="btn btn-primary btn-lg btn-block">
              إتمام الطلب
            </Link>

            <div className="cart-payments">
              <span>طرق الدفع المتاحة:</span>
              <PaymentLogos logos={CART_PAYMENTS} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Cart;
