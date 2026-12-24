// Restrict written numbers to phrases with units so course names and ordinals stay intact.
const digit = "mot|hai|ba|bon|nam|sau|bay|tam|chin";
const digits = digit.split("|");
const digitValue = (word: string) => (/^\d+$/.test(word) ? word : String(digits.indexOf(word) + 1));
const written = new RegExp(
  "\\b(?:(" +
    digit +
    ") tram )?(?:(?:(" +
    digit +
    ") )?(muoi) )?(?:(" +
    digit +
    "|lam|nua) )?(?=(?:trieu|cu|nghin|ngan|tieng|gio|phut|buoi|tuan|thang)\\b)",
  "g",
);
const budgetUnit =
  /^\s*(?:(?:gio|tieng|h|phut|p|min|buoi|ngay|tuan|thang|nam|khoa|lop|goi|mon|chang|bai|phan|chuong|nganh|nghe|huong|ben|cai|lan|nguoi|trieu|tr|cu|nghin|ngan|k|dong|vnd|d|tram|thu|so)\b|\/\s*(?:tuan|ngay|thang|buoi)\b|[-–]\s*\d+\s*(?:gio|tieng|h|phut|p|min|buoi|ngay|tuan|thang|nam|khoa|lop|goi|mon|chang)\b)/;
const budgetFalseFriend =
  /^(?:sau\s+(?:do|nay|khi|hon|tet)|nam\s+(?:nay|sau|ngoai|nhat|thu|hoc|\d)|tam\s+(?:thoi|on|duoc|dung)|bon\s+(?:minh|em|ban|ho|no)|mot\s+(?:chut|it|vai|so|cach))\b/;
const hundredShorthand = new RegExp(
  "\\b(\\d+)\\s*(trieu|cu)\\s+([1-9]|" +
    digit +
    ")\\s+tram(?:\\s+(?:(ruoi)|([1-9]|" +
    digit +
    ")\\s+muoi|(muoi)|([1-9]0)))?\\b",
  "g",
);
const decimalShorthand = new RegExp(
  "\\b(\\d+)\\s*(trieu|cu)\\s+([1-9](?:\\d{2})?|" + digit + ")\\b(?![.,:]\\d)",
  "g",
);

export function quantities(q: string) {
  return q
    .replace(
      /\bsinh vien nam (?:thu )?(mot|hai|ba|tu|bon|nam|sau)\b/g,
      (_, word) => "sinh vien nam " + (word === "tu" ? 4 : digits.indexOf(word) + 1),
    )
    .replace(written, (match, hundreds, tens, ten, ones) => {
      if (!match || (ones === "lam" && !ten)) return match;
      if (ones === "nua") return "0.5 ";
      return (
        String(
          (digits.indexOf(hundreds) + 1) * 100 +
            (ten ? (digits.indexOf(tens) + 1 || 1) * 10 : 0) +
            (digits.indexOf(ones === "lam" ? "nam" : ones) + 1),
        ) + " "
      );
    })
    .replace(/\b(\d) tram (nghin|ngan)\b/g, "$100 $2")
    .replace(/\b(\d+) (?:trieu|cu) (\d{1,3}) (?:nghin|ngan)\b/g, (_, m, k) => Number(m) * 1000 + Number(k) + " nghin")
    .replace(/\b(\d+)\s*(trieu|cu|tieng|gio)\s+ruoi\b/g, "$1.5 $2")
    .replace(/\b(\d+)tr(\d{1,3})\b/g, (_, m, f) =>
      f.length === 3 ? Number(m) * 1000 + Number(f) + " nghin" : `${m}.${f} trieu`,
    )
    .replace(hundredShorthand, (match, m, unit, h, half, tensWord, ten, tensNum, offset, source) => {
      if (budgetUnit.test(source.slice(offset + match.length))) return match;
      const frac =
        digitValue(h) +
        (half ? "5" : tensWord ? digitValue(tensWord) : ten ? "1" : tensNum ? tensNum[0] : "");
      return `${m}.${frac} ${unit}`;
    })
    .replace(decimalShorthand, (match, m, unit, frac, offset, source) => {
      const after = source.slice(offset + match.length);
      if (budgetUnit.test(after) || budgetFalseFriend.test(frac + after)) return match;
      if (frac.length === 3 && /^\d+$/.test(frac)) return Number(m) * 1000 + Number(frac) + " nghin";
      return `${m}.${digitValue(frac)} ${unit}`;
    })
    .replace(/\b(\d+)\s*(?:gio|tieng|h)\s*(\d{1,2})\s*(?:phut|p)?\b/g, (value, h, m) =>
      Number(m) < 60 ? Number(h) + Number(m) / 60 + " gio" : value,
    );
}

export function sessionTime(q: string) {
  const count =
    /\b(\d+)\s*buoi(?:\s*(?:moi|1)\s+|\s*\/\s*)tuan\b/.exec(q) ??
    /\bmoi tuan (?:\w+ ){0,5}(\d+)\s*buoi\b/.exec(q);
  const duration =
    /\b(?:moi buoi (?:(?:em|minh|toi|to|chi|co|the|ranh|hoc|danh|duoc|khoang|tam|la)\s+){0,4}(\d+(?:[.,]\d+)?)\s*(tieng|gio|h|phut|p|min)|(\d+(?:[.,]\d+)?)\s*(tieng|gio|h|phut|p|min)(?:\s*(?:moi|1)\s+|\s*\/\s*)buoi)\b/.exec(
      q,
    );
  const unit = duration?.[2] ?? duration?.[4];
  return {
    count: count && Number(count[1]),
    hours:
      duration &&
      Number((duration[1] ?? duration[3]).replace(",", ".")) / (/^(?:phut|p|min)$/.test(unit!) ? 60 : 1),
    rest: q.replace(count?.[0] ?? "", "").replace(duration?.[0] ?? "", ""),
  };
}
