#!/usr/bin/env node
/**
 * يسحب أقساماً محددة من متجر سلة ويضع منتجاتها في أقسام متجرنا.
 *
 *   node scripts/salla-category-import.mjs scripts/sources/lenstech.json
 *
 * ملف الإعداد يحدد المتجر المصدر وكل مجموعة: معرّف قسم المصدر الرقمي،
 * القسم المحلي الذي تذهب إليه منتجاته، defaultSub قسماً فرعياً لكل المجموعة،
 * و subMap لتحويل أقسام فرعية بعينها إلى أقسام فرعية محلية (يسبق defaultSub).
 * منتج يظهر في مجموعتين يتبع الأولى.
 *
 * الناتج: scripts/out/<out> جاهز للاستيراد من لوحة التحكم ← المنتجات ← استيراد JSON.
 * الكاش: scripts/.cache/<storeIdentifier>/ — إعادة التشغيل تكمل من حيث توقفت.
 */

import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { client, flattenCats, localCategoryMap, toProduct, log } from "./salla-lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const configPath = process.argv[2];
if (!configPath) {
  console.error("الاستخدام: node scripts/salla-category-import.mjs <config.json>");
  process.exit(1);
}
const cfg = JSON.parse(readFileSync(resolve(configPath), "utf8"));
const OUT = resolve(HERE, "out", cfg.out);
const cache = resolve(HERE, ".cache", cfg.storeIdentifier);
const { api, categoryProducts, productPage } = client(cfg.storeIdentifier, cache);

const localIds = localCategoryMap(resolve(HERE, "../src/data/defaultCategories.ts"));
const tree = flattenCats((await api("/categories")).data || []);

// كل قسم محلي مذكور في الإعداد يجب أن يوجد فعلاً، وإلا ظهرت منتجات بلا قسم
for (const g of cfg.groups) {
  const missing = [g.category, g.defaultSub, ...Object.values(g.subMap || {})]
    .filter(Boolean)
    .filter(
    (id) => ![...localIds.values()].includes(id),
  );
  if (missing.length) {
    console.error(`أقسام محلية غير موجودة في defaultCategories.ts: ${missing.join(", ")}`);
    process.exit(1);
  }
  if (!tree.has(g.sourceCategory)) {
    console.error(`قسم المصدر ${g.sourceCategory} (${g.label}) غير موجود في المتجر`);
    process.exit(1);
  }
}

const products = [];
const seen = new Set();
const noPage = [];

for (const g of cfg.groups) {
  const rows = await categoryProducts(g.sourceCategory);
  log(`\n${g.label} (${tree.get(g.sourceCategory).name}) -> ${g.category}: ${rows.length} منتج`);
  let i = 0;
  for (const row of rows) {
    const pid = String(row.id);
    if (seen.has(pid)) {
      log(`  ${++i}/${rows.length} (مكرر، تُرك في مجموعته الأولى)`);
      continue;
    }
    seen.add(pid);

    const det = (await api(`/products/${pid}/details`))?.data;
    const html = await productPage(pid, row.url);
    if (!html) noPage.push(pid);

    const srcSub = (row.category?.name || "").trim();
    const subcategory = g.subMap?.[srcSub] || g.defaultSub || undefined;

    const p = toProduct({
      row,
      det,
      html,
      category: g.category,
      subcategory,
      domain: cfg.domain,
    });
    products.push(p);
    log(
      `  ${++i}/${rows.length} ${p.name?.slice(0, 36)} — ${p.price} ر.س — ` +
        `${p.images.length} صورة${subcategory ? ` — ${subcategory}` : ""}`,
    );
  }
}

const ok = products.filter((p) => p.name && p.price > 0);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(ok, null, 2), "utf8");

log(`\nكُتب ${ok.length} منتج في ${OUT}`);
log(`سقط بلا سعر: ${products.length - ok.length}`);
for (const g of cfg.groups) {
  log(`  ${g.category}: ${ok.filter((p) => p.category === g.category).length}`);
}
log(`بقسم فرعي: ${ok.filter((p) => p.subcategory).length}`);
log(`بمتغيرات: ${ok.filter((p) => p.hasVariants).length}`);
log(`بسعر قبل الخصم: ${ok.filter((p) => p.oldPrice).length}`);
log(`بصورة واحدة فقط: ${ok.filter((p) => p.images.length <= 1).length}`);
if (noPage.length) {
  log(`⚠ ${noPage.length} منتج تعذّرت صفحته (صورة واحدة، بلا متغيرات).`);
  log("  أعد تشغيل السكربت لاحقاً — الكاش يحتفظ بالناجح ويكمل الباقي.");
}
