// Arayüz metinlerini sitenin metin dosyasından alır; uygulama ile site aynı sözcükleri kullanır.
// Çalıştır: node tool/texts.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const src = readFileSync(new URL("../../web/src/i18n.tsx", import.meta.url), "utf8");
const pick = name => {
  const from = src.search(new RegExp(`const ${name}\\b[^=]*= \\{`));
  const to = src.indexOf("\n};", from);
  if (from < 0 || to < 0) throw new Error(name + " bulunamadı");
  return Function(`return ${src.slice(src.indexOf("{", from), to + 2)}`)();
};
const tr = pick("tr"), en = pick("en");
const extra = JSON.parse(readFileSync(new URL("./extra.json", import.meta.url), "utf8"));
mkdirSync(new URL("../assets/", import.meta.url), { recursive: true });
writeFileSync(new URL("../assets/texts.json", import.meta.url), JSON.stringify({ tr: { ...tr, ...extra.tr }, en: { ...en, ...extra.en } }));
console.log(Object.keys(tr).length, Object.keys(en).length, "metin");
