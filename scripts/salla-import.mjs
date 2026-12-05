#!/usr/bin/env node
/**
 * يسحب كامل كتالوج متجر سلة (منتجات + أسعار + صور + متغيرات + أقسام)
 * ويكتبه ملف JSON جاهزاً للاستيراد من: لوحة التحكم ← المنتجات ← استيراد JSON.
 *
 *   node scripts/salla-import.mjs [domain] [storeIdentifier]
 *
 * الافتراضي: المخزن الخاص. الناتج: scripts/out/salla-products.json
 *
 * المصادر (عامة، بلا مفاتيح):
 *   api.salla.dev/store/v1/categories     شجرة الأقسام
 *   .../products                          كل المنتجات المنشورة (ترقيم cursor)
 *   .../products/<id>/details             السعر، السعر قبل الخصم، الوصف، الكمية
 *   صفحة المنتج (HTML)                    صور المعرض + خيارات المتغيرات + القسم
 *
 * تحذيرات تعلّمناها من هذا المتجر تحديداً:
 * - sitemap.xml يحتوي مئات روابط منتجات محذوفة (404 على الـ API)، فقائمة
 *   المنتجات تأتي من /products لا من sitemap.
 * - ‎/products?category=<id> يتجاهل الفلتر ويعيد الكتالوج كله، فعضوية الأقسام
 *   تُقرأ من روابط /c<id> في صفحة المنتج، واحتياطياً من row.category.name.
 * - ‎/products/<id> يعيد 410؛ التفاصيل من /products/<id>/details وحدها.
 * - صفحات HTML محمية بحدّ معدّل (429 "التحقق البشري")، لذلك تُجلب واحدة واحدة
 *   بفاصل زمني وتُخزَّن في scripts/.cache. إعادة التشغيل تكمل من حيث توقفت.
 */

import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DOMAIN = process.argv[2] || "almakhzn-al5aas.com";
const STORE_ID = process.argv[3] || "840486439";
const API = "https://api.salla.dev/store/v1";
const OUT = resolve(HERE, "out/salla-products.json");
const CACHE = resolve(HERE, ".cache");
const PAGE_DELAY_MS = 2500;

const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path) {
  const url = path.startsWith("http") ? path : `${API}${path}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { headers: { "Store-Identifier": STORE_ID } });
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (attempt === 3) throw new Error(`HTTP ${res.status} ${url}`);
    await sleep(600 * attempt);
  }
}

/** صفحة المنتج من الكاش، أو جلب واحد بفاصل زمني. null عند الحجب. */
async function productPage(pid, url) {
  const file = resolve(CACHE, `${pid}.html`);
  if (existsSync(file)) return readFileSync(file, "utf8");
  await sleep(PAGE_DELAY_MS);
  const res = await fetch(url);
  if (!res.ok) return null;
  const html = await res.text();
  if (!html.includes(`details-slider-${pid}`)) return null; // صفحة تحقق لا صفحة منتج
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, html, "utf8");
  return html;
}

// ==================== خريطة الأقسام: اسم عربي -> معرّف محلي ====================
// أسماء أقسام المتجر المصدر مطابقة لأسماء DEFAULT_CATEGORIES، والمعرّفات المحلية
// بالإنجليزية هي ما تعتمد عليه روابط /products?category=... فنربط بالاسم.
function localCategoryMap() {
  const ts = readFileSync(resolve(HERE, "../src/data/defaultCategories.ts"), "utf8");
  const map = new Map();
  for (const m of ts.matchAll(/id:\s*"([^"]+)"\s*,\s*name:\s*"([^"]+)"/g)) {
    map.set(m[2].trim(), m[1]);
  }
  if (!map.size) throw new Error("فشل استخراج الأقسام من defaultCategories.ts");
  return map;
}

/** شجرة سلة -> Map<sourceCategoryId, { name, parent }> */
function flattenCats(nodes, parent = null, acc = new Map()) {
  for (const n of nodes) {
    acc.set(String(n.id_), { name: n.name.trim(), parent });
    flattenCats(n.sub_categories || [], n.name.trim(), acc);
  }
  return acc;
}

async function allProducts() {
  const rows = [];
  let url = "/products?per_page=50";
  while (url) {
    const d = await api(url);
    rows.push(...(d.data || []));
    url = d.cursor?.next || null;
  }
  return rows;
}

// ==================== قراءة صفحة المنتج ====================
const unescapeAttr = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

function parsePage(html, pid, tree) {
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

  // روابط الأقسام في صفحة المنتج تعطي القسم الرئيسي والفرعي بدقة
  const catIds = [...new Set([...html.matchAll(/\/c(\d+)/g)].map((m) => m[1]))].filter(
    (id) => tree.has(id),
  );
  return { images, options, catIds };
}

/** خيارات سلة -> variantTypes/variants بصيغة المتجر. */
function buildVariants(options, basePrice) {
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

// ==================== main ====================
const localIds = localCategoryMap();
const tree = flattenCats((await api("/categories")).data || []);
const byName = new Map([...tree.values()].map((c) => [c.name, c]));
log(`أقسام محلية ${localIds.size} | أقسام المصدر ${tree.size}`);

const unmapped = [...tree.values()].filter((c) => !localIds.has(c.name));
if (unmapped.length) log(`⚠ أقسام بلا مقابل محلي: ${unmapped.map((c) => c.name).join(", ")}`);

const rows = await allProducts();
log(`منتجات منشورة: ${rows.length}`);

const products = [];
const noPage = [];
let i = 0;

for (const row of rows) {
  const pid = String(row.id);
  const p = (await api(`/products/${pid}/details`))?.data || row;

  const html = await productPage(pid, row.url);
  if (!html) noPage.push(pid);
  const { images, options, catIds } = html
    ? parsePage(html, pid, tree)
    : { images: [], options: [], catIds: [] };

  // القسم: من روابط الصفحة، وإلا من اسم القسم الرئيسي في الـ API
  let nodes = catIds.map((id) => tree.get(id));
  if (!nodes.length) {
    const fallback = byName.get((row.category?.name || "").trim());
    if (fallback) nodes = [fallback];
  }
  const sub = nodes.find((c) => c.parent);
  const top = nodes.find((c) => !c.parent) || (sub ? byName.get(sub.parent) : null);

  const price = Number(p.sale_price || p.price || 0);
  const regular = Number(p.regular_price || 0);
  const oldPrice = regular > price ? regular : undefined;

  const apiImage = p.image?.url || row.image?.url || row.original_image;
  const gallery = images.length ? images : apiImage ? [apiImage] : [];
  const { variantTypes, variants } = buildVariants(options, price);

  products.push({
    name: p.name,
    nameEn: "",
    description: p.description || "",
    price,
    ...(oldPrice ? { oldPrice } : {}),
    category: top ? localIds.get(top.name) || "" : "",
    ...(sub && localIds.has(sub.name) ? { subcategory: localIds.get(sub.name) } : {}),
    images: gallery,
    // الكمية -1 عند سلة تعني مخزوناً غير محدود
    stock: p.quantity > 0 ? p.quantity : p.is_out_of_stock ? 0 : 99,
    featured: Boolean(row.pinned),
    ...(p.sku ? { specs: { SKU: String(p.sku) } } : {}),
    ...(variantTypes.length ? { hasVariants: true, variantTypes, variants } : {}),
    supplierUrl: row.url,
    supplierName: DOMAIN,
    externalId: pid,
  });
  const label = top ? top.name + (sub ? ` / ${sub.name}` : "") : "بلا قسم";
  log(`  ${++i}/${rows.length} ${p.name?.slice(0, 34)} — ${gallery.length} صورة — ${label}`);
}

const ok = products.filter((p) => p.name && p.price > 0);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(ok, null, 2), "utf8");

log(`\nكُتب ${ok.length} منتج في ${OUT}`);
log(`بلا قسم: ${ok.filter((p) => !p.category).length}`);
log(`بقسم فرعي: ${ok.filter((p) => p.subcategory).length}`);
log(`بمتغيرات: ${ok.filter((p) => p.hasVariants).length}`);
log(`بسعر قبل الخصم: ${ok.filter((p) => p.oldPrice).length}`);
log(`مجموع الصور: ${ok.reduce((s, p) => s + p.images.length, 0)}`);
if (noPage.length) {
  log(`⚠ ${noPage.length} منتج تعذّرت صفحته (صورة واحدة، بلا متغيرات، قسم من الـ API):`);
  log(`  ${noPage.join(", ")} — أعد تشغيل السكربت لاحقاً، الكاش يكمل الباقي.`);
}
