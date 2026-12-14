import React, { useState, useEffect } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useStore } from "../../store/useStore";
import {
  addOrder,
  getSettings,
  updateOrderData,
} from "../../services/firestore";
import { createTamaraCheckout, authorizeTamaraOrder } from "../../services/tamara";
import { createTabbyCheckout, captureTabbyPayment } from "../../services/tabby";
import Header from "../../components/Header/Header";
import Footer from "../../components/Footer/Footer";
import PayPalCardForm from "../../components/PayPalCardForm/PayPalCardForm";
import { useToast } from "../../components/Toast/Toast";
import { PICKUP_LOCATION, OFFLINE_PAYMENT_METHODS } from "../../config/pickup";
import PaymentMethodMedia from "../../components/PaymentMethodMedia/PaymentMethodMedia";
import {
  PAYMENT_GATEWAYS,
  isGatewayId,
  paymentMethodDescription,
} from "../../constants/paymentGateways";
import type { PublicGatewayStatusMap } from "../../constants/paymentGateways";
import { createGatewayCheckout } from "../../services/paymentGateways";
import "./Checkout.css";

interface PaymentMethod {
  id: string;
  name: string;
  enabled: boolean;
}

// كل الطلبات استلام من المتجر — لا توصيل.
const PICKUP_ADDRESS_LINE = `استلام من المتجر: ${PICKUP_LOCATION.addressAr}`;
const pickupAddress = (fullName: string, phone: string) => ({
  fullName,
  phone,
  city: PICKUP_LOCATION.city,
  district: PICKUP_LOCATION.district,
  street: PICKUP_LOCATION.street,
  building: PICKUP_LOCATION.building,
  nationalAddress: "",
});

// إنشاء معرف طلب فريد باستخدام crypto.randomUUID
const generateOrderId = (): string => {
  const uuid =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `ORD-${uuid}`;
};

const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { cart, user, clearCart, getCartTotal, storeInfo } = useStore();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [tamaraProcessing, setTamaraProcessing] = useState(false);
  const [paidWithTamara, setPaidWithTamara] = useState(false);
  const [tabbyProcessing, setTabbyProcessing] = useState(false);
  const [paidWithTabby, setPaidWithTabby] = useState(false);
  const DEFAULT_PAYMENT_METHODS: PaymentMethod[] = [
    { id: "bank", name: "التحويل البنكي", enabled: true },
    { id: "card", name: "بطاقة ائتمان", enabled: true },
    { id: "tamara", name: "تمارا - قسّمها على 3", enabled: true },
    { id: "tabby", name: "تابي - قسّمها على 4", enabled: true },
    { id: "emkan", name: "إمكان - قسّمها على 5", enabled: true },
  ];
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(
    DEFAULT_PAYMENT_METHODS
  );
  // حالة البوابات العامة الخالية من الأسرار (settings/store.paymentGateways).
  // تُقرأ طازجة في كل زيارة: بوابة فُصل اتصالها يجب أن تختفي فوراً.
  const [gatewayStatus, setGatewayStatus] = useState<PublicGatewayStatusMap>({});

  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    notes: "",
    paymentMethod: "card",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cardProcessing, setCardProcessing] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

  // جلب الإعدادات من Firestore
  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const settings = await getSettings();
        if (settings) {
          // قراءة طرق الدفع المفعّلة من الإعدادات مع الرجوع للافتراضية.
          // الدفع عند الاستلام مستبعد دائماً: الشراء أونلاين فقط.
          const online = (settings.payment?.methods || []).filter(
            (m: PaymentMethod) => !OFFLINE_PAYMENT_METHODS.includes(m.id),
          );
          // إمكان أُضيفت بعد حفظ قوائم المتاجر القديمة، فتُلحق إن غابت.
          if (online.length > 0 && !online.some((m: PaymentMethod) => m.id === "emkan")) {
            online.push({ id: "emkan", name: "إمكان - قسّمها على 5", enabled: true });
          }
          if (online.length > 0) {
            setPaymentMethods(online);
          }
          setGatewayStatus(
            (settings as { paymentGateways?: PublicGatewayStatusMap })
              .paymentGateways || {},
          );
        }
      } catch (error) {
        console.error("Error fetching settings:", error);
      }
    };
    fetchSettings();
  }, []);

  // تعبئة بيانات المستخدم
  useEffect(() => {
    if (user) {
      setFormData((prev) => ({
        ...prev,
        fullName: user.name || "",
        phone: user.phone || "",
      }));
    }
  }, [user]);

  // البوابات (MIS Pay) تظهر فقط إن كانت مسجّلة ∧ متصلة بعد اختبار حقيقي على
  // الخادم ∧ غير معطّلة ∧ الإجمالي ≥ الحد الأدنى للمزوّد.
  const cartTotal = getCartTotal();
  const gatewayMethods: PaymentMethod[] = PAYMENT_GATEWAYS.filter((g) => {
    const status = gatewayStatus[g.id];
    return (
      !!status?.connected &&
      status.enabled !== false &&
      cartTotal >= (status.minAmountSAR ?? g.minAmountSAR ?? 0)
    );
  }).map((g) => ({ id: g.id, name: g.name, enabled: true }));
  const availableMethods: PaymentMethod[] = [
    ...paymentMethods.filter((m) => m.enabled),
    ...gatewayMethods,
  ];
  const availableKey = availableMethods.map((m) => m.id).join(",");

  // ضمان أن طريقة الدفع المختارة متاحة؛ وإن اختفت (بوابة فُصلت أو نزل
  // الإجمالي تحت الحد الأدنى) نرجع لأول طريقة متاحة.
  useEffect(() => {
    const ids = availableKey ? availableKey.split(",") : [];
    if (ids.length > 0 && !ids.includes(formData.paymentMethod)) {
      setFormData((prev) => ({ ...prev, paymentMethod: ids[0] }));
    }
  }, [availableKey, formData.paymentMethod]);

  // التعامل مع العودة من Tamara
  useEffect(() => {
    const handleTamaraCallback = async () => {
      const tamaraOrderId = searchParams.get("tamara_order_id");
      const paymentStatus = searchParams.get("paymentStatus");
      const pendingOrder = searchParams.get("order_ref");
      const orderDoc = searchParams.get("order_doc");

      if (tamaraOrderId && paymentStatus === "approved" && pendingOrder && user) {
        setTamaraProcessing(true);
        setStep(2);

        try {
          // الطلب موجود مسبقاً في Firestore (أُنشئ قبل إعادة التوجيه).
          // نستخدم order_doc، ونرجع للتخزين المحلي كنسخة احتياطية فقط.
          let firestoreOrderId = orderDoc || undefined;
          if (!firestoreOrderId) {
            const savedOrderData = localStorage.getItem(
              `tamara_order_${pendingOrder}`
            );
            if (savedOrderData) {
              const parsed = JSON.parse(savedOrderData);
              firestoreOrderId = parsed.firestoreOrderId;
            }
          }

          // تأكيد الطلب مع Tamara (يتحقق الخادم من الملكية والمبلغ)
          const authorizeResult = await authorizeTamaraOrder(
            tamaraOrderId,
            firestoreOrderId,
            pendingOrder
          );
          console.log("Tamara authorize result:", authorizeResult);

          // تحديث الطلب الموجود إلى مدفوع (احتياطياً إن لم يحدّثه الخادم)
          if (firestoreOrderId) {
            await updateOrderData(firestoreOrderId, {
              paymentStatus: "paid",
              paidAt: new Date(),
            });
          }

          // تنظيف البيانات المحفوظة
          localStorage.removeItem(`tamara_order_${pendingOrder}`);

          setOrderPlaced(true);
          setPaidWithTamara(true);
          clearCart();
          setStep(3);

          if (firestoreOrderId) {
            navigate(`/order-confirmation/${firestoreOrderId}`, { replace: true });
          } else {
            navigate("/checkout", { replace: true });
          }
        } catch (error) {
          console.error("Error processing Tamara payment:", error);
          showToast(
            "حدث خطأ أثناء معالجة الدفع بتمارا. يرجى التواصل معنا.",
            "error"
          );
        } finally {
          setTamaraProcessing(false);
        }
      } else if (paymentStatus === "declined" || paymentStatus === "failed") {
        showToast("تم رفض الدفع من تمارا. يرجى المحاولة مرة أخرى.", "error");
        navigate("/checkout", { replace: true });
      }
    };

    handleTamaraCallback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user, clearCart, navigate]);

  // التعامل مع العودة من Tabby
  useEffect(() => {
    const handleTabbyCallback = async () => {
      const tabbyPaymentId = searchParams.get("payment_id");
      const tabbyStatus = searchParams.get("status");
      const pendingOrder = searchParams.get("order_ref");
      const orderDoc = searchParams.get("order_doc");

      if (tabbyPaymentId && tabbyStatus === "AUTHORIZED" && pendingOrder && user) {
        setTabbyProcessing(true);
        setStep(2);

        try {
          // الطلب موجود مسبقاً في Firestore. نستخدم order_doc ونرجع للتخزين
          // المحلي كنسخة احتياطية فقط.
          let firestoreOrderId = orderDoc || undefined;
          if (!firestoreOrderId) {
            const savedOrderData = localStorage.getItem(
              `tabby_order_${pendingOrder}`
            );
            if (savedOrderData) {
              const parsed = JSON.parse(savedOrderData);
              firestoreOrderId = parsed.firestoreOrderId;
            }
          }

          // تأكيد الدفع مع Tabby (يتحقق الخادم من الملكية والمبلغ)
          const captureResult = await captureTabbyPayment(
            tabbyPaymentId,
            firestoreOrderId,
            pendingOrder
          );
          console.log("Tabby capture result:", captureResult);

          // تحديث الطلب الموجود إلى مدفوع (احتياطياً إن لم يحدّثه الخادم)
          if (firestoreOrderId) {
            await updateOrderData(firestoreOrderId, {
              paymentStatus: "paid",
              paidAt: new Date(),
            });
          }

          // تنظيف البيانات المحفوظة
          localStorage.removeItem(`tabby_order_${pendingOrder}`);

          setOrderPlaced(true);
          setPaidWithTabby(true);
          clearCart();
          setStep(3);

          if (firestoreOrderId) {
            navigate(`/order-confirmation/${firestoreOrderId}`, { replace: true });
          } else {
            navigate("/checkout", { replace: true });
          }
        } catch (error) {
          console.error("Error processing Tabby payment:", error);
          showToast(
            "حدث خطأ أثناء معالجة الدفع بتابي. يرجى التواصل معنا.",
            "error"
          );
        } finally {
          setTabbyProcessing(false);
        }
      } else if (tabbyStatus === "REJECTED" || tabbyStatus === "EXPIRED") {
        showToast("تم رفض الدفع من تابي. يرجى المحاولة مرة أخرى.", "error");
        navigate("/checkout", { replace: true });
      }
    };

    handleTabbyCallback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user, clearCart, navigate]);

  // التحقق من السلة
  useEffect(() => {
    if (cart.length === 0 && !orderPlaced) {
      navigate("/cart");
    }
  }, [cart, navigate, orderPlaced]);

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("ar-SA", {
      style: "currency",
      currency: "SAR",
    }).format(price);
  };

  const subtotal = getCartTotal();
  // استلام من المتجر فقط — لا رسوم شحن
  const shipping = 0;
  const total = subtotal;

  const validateStep1 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim()) newErrors.fullName = "الاسم مطلوب";
    if (!formData.phone.trim()) newErrors.phone = "رقم الجوال مطلوب";
    else if (!/^05\d{8}$/.test(formData.phone))
      newErrors.phone = "رقم جوال غير صحيح";

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNextStep = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
    }
  };

  // معالجة الدفع بتمارا
  const handleTamaraPayment = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    setTamaraProcessing(true);

    try {
      // التحقق من توفر المخزون
      const { products } = useStore.getState();
      const stockErrors: string[] = [];
      for (const item of cart) {
        const currentProduct = products.find((p) => p.id === item.product.id);
        if (currentProduct && currentProduct.stock < item.quantity) {
          stockErrors.push(
            `${item.product.name}: متوفر ${currentProduct.stock} فقط (طلبت ${item.quantity})`
          );
        }
      }
      if (stockErrors.length > 0) {
        alert(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" + stockErrors.join("\n")
        );
        setTamaraProcessing(false);
        return;
      }

      const orderReference = generateOrderId();

      // تجهيز بيانات الطلب للحفظ
      const orderDataToSave = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        paymentMethod: "tamara",
        paymentStatus: "pending" as const,
        orderReference,
        fulfillment: "pickup" as const,
        shippingAddress: PICKUP_ADDRESS_LINE,
        address: pickupAddress(formData.fullName, formData.phone),
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // إنشاء الطلب في Firestore قبل إعادة التوجيه (حالة معلّقة).
      // هذا يضمن وجود الطلب حتى لو عاد المستخدم من متصفح مختلف أو مسح التخزين.
      const firestoreOrderId = await addOrder(orderDataToSave);

      // حفظ بيانات الطلب مؤقتاً كنسخة احتياطية فقط
      localStorage.setItem(
        `tamara_order_${orderReference}`,
        JSON.stringify({ ...orderDataToSave, firestoreOrderId })
      );

      // إنشاء عنوان العودة الحالي
      const baseUrl = window.location.origin;

      // تجهيز عناصر الطلب لتمارا
      const tamaraItems = cart.map((item) => ({
        reference_id: item.product.id,
        name: item.product.name,
        quantity: item.quantity,
        unit_price: item.product.price,
        image_url: item.product.images[0] || undefined,
      }));

      // تقسيم الاسم
      const nameParts = formData.fullName.trim().split(" ");
      const firstName = nameParts[0] || formData.fullName;
      const lastName = nameParts.slice(1).join(" ") || firstName;

      // إنشاء جلسة الدفع
      const checkoutResult = await createTamaraCheckout({
        orderReferenceId: orderReference,
        totalAmount: total,
        currency: "SAR",
        items: tamaraItems,
        consumer: {
          first_name: firstName,
          last_name: lastName,
          email: user.email,
          phone: formData.phone.startsWith("+966")
            ? formData.phone
            : `+966${formData.phone.replace(/^0/, "")}`,
        },
        shippingAddress: {
          first_name: firstName,
          last_name: lastName,
          line1: `${PICKUP_LOCATION.building} ${PICKUP_LOCATION.street}، ${PICKUP_LOCATION.district}`,
          city: PICKUP_LOCATION.city,
          phone: formData.phone.startsWith("+966")
            ? formData.phone
            : `+966${formData.phone.replace(/^0/, "")}`,
        },
        shippingAmount: shipping,
        successUrl: `${baseUrl}/checkout?paymentStatus=approved&order_ref=${orderReference}&order_doc=${firestoreOrderId}`,
        failureUrl: `${baseUrl}/checkout?paymentStatus=failed&order_ref=${orderReference}&order_doc=${firestoreOrderId}`,
        cancelUrl: `${baseUrl}/checkout?paymentStatus=cancelled&order_ref=${orderReference}&order_doc=${firestoreOrderId}`,
        description: `طلب #${orderReference}`,
      });

      // توجيه المستخدم لصفحة تمارا
      window.location.href = checkoutResult.checkout_url;
    } catch (error: any) {
      console.error("Error creating Tamara checkout:", error);
      showToast(
        `حدث خطأ أثناء إنشاء جلسة الدفع: ${error.message || "خطأ غير معروف"}`,
        "error"
      );
      setTamaraProcessing(false);
    }
  };

  // معالجة الدفع بتابي
  const handleTabbyPayment = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    setTabbyProcessing(true);

    try {
      // التحقق من توفر المخزون
      const { products } = useStore.getState();
      const stockErrors: string[] = [];
      for (const item of cart) {
        const currentProduct = products.find((p) => p.id === item.product.id);
        if (currentProduct && currentProduct.stock < item.quantity) {
          stockErrors.push(
            `${item.product.name}: متوفر ${currentProduct.stock} فقط (طلبت ${item.quantity})`
          );
        }
      }
      if (stockErrors.length > 0) {
        alert(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" + stockErrors.join("\n")
        );
        setTabbyProcessing(false);
        return;
      }

      const orderReference = generateOrderId();

      // تجهيز بيانات الطلب للحفظ
      const orderDataToSave = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        paymentMethod: "tabby",
        paymentStatus: "pending" as const,
        orderReference,
        fulfillment: "pickup" as const,
        shippingAddress: PICKUP_ADDRESS_LINE,
        address: pickupAddress(formData.fullName, formData.phone),
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // إنشاء الطلب في Firestore قبل إعادة التوجيه (حالة معلّقة)
      const firestoreOrderId = await addOrder(orderDataToSave);

      // حفظ بيانات الطلب مؤقتاً كنسخة احتياطية فقط
      localStorage.setItem(
        `tabby_order_${orderReference}`,
        JSON.stringify({ ...orderDataToSave, firestoreOrderId })
      );

      // إنشاء عنوان العودة الحالي
      const baseUrl = window.location.origin;

      // تجهيز عناصر الطلب لتابي
      const tabbyItems = cart.map((item) => ({
        title: item.product.name,
        quantity: item.quantity,
        unit_price: item.product.price.toFixed(2),
        category: "Electronics",
        reference_id: item.product.id,
        image_url: item.product.images[0] || undefined,
      }));

      // إنشاء جلسة الدفع
      const checkoutResult = await createTabbyCheckout({
        order_reference_id: orderReference,
        amount: total.toFixed(2),
        currency: "SAR",
        items: tabbyItems,
        buyer: {
          name: formData.fullName,
          email: user.email,
          phone: formData.phone.startsWith("+966")
            ? formData.phone
            : `+966${formData.phone.replace(/^0/, "")}`,
        },
        shipping_address: {
          city: PICKUP_LOCATION.city,
          address: `${PICKUP_LOCATION.building} ${PICKUP_LOCATION.street}، ${PICKUP_LOCATION.district}`,
          zip: PICKUP_LOCATION.postalCode,
        },
        success_url: `${baseUrl}/checkout?status=AUTHORIZED&order_ref=${orderReference}&order_doc=${firestoreOrderId}`,
        cancel_url: `${baseUrl}/checkout?status=REJECTED&order_ref=${orderReference}&order_doc=${firestoreOrderId}`,
        failure_url: `${baseUrl}/checkout?status=REJECTED&order_ref=${orderReference}&order_doc=${firestoreOrderId}`,
        description: `طلب #${orderReference}`,
      });

      console.log("Tabby checkout result:", JSON.stringify(checkoutResult, null, 2));

      // التحقق من حالة الجلسة
      if (checkoutResult.status === "rejected") {
        const rejectionReason = checkoutResult.rejection_reason || "غير مؤهل للدفع عبر تابي";
        console.error("Tabby checkout rejected:", rejectionReason);
        throw new Error(`تم رفض طلب الدفع من تابي: ${rejectionReason}`);
      }

      // توجيه المستخدم لصفحة تابي - محاولة عدة مسارات للحصول على الرابط
      const checkoutUrl = 
        checkoutResult.configuration?.available_products?.installments?.[0]?.web_url ||
        checkoutResult.configuration?.available_products?.pay_later?.[0]?.web_url ||
        checkoutResult.web_url ||
        checkoutResult.checkout_url;
      
      if (!checkoutUrl) {
        console.error("No checkout URL found in response:", checkoutResult);
        // محاولة عرض معلومات أكثر عن الاستجابة
        const availableProducts = checkoutResult.configuration?.available_products;
        if (availableProducts) {
          console.log("Available products:", JSON.stringify(availableProducts, null, 2));
        }
        throw new Error("لم يتم الحصول على رابط الدفع من تابي. قد يكون المبلغ أو بيانات العميل غير مؤهلة.");
      }
      
      window.location.href = checkoutUrl;
    } catch (error: any) {
      console.error("Error creating Tabby checkout:", error);
      showToast(
        `حدث خطأ أثناء إنشاء جلسة الدفع بتابي: ${error.message || "خطأ غير معروف"}`,
        "error"
      );
      setTabbyProcessing(false);
    }
  };

  const handleSubmitOrder = async () => {
    if (!user) {
      navigate("/login");
      return;
    }

    setLoading(true);

    try {
      // التحقق من توفر المخزون قبل إرسال الطلب
      const { products } = useStore.getState();
      const stockErrors: string[] = [];
      for (const item of cart) {
        const currentProduct = products.find((p) => p.id === item.product.id);
        if (currentProduct && currentProduct.stock < item.quantity) {
          stockErrors.push(
            `${item.product.name}: متوفر ${currentProduct.stock} فقط (طلبت ${item.quantity})`,
          );
        }
      }
      if (stockErrors.length > 0) {
        showToast(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" +
            stockErrors.join("\n"),
          "error"
        );
        setLoading(false);
        return;
      }

      // بوابة دفع (MIS Pay): لا يُكتب أي طلب هنا. الخادم يحفظ مسوّدة في
      // pending_payments وينشئ الطلب بعد تأكيد الدفع من المزوّد فقط —
      // فلا رسالة تأكيد ولا خصم مخزون لسلّة قد لا تُدفع.
      if (isGatewayId(formData.paymentMethod)) {
        const { redirectUrl, orderRef } = await createGatewayCheckout({
          gateway: formData.paymentMethod,
          // للتحقق فقط: الخادم يعيد حساب الأسعار من مستندات المنتجات
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
          })),
          total,
          customer: formData.fullName,
          email: user.email,
          phone: formData.phone,
          fulfillment: "pickup",
          shippingAddress: PICKUP_ADDRESS_LINE,
          address: {
            city: PICKUP_LOCATION.city,
            district: PICKUP_LOCATION.district,
            street: PICKUP_LOCATION.street,
            building: PICKUP_LOCATION.building,
            nationalAddress: "",
          },
          notes: formData.notes,
        });

        // السلّة تبقى: من يُلغي عند المزوّد يعود ويجدها. صفحة العودة تُفرغها
        // بعد تأكيد الدفع.
        sessionStorage.setItem(
          "pendingGatewayPayment",
          JSON.stringify({ gateway: formData.paymentMethod, orderRef }),
        );
        window.location.assign(redirectUrl);
        return;
      }

      const isEmkan = formData.paymentMethod === "emkan";

      const orderData = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        paymentMethod: formData.paymentMethod,
        // إمكان: الطلب يُنشأ الآن والدفع لاحقاً عبر رابط يرسله المتجر.
        ...(isEmkan ? { paymentStatus: "pending" as const } : {}),
        fulfillment: "pickup" as const,
        shippingAddress: PICKUP_ADDRESS_LINE,

        address: pickupAddress(formData.fullName, formData.phone),
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // المخزون يُخصم على الخادم داخل onOrderCreated (معاملة ذرية)
      const newOrderId = await addOrder(orderData);

      setOrderPlaced(true);
      clearCart();
      setStep(3);
      navigate(`/order-confirmation/${newOrderId}`, { replace: true });
    } catch (error) {
      console.error("Error creating order:", error);
      // رفض البوابة (مثل الحد الأدنى أو بيانات ناقصة) يصل failed-precondition
      // برسالة عربية مقروءة من الخادم؛ غيره رسالة عامة.
      const code = (error as { code?: string })?.code;
      const message = (error as { message?: string })?.message;
      showToast(
        code === "functions/failed-precondition" && message
          ? message
          : "حدث خطأ أثناء إنشاء الطلب. يرجى المحاولة مرة أخرى.",
        "error",
      );
    } finally {
      setLoading(false);
    }
  };

  // التعامل مع نجاح الدفع بالبطاقة
  const handleCardPaymentSuccess = async (captureData: {
    paypalOrderId: string;
    captureId: string;
    status: string;
  }) => {
    if (!user) {
      navigate("/login");
      return;
    }

    setLoading(true);

    try {
      // التحقق من توفر المخزون
      const { products } = useStore.getState();
      const stockErrors: string[] = [];
      for (const item of cart) {
        const currentProduct = products.find((p) => p.id === item.product.id);
        if (currentProduct && currentProduct.stock < item.quantity) {
          stockErrors.push(
            `${item.product.name}: متوفر ${currentProduct.stock} فقط (طلبت ${item.quantity})`,
          );
        }
      }
      if (stockErrors.length > 0) {
        showToast(
          "بعض المنتجات غير متوفرة بالكمية المطلوبة:\n" +
            stockErrors.join("\n"),
          "error"
        );
        setLoading(false);
        return;
      }

      const orderData = {
        userId: user.id,
        customer: formData.fullName,
        email: user.email,
        phone: formData.phone,
        items: cart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price,
          image: item.product.images[0] || "",
        })),
        total: total,
        subtotal: subtotal,
        shippingCost: shipping,
        status: "pending" as const,
        paymentMethod: "card",
        paymentStatus: "paid" as const,
        paypalOrderId: captureData.paypalOrderId,
        paypalCaptureId: captureData.captureId,
        paidAt: new Date(),
        fulfillment: "pickup" as const,
        shippingAddress: PICKUP_ADDRESS_LINE,
        address: pickupAddress(formData.fullName, formData.phone),
        notes: formData.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      // المخزون يُخصم على الخادم داخل onOrderCreated (معاملة ذرية)
      const newOrderId = await addOrder(orderData);

      setOrderPlaced(true);
      clearCart();
      setStep(3);
      navigate(`/order-confirmation/${newOrderId}`, { replace: true });
    } catch (error) {
      console.error("Error creating order after card payment:", error);
      showToast(
        "تم الدفع بنجاح ولكن حدث خطأ في حفظ الطلب. يرجى التواصل معنا.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  };

  // التعامل مع خطأ الدفع بالبطاقة
  const handleCardPaymentError = (error: string) => {
    console.error("Card payment error:", error);
    showToast(`خطأ في الدفع: ${error}`, "error");
  };

  // تهيئة معرف الطلب للدفع بالبطاقة
  useEffect(() => {
    if (step === 2 && formData.paymentMethod === "card" && !pendingOrderId) {
      setPendingOrderId(generateOrderId());
    }
  }, [step, formData.paymentMethod, pendingOrderId]);

  // صفحة تسجيل الدخول إذا لم يكن هناك مستخدم
  if (!user) {
    return (
      <>
        <Header />
        <div className="checkout-page">
          <div className="container">
            <div className="login-required">
              <h2>يجب تسجيل الدخول أولاً</h2>
              <p>قم بتسجيل الدخول لإتمام عملية الشراء</p>
              <Link to="/login" className="btn btn-primary btn-lg">
                تسجيل الدخول
              </Link>
            </div>
          </div>
        </div>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <div className="checkout-page">
        <div className="container">
          {/* خطوات الطلب */}
          <div className="checkout-steps">
            <div
              className={`step ${step >= 1 ? "active" : ""} ${step > 1 ? "completed" : ""}`}
            >
              <span className="step-number">
                {step > 1 ? <></> : "1"}
              </span>
              <span className="step-label">الاستلام</span>
            </div>
            <div className="step-line"></div>
            <div
              className={`step ${step >= 2 ? "active" : ""} ${step > 2 ? "completed" : ""}`}
            >
              <span className="step-number">
                {step > 2 ? <></> : "2"}
              </span>
              <span className="step-label">الدفع</span>
            </div>
            <div className="step-line"></div>
            <div className={`step ${step >= 3 ? "active" : ""}`}>
              <span className="step-number">3</span>
              <span className="step-label">التأكيد</span>
            </div>
          </div>

          {step < 3 && (
            <div className="checkout-content">
              {/* الخطوة 1: بيانات الاستلام */}
              {step === 1 && (
                <div className="checkout-form">
                  <div className="form-card">
                    <div className="card-header">
                      <h2>الاستلام من المتجر</h2>
                    </div>
                    <div className="form-body">
                      <div className="pickup-location">
                        <strong>موقع الاستلام</strong>
                        <p>{PICKUP_LOCATION.addressAr}</p>
                        <p className="pickup-note">
                          الشراء أونلاين فقط، ولا يتوفر توصيل. استلم طلبك من
                          المتجر بعد تأكيده.
                        </p>
                        <a
                          href={PICKUP_LOCATION.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-outline"
                        >
                          عرض الموقع على الخريطة
                        </a>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label>الاسم الكامل *</label>
                          <input
                            type="text"
                            value={formData.fullName}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                fullName: e.target.value,
                              })
                            }
                            placeholder="الاسم الكامل"
                            className={errors.fullName ? "error" : ""}
                          />
                          {errors.fullName && (
                            <span className="error-text">
                              {errors.fullName}
                            </span>
                          )}
                        </div>
                        <div className="form-group">
                          <label>رقم الجوال *</label>
                          <input
                            type="tel"
                            value={formData.phone}
                            onChange={(e) =>
                              setFormData({
                                ...formData,
                                phone: e.target.value,
                              })
                            }
                            placeholder="05xxxxxxxx"
                            className={errors.phone ? "error" : ""}
                          />
                          {errors.phone && (
                            <span className="error-text">{errors.phone}</span>
                          )}
                        </div>
                      </div>
                      <div className="form-group">
                        <label>ملاحظات إضافية (اختياري)</label>
                        <textarea
                          value={formData.notes}
                          onChange={(e) =>
                            setFormData({ ...formData, notes: e.target.value })
                          }
                          placeholder="أي ملاحظات على الطلب..."
                          rows={3}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="form-actions">
                    <Link to="/cart" className="btn btn-outline">
                      العودة للسلة
                    </Link>
                    <button
                      className="btn btn-primary"
                      onClick={handleNextStep}
                    >
                      التالي: طريقة الدفع
                    </button>
                  </div>
                </div>
              )}

              {/* الخطوة 2: الدفع */}
              {step === 2 && (
                <div className="checkout-form">
                  <div className="form-card">
                    <div className="card-header">
                      <h2>طريقة الدفع</h2>
                    </div>
                    <div className="form-body">
                      <div className="payment-options">
                        {availableMethods
                          .map((method) => (
                            <label key={method.id} className="payment-option">
                              <input
                                type="radio"
                                name="paymentMethod"
                                value={method.id}
                                checked={formData.paymentMethod === method.id}
                                onChange={(e) =>
                                  setFormData({
                                    ...formData,
                                    paymentMethod: e.target.value,
                                  })
                                }
                              />
                              <div className="option-content">
                                {(method.id === "emkan" || isGatewayId(method.id)) && (
                                  <PaymentMethodMedia methodId={method.id} />
                                )}
                                {method.id === "tamara" && (
                                  <img
                                    src="https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg" 
                                    alt="Tamara" 
                                    className="tamara-badge"
                                  />
                                )}
                                {method.id === "tabby" && (
                                  <svg className="tabby-badge" viewBox="0 0 560 180" xmlns="http://www.w3.org/2000/svg">
                                    <path fill="#3BFFC0" d="M77.6 137.9c42.4 0 76.9-30.8 76.9-68.9S120 0 77.6 0 .8 30.8.8 69s34.4 68.9 76.8 68.9z"/>
                                    <path fill="#292929" d="M103.6 69c0 14.3-11.6 25.9-25.9 25.9S51.8 83.3 51.8 69s11.6-25.9 25.9-25.9 25.9 11.6 25.9 25.9z"/>
                                    <path fill="#292929" d="M207.4 27.6v17.3h-21.6v73.8h-20.5V44.9h-21.5V27.6h63.6zm54.6 0h20.5v91.1h-20.5v-5.1c-5.8 4.5-13.2 7.1-21.3 7.1-20.7 0-37.5-18.8-37.5-42s16.8-42 37.5-42c8.1 0 15.5 2.6 21.3 7.1v-16.2zm0 59.1c0-13.8-9.4-25-21-25s-21 11.2-21 25 9.4 25 21 25 21-11.2 21-25zm78.5-50.1c20.7 0 37.5 18.8 37.5 42s-16.8 42-37.5 42c-8.1 0-15.5-2.6-21.3-7.1v44.2h-20.5V27.6h20.5v5.1c5.8-4.5 13.2-7.1 21.3-7.1zm-4.3 67c11.6 0 21-11.2 21-25s-9.4-25-21-25-21 11.2-21 25 9.4 25 21 25zm87.8-67c20.7 0 37.5 18.8 37.5 42s-16.8 42-37.5 42c-8.1 0-15.5-2.6-21.3-7.1v44.2h-20.5V27.6h20.5v5.1c5.8-4.5 13.2-7.1 21.3-7.1zm-4.3 67c11.6 0 21-11.2 21-25s-9.4-25-21-25-21 11.2-21 25 9.4 25 21 25zm51.8-76.1h20.5l23.8 54.1 23.8-54.1h22.1l-56.5 126h-22.1l21.2-47.7-32.8-78.3z"/>
                                  </svg>
                                )}
                                <div>
                                  <strong>{method.name}</strong>
                                  {method.id === "bank" && (
                                    <span>تحويل إلى الحساب البنكي</span>
                                  )}
                                  {method.id === "card" && (
                                    <span>Visa, Mastercard, Mada</span>
                                  )}
                                  {method.id === "tamara" && (
                                    <span>اشترِ الآن وادفع لاحقاً على 3 دفعات بدون فوائد</span>
                                  )}
                                  {method.id === "tabby" && (
                                    <span>اشترِ الآن وادفع لاحقاً على 4 دفعات بدون فوائد</span>
                                  )}
                                  {(method.id === "emkan" || isGatewayId(method.id)) && (
                                    <span>{paymentMethodDescription(method.id)}</span>
                                  )}
                                </div>
                              </div>
                            </label>
                          ))}
                      </div>

                      {formData.paymentMethod === "emkan" && (
                        <div className="emkan-details">
                          <div className="emkan-info">
                            <div className="emkan-installments">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <div className="installment" key={n}>
                                  <span className="label">الدفعة {n}</span>
                                  <span className="amount">{formatPrice(total / 5)}</span>
                                </div>
                              ))}
                            </div>
                            <p className="emkan-note">
                              بعد تأكيد الطلب يتواصل معك المتجر عبر واتساب برابط الدفع من إمكان.
                            </p>
                          </div>
                        </div>
                      )}

                      {isGatewayId(formData.paymentMethod) && (
                        <p className="gateway-note">
                          ستنتقل إلى صفحة الدفع الآمنة لدى{" "}
                          {availableMethods.find((m) => m.id === formData.paymentMethod)?.name}
                          {" "}لإكمال الدفع، ثم تعود إلى المتجر تلقائياً.
                        </p>
                      )}

                      {formData.paymentMethod === "bank" && (
                        <div className="bank-details">
                          <h4>بيانات الحساب البنكي</h4>
                          <p>
                            <strong>البنك:</strong> البنك الأهلي
                          </p>
                          <p>
                            <strong>اسم الحساب:</strong> {storeInfo.storeName || "متجري"}
                          </p>
                          <p>
                            <strong>رقم الآيبان:</strong>{" "}
                            SA0000000000000000000000
                          </p>
                          <p className="note">
                            يرجى إرسال إيصال التحويل عبر الواتساب
                          </p>
                        </div>
                      )}

                      {formData.paymentMethod === "card" && pendingOrderId && (
                        <PayPalCardForm
                          amount={total}
                          currency="SAR"
                          orderId={pendingOrderId}
                          items={cart.map((item) => ({
                            productId: item.product.id,
                            quantity: item.quantity,
                          }))}
                          onSuccess={handleCardPaymentSuccess}
                          onError={handleCardPaymentError}
                          onProcessing={setCardProcessing}
                        />
                      )}

                      {formData.paymentMethod === "tamara" && (
                        <div className="tamara-details">
                          <div className="tamara-info">
                            <img 
                              src="https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg" 
                              alt="Tamara" 
                              className="tamara-logo"
                            />
                            <h4>قسّمها على 3 دفعات بدون فوائد</h4>
                            <div className="tamara-installments">
                              <div className="installment">
                                <span className="label">اليوم</span>
                                <span className="amount">{formatPrice(total / 3)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهر</span>
                                <span className="amount">{formatPrice(total / 3)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهرين</span>
                                <span className="amount">{formatPrice(total / 3)}</span>
                              </div>
                            </div>
                            <p className="tamara-note">
                              سيتم تحويلك لصفحة تمارا لإتمام الدفع
                            </p>
                          </div>
                          <button
                            className="btn btn-tamara"
                            onClick={handleTamaraPayment}
                            disabled={tamaraProcessing}
                          >
                            {tamaraProcessing ? (
                              <>
                                جاري التحويل لتمارا...
                              </>
                            ) : (
                              <>
                                الدفع عبر تمارا - {formatPrice(total)}
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {formData.paymentMethod === "tabby" && (
                        <div className="tabby-details">
                          <div className="tabby-info">
                            <svg className="tabby-logo" viewBox="0 0 560 180" xmlns="http://www.w3.org/2000/svg">
                              <path fill="#3BFFC0" d="M77.6 137.9c42.4 0 76.9-30.8 76.9-68.9S120 0 77.6 0 .8 30.8.8 69s34.4 68.9 76.8 68.9z"/>
                              <path fill="#292929" d="M103.6 69c0 14.3-11.6 25.9-25.9 25.9S51.8 83.3 51.8 69s11.6-25.9 25.9-25.9 25.9 11.6 25.9 25.9z"/>
                              <path fill="#292929" d="M207.4 27.6v17.3h-21.6v73.8h-20.5V44.9h-21.5V27.6h63.6zm54.6 0h20.5v91.1h-20.5v-5.1c-5.8 4.5-13.2 7.1-21.3 7.1-20.7 0-37.5-18.8-37.5-42s16.8-42 37.5-42c8.1 0 15.5 2.6 21.3 7.1v-16.2zm0 59.1c0-13.8-9.4-25-21-25s-21 11.2-21 25 9.4 25 21 25 21-11.2 21-25zm78.5-50.1c20.7 0 37.5 18.8 37.5 42s-16.8 42-37.5 42c-8.1 0-15.5-2.6-21.3-7.1v44.2h-20.5V27.6h20.5v5.1c5.8-4.5 13.2-7.1 21.3-7.1zm-4.3 67c11.6 0 21-11.2 21-25s-9.4-25-21-25-21 11.2-21 25 9.4 25 21 25zm87.8-67c20.7 0 37.5 18.8 37.5 42s-16.8 42-37.5 42c-8.1 0-15.5-2.6-21.3-7.1v44.2h-20.5V27.6h20.5v5.1c5.8-4.5 13.2-7.1 21.3-7.1zm-4.3 67c11.6 0 21-11.2 21-25s-9.4-25-21-25-21 11.2-21 25 9.4 25 21 25zm51.8-76.1h20.5l23.8 54.1 23.8-54.1h22.1l-56.5 126h-22.1l21.2-47.7-32.8-78.3z"/>
                            </svg>
                            <h4>قسّمها على 4 دفعات بدون فوائد</h4>
                            <div className="tabby-installments">
                              <div className="installment">
                                <span className="label">اليوم</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهر</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد شهرين</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                              <div className="installment">
                                <span className="label">بعد 3 شهور</span>
                                <span className="amount">{formatPrice(total / 4)}</span>
                              </div>
                            </div>
                            <p className="tabby-note">
                              سيتم تحويلك لصفحة تابي لإتمام الدفع
                            </p>
                          </div>
                          <button
                            className="btn btn-tabby"
                            onClick={handleTabbyPayment}
                            disabled={tabbyProcessing}
                          >
                            {tabbyProcessing ? (
                              <>
                                جاري التحويل لتابي...
                              </>
                            ) : (
                              <>
                                الدفع عبر تابي - {formatPrice(total)}
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="form-actions">
                    <button
                      className="btn btn-outline"
                      onClick={() => setStep(1)}
                      disabled={cardProcessing || tamaraProcessing || tabbyProcessing}
                    >
                      السابق
                    </button>
                    {formData.paymentMethod !== "card" && formData.paymentMethod !== "tamara" && formData.paymentMethod !== "tabby" && (
                      <button
                        className="btn btn-primary"
                        onClick={handleSubmitOrder}
                        disabled={loading}
                      >
                        {loading ? (
                          <>
                          جاري إرسال الطلب...
                        </>
                      ) : formData.paymentMethod === "emkan" ? (
                        `تأكيد الطلب (قيد الانتظار) - ${formatPrice(total)}`
                      ) : isGatewayId(formData.paymentMethod) ? (
                        `المتابعة إلى الدفع - ${formatPrice(total)}`
                      ) : (
                        `تأكيد الطلب - ${formatPrice(total)}`
                      )}
                    </button>
                    )}
                  </div>
                </div>
              )}

              {/* ملخص الطلب */}
              <div className="order-summary">
                <h3>ملخص الطلب</h3>
                <div className="summary-items">
                  {cart.map((item) => (
                    <div key={item.product.id} className="summary-item">
                      <img
                        src={
                          item.product.images?.[0] ||
                          "https://via.placeholder.com/80"
                        }
                        alt={item.product.name}
                      />
                      <div className="item-info">
                        <span className="item-name">{item.product.name}</span>
                        <span className="item-qty">
                          الكمية: {item.quantity}
                        </span>
                      </div>
                      <span className="item-price">
                        {formatPrice(item.product.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="summary-totals">
                  <div className="summary-row">
                    <span>المجموع الفرعي</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  <div className="summary-row">
                    <span>الاستلام من المتجر</span>
                    <span className="free">مجاني</span>
                  </div>
                  <div className="summary-row total">
                    <span>الإجمالي</span>
                    <span>{formatPrice(total)}</span>
                  </div>
                </div>
                <div className="shipping-info">
                  <span>
                    استلام من المتجر: {PICKUP_LOCATION.addressAr}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* الخطوة 3: التأكيد */}
          {step === 3 && (
            <div className="order-success">
              <div className="success-icon">
              </div>
              <h1>تم استلام طلبك بنجاح!</h1>
              {paidWithTamara && (
                <div className="payment-success-badge">
                  <img 
                    src="https://cdn.tamara.co/assets/svg/tamara-logo-badge-ar.svg" 
                    alt="Tamara" 
                  />
                  <span>تم الدفع بنجاح عبر تمارا ✓</span>
                </div>
              )}
              {paidWithTabby && (
                <div className="payment-success-badge tabby-success">
                  <img 
                    src="https://checkout.tabby.ai/tabby-badge.png" 
                    alt="Tabby" 
                  />
                  <span>تم الدفع بنجاح عبر تابي ✓</span>
                </div>
              )}
              <p>شكراً لك على طلبك. {(paidWithTamara || paidWithTabby) ? 'تم استلام الدفع، وسنبلغك عندما يصبح طلبك جاهزاً للاستلام من المتجر.' : 'سنتواصل معك قريباً لتأكيد الطلب.'}</p>

              <div className="order-actions">
                <Link to="/account" className="btn btn-primary">
                  تتبع طلباتي
                </Link>
                <Link to="/products" className="btn btn-outline">
                  متابعة التسوق
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
      <Footer />
    </>
  );
};

export default Checkout;
