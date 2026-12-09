/**
 * أدوات مشتركة لسحب كتالوج متاجر سلة عبر الـ API العام (بلا مفاتيح).
 * يستعملها salla-import.mjs و salla-category-import.mjs.
 *
 * أفخاخ الـ API تعلّمناها عملياً:
 * - ‎/products?category=<id> يتجاهل الفلتر ويعيد الكتالوج كله.
 *   الصحيح: ?source=categories&source_value[]=<id>
 * - ‎/products/<id> يعيد 410؛ التفاصيل من /products/<id>/details وحدها.
 * - sitemap.xml قد يحتوي مئات روابط منتجات محذوفة (404)، فلا يُعتمد كمصدر.
 * - صفحات HTML محمية بحدّ معدّل (429 "التحقق البشري")، فتُجلب واحدة واحدة
 *   بفاصل زمني وتُخزَّن على القرص ليكمل التشغيل التالي من حيث توقف.
 */

import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export const API = "https://api.salla.dev/store/v1";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const log = (...a) => console.log(...a);

export function client(storeIdentifier, cacheDir, pageDelayMs = 2500) {
  const headers = { "Store-Identifier": storeIdentifier };

  async function api(path) {
    const url = path.startsWith("http") ? path : `${API}${path}`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await fetch(url, { headers });
      if (res.ok) return res.json();
      if (res.status === 404) return null;
      if (attempt === 3) throw new Error(`HTTP ${res.status} ${url}`);
      await sleep(600 * attempt);
    }
  }

  /** كل صفحات نتيجة مرقّمة بـ cursor. */
  async function paged(path) {
    const rows = [];
    let url = path;
    while (url) {
      const d = await api(url);
      rows.push(...(d.data || []));
      url = d.cursor?.next || null;
    }
    return rows;
  }

  /** منتجات قسم واحد (بمعرّفه الرقمي)، بما فيها أقسامه الفرعية. */
  const categoryProducts = (categoryId) =>
    paged(`/products?per_page=50&source=categories&source_value[]=${categoryId}`);

  /** صفحة المنتج من الكاش، أو جلب واحد بفاصل زمني. null عند الحجب. */
  async function productPage(pid, url) {
    const file = resolve(cacheDir, `${pid}.html`);
    if (existsSync(file)) return readFileSync(file, "utf8");
    await sleep(pageDelayMs);
    let res;
    try {
      res = await fetch(url);
    } catch {
      return null;
    }
    if (!res.ok) return null;
    const html = await res.text();
    if (!html.includes(`details-slider-${pid}`)) return null; // صفحة تحقق لا صفحة منتج
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(file, html, "utf8");
    return html;
  }

  return { api, paged, categoryProducts, productPage };
}

// ==================== شجرة الأقسام ====================

/** شجرة سلة -> Map<sourceCategoryId, { name, parent, hash }> */
export function flattenCats(nodes, parent = null, acc = new Map()) {
  for (const n of nodes) {
    // بعض الأقسام تعود بلا id_ أو بلا اسم (قسم مخفي أو تالف) — نتجاهلها
    if (n.id_ == null) continue;
    const name = (n.name || "").trim();
    acc.set(String(n.id_), { name, parent, hash: n.id });
    flattenCats(n.sub_categories || [], name || parent, acc);
  }
  return acc;
}

/** أسماء أقسام المتجر المحلي -> معرّفاتها الإنجليزية الثابتة. */
export function localCategoryMap(defaultCategoriesTsPath) {
  const ts = readFileSync(defaultCategoriesTsPath, "utf8");
  const map = new Map();
  for (const m of ts.matchAll(/id:\s*"([^"]+)"\s*,\s*name:\s*"([^"]+)"/g)) {
    map.set(m[2].trim(), m[1]);
  }
  if (!map.size) throw new Error("فشل استخراج الأقسام من defaultCategories.ts");
  return map;
}

// ==================== قراءة صفحة المنتج ====================

export const unescapeAttr = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** صور المعرض + خيارات المتغيرات + معرّفات الأقسام من صفحة المنتج. */
export function parsePage(html, pid) {
  const images = [];
  const slider = html.match(
    new RegExp(`id="details-slider-${pid}"[\\s\\S]{0,300}?data-images='([^']*)'`),
  );
  if (slider) {
    try {
      for (const img of JSON.parse(unescapeAttr(slider[1]))) {
        if (img.type === "image" && img.url) images.push(img.url);
      }
    } catch {
      /* معرض تالف: نكمل بصورة الـ API */
    }
  }

  let options = [];
  const om = html.match(/<salla-product-options[^>]*\soptions="([^"]*)"/);
  if (om) {
    try {
      options = JSON.parse(unescapeAttr(om[1]));
    } catch {
      options = [];
    }
  }

  const catIds = [...new Set([...html.matchAll(/\/c(\d+)/g)].map((m) => m[1]))];
  return { images, options, catIds };
}

/** خيارات سلة -> variantTypes/variants بصيغة المتجر. */
export function buildVariants(options, basePrice) {
  const usable = (options || []).filter((o) => (o.details || []).length);
  if (!usable.length) return { variantTypes: [], variants: [] };

  const variantTypes = usable.map((o) => ({
    name: o.name,
    options: o.details.map((d) => ({
      name: d.name,
      value: d.name,
      // خيار اللون يحمل كود اللون في image؛ الصور الحقيقية تأتي من المعرض
      ...(d.image && !String(d.image).startsWith("#") ? { image: d.image } : {}),
    })),
  }));

  let combos = [{ options: {}, extra: 0, out: false }];
  for (const o of usable) {
    const next = [];
    for (const c of combos) {
      for (const d of o.details) {
        next.push({
          options: { ...c.options, [o.name]: d.name },
          extra: c.extra + Number(d.additional_price || 0),
          out: c.out || Boolean(d.is_out),
        });
      }
    }
    combos = next;
  }
  const variants = combos.map((c, i) => ({
    id: `v${i + 1}`,
    options: c.options,
    price: basePrice + c.extra,
    stock: c.out ? 0 : 99,
    images: [],
  }));
  return { variantTypes, variants };
}

/** صف الـ API + تفاصيله + صفحته -> منتج بصيغة مستورد JSON في اللوحة. */
export function toProduct({ row, det, html, category, subcategory, domain }) {
  const p = det || row;
  const pid = String(row.id);
  const { images, options } = html ? parsePage(html, pid) : { images: [], options: [] };

  const price = Number(p.sale_price || p.price || 0);
  const regular = Number(p.regular_price || 0);
  const oldPrice = regular > price ? regular : undefined;

  const apiImage = p.image?.url || row.image?.url || row.original_image;
  const gallery = images.length ? images : apiImage ? [apiImage] : [];
  const { variantTypes, variants } = buildVariants(options, price);

  return {
    name: p.name,
    nameEn: "",
    description: p.description || "",
    price,
    ...(oldPrice ? { oldPrice } : {}),
    category,
    ...(subcategory ? { subcategory } : {}),
    images: gallery,
    // الكمية -1 عند سلة تعني مخزوناً غير محدود
    stock: p.quantity > 0 ? p.quantity : p.is_out_of_stock ? 0 : 99,
    featured: Boolean(row.pinned),
    ...(p.sku ? { specs: { SKU: String(p.sku) } } : {}),
    ...(variantTypes.length ? { hasVariants: true, variantTypes, variants } : {}),
    supplierUrl: row.url,
    supplierName: domain,
    externalId: pid,
  };
}
