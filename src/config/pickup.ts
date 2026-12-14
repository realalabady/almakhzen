// المتجر يبيع أونلاين فقط، والعميل يستلم طلبه بنفسه من الفرع.
// لا يوجد توصيل ولا شحن — كل الطلبات استلام من هذا العنوان.

export const PICKUP_LOCATION = {
  addressAr: "6650 شارع محمد بن سلمان، حي الندى، الرياض 13317",
  addressEn: "6650 Mohammed Bin Salman St, An Nada, Riyadh 13317",
  street: "شارع محمد بن سلمان",
  building: "6650",
  district: "الندى",
  city: "الرياض",
  postalCode: "13317",
  mapsUrl:
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent("6650 Mohammed Bin Salman St, An Nada, Riyadh 13317"),
} as const;

/** طرق الدفع غير المسموح بها: لا دفع عند الاستلام، الدفع أونلاين فقط. */
export const OFFLINE_PAYMENT_METHODS = ["cash"];
