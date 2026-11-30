// Gabung tr/*.tsv → bm-kamus.json  { "teks id": ["en", "zh", "pinyin per hanzi"] }
const fs = require("fs"), path = require("path");
const { pinyin } = require("pinyin-pro");
const HAN = /\p{Script=Han}/gu;
// Koreksi polifon sesuai konteks aplikasi (行 = baris, 假 = cuti, dll.)
function betulkan(han, ps) {
  return ps.map((p, i) => {
    const c = han[i], sb = han[i - 1] || "", ss = han[i + 1] || "";
    if (c === "行") return (sb && "执进运流可履发旅施盛举平自".includes(sb)) || ss === "为" || ss === "动" ? "xíng" : "háng";
    if (c === "量") return sb && "衡测丈商思考估".includes(sb) ? "liáng" : "liàng";
    if (c === "调" && ss === "整") return "tiáo";
    if (c === "重" && ss === "置") return "chóng";
    if (c === "假") return "jià";
    if (c === "为" && sb && "视记标变改作成称认设列划转".includes(sb)) return "wéi";
    return p;
  });
}
const out = {}; let dobel = 0, salah = 0;
for (const f of fs.readdirSync(path.join(__dirname, "tr")).filter(x => x.endsWith(".tsv")).sort()) {
  for (const baris of fs.readFileSync(path.join(__dirname, "tr", f), "utf8").split(/\r?\n/)) {
    if (!baris.trim()) continue;
    const k = baris.split("\t");
    if (k.length < 3 || !k[0].trim() || !k[1].trim() || !k[2].trim()) { salah++; console.warn("lewati", f, JSON.stringify(baris.slice(0, 80))); continue; }
    const id = k[0].replace(/\s+/g, " ").trim(), en = k[1].trim(), zh = k[2].trim();
    if (out[id]) dobel++;
    const han = zh.match(HAN) || [];
    let py = "";
    if (han.length) {
      // pinyin per hanzi dengan konteks kalimat penuh (nada & polifon lebih tepat)
      const arr = pinyin(zh, { type: "all", toneType: "symbol" }).filter(x => x.isZh).map(x => x.pinyin);
      let ps = arr.length === han.length ? arr : han.map(h => pinyin(h));
      ps = betulkan(han, ps);
      py = ps.join(" ");
    }
    out[id] = [en, zh, py];
  }
}
fs.writeFileSync(path.join(__dirname, "../dist/bahasa/bm-kamus.json"), JSON.stringify(out));
console.log("entri", Object.keys(out).length, "dobel", dobel, "salah", salah, "ukuran", fs.statSync(path.join(__dirname, "../dist/bahasa/bm-kamus.json")).size);
