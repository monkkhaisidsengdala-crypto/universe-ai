const MAX_LOCK_LENGTH = 5_000_000;
const PERMISSIVE = new Set(["MIT","ISC","BSD-2-Clause","BSD-3-Clause","0BSD","Apache-2.0","CC0-1.0","Unlicense","Zlib","BSL-1.0"]);
const COPYLEFT = /(?:^|[\s(])(?:AGPL|GPL|LGPL|SSPL|EPL|CDDL|MPL)(?:-[0-9.]+)?(?:$|[\s)])/i;

export function reviewDependencyLicenses(input) {
  const source = String(input ?? "");
  if (!source.trim() || source.length > MAX_LOCK_LENGTH) {
    return { validInput: false, verdict: "invalid", packageCount: 0, findings: [], summary: "Lockfile ว่างหรือมีขนาดเกินกำหนด" };
  }
  let lock;
  try { lock = JSON.parse(source); }
  catch { return { validInput: false, verdict: "invalid", packageCount: 0, findings: [], summary: "package-lock.json ไม่ใช่ JSON ที่ถูกต้อง" }; }
  if (!lock || typeof lock !== "object" || !lock.packages || typeof lock.packages !== "object" || Array.isArray(lock.packages)) {
    return { validInput: false, verdict: "invalid", packageCount: 0, findings: [], summary: "ไม่พบ packages map ใน npm lockfile v2/v3" };
  }
  const packages = Object.entries(lock.packages).filter(([path]) => path && path.startsWith("node_modules/"));
  const findings = [];
  const counts = { permissive: 0, copyleft_review: 0, unknown: 0, missing: 0 };
  const add = (category, name, license) => {
    counts[category] += 1;
    if (findings.length < 200) findings.push({ category, name, license: license || "ไม่ระบุ" });
  };
  for (const [path, metadata] of packages.slice(0, 20000)) {
    const name = path.slice("node_modules/".length);
    const raw = metadata && typeof metadata.license === "string" ? metadata.license.trim() : "";
    if (!raw) { add("missing", name, ""); continue; }
    const normalized = raw.replace(/^MIT\s*\|\|\s*Apache-2\.0$/i, "MIT OR Apache-2.0");
    const ids = normalized.match(/[A-Za-z0-9][A-Za-z0-9.+-]*/g) || [];
    const recognized = ids.filter(id => PERMISSIVE.has(id));
    if (COPYLEFT.test(normalized)) add("copyleft_review", name, raw);
    else if (recognized.length && recognized.length === ids.filter(id => !["OR","AND","WITH"].includes(id.toUpperCase())).length) add("permissive", name, raw);
    else add("unknown", name, raw);
  }
  const verdict = counts.copyleft_review || counts.unknown || counts.missing ? "manual-review" : "no-obvious-license-flags";
  return {
    validInput: true,
    verdict,
    packageCount: packages.length,
    counts,
    findings,
    truncated: packages.length > 20000 || findings.length >= 200,
    summary: "วิเคราะห์ license metadata ที่บันทึกใน package-lock.json เท่านั้น ไม่ใช่คำวินิจฉัยทางกฎหมาย และไม่ยืนยันความครบถ้วน/ความถูกต้องของ metadata"
  };
}
