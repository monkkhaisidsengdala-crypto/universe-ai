const MAX_MANIFEST_LENGTH = 100000;
const MAX_DEPENDENCIES = 500;

export function reviewDependencyManifest(input, options = {}) {
  const source = String(input ?? "");
  const lockfiles = Array.isArray(options.lockfiles) ? options.lockfiles.slice(0, 10) : [];
  if (!source.trim() || source.length > MAX_MANIFEST_LENGTH) {
    return { validInput: false, verdict: "invalid", dependencyCount: 0, findings: [], summary: "Manifest ว่างหรือมีขนาดเกินกำหนด" };
  }
  let manifest;
  try { manifest = JSON.parse(source); }
  catch { return { validInput: false, verdict: "invalid", dependencyCount: 0, findings: [], summary: "package.json ไม่ใช่ JSON ที่ถูกต้อง" }; }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { validInput: false, verdict: "invalid", dependencyCount: 0, findings: [], summary: "รูปแบบ package.json ไม่ถูกต้อง" };
  }
  const findings = [];
  const add = (id, severity, title, detail) => findings.push({ id, severity, title, detail });
  const sections = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
  let dependencyCount = 0;
  for (const section of sections) {
    const entries = manifest[section] && typeof manifest[section] === "object" ? Object.entries(manifest[section]) : [];
    for (const [name, version] of entries.slice(0, MAX_DEPENDENCIES)) {
      dependencyCount += 1;
      if (typeof version !== "string" || !version.trim()) {
        add("invalid-version", "high", "Dependency ไม่มี version specification", name + " (" + section + ")");
      } else if (/^(?:\*|latest|x)$/i.test(version.trim())) {
        add("floating-version", "medium", "Dependency ใช้เวอร์ชันลอย", name + " ใช้ " + version + " ควรกำหนดเวอร์ชันที่ตรวจสอบได้");
      } else if (/^(?:git\+|https?:|github:|file:|workspace:)/i.test(version.trim())) {
        add("non-registry-source", "medium", "Dependency ไม่ได้อ้างอิง SemVer registry ปกติ", name + " ใช้ " + version + " ควรตรวจแหล่งที่มาและการตรึง revision");
      }
    }
  }
  if (dependencyCount > MAX_DEPENDENCIES) add("dependency-limit", "medium", "จำนวน dependencies เกินขอบเขตที่ตรวจ", "ตรวจเพียง " + MAX_DEPENDENCIES + " รายการต่อ section");
  if (!lockfiles.length) add("missing-lockfile", "medium", "ไม่พบ lockfile", "ไม่พบ package-lock.json, pnpm-lock.yaml หรือ yarn.lock ใน repository; npm ci และการติดตั้งซ้ำแบบ reproducible จึงยังยืนยันไม่ได้");
  const scripts = manifest.scripts && typeof manifest.scripts === "object" ? manifest.scripts : {};
  for (const name of ["preinstall", "install", "postinstall", "prepare"]) {
    if (typeof scripts[name] === "string" && scripts[name].trim()) {
      add("lifecycle-script", "medium", "พบ lifecycle script ที่อาจทำงานระหว่างติดตั้ง", name + ": " + scripts[name].slice(0, 240) + " · ควรตรวจโค้ดและ dependency ก่อนอนุญาต");
    }
  }
  const installScripts = Object.entries(scripts).filter(([name, value]) => /^(?:install|preinstall|postinstall|prepare)$/.test(name) && typeof value === "string");
  if (installScripts.length) add("install-hooks-present", "low", "มี install hooks", "การติดตั้งแพ็กเกจอาจเรียกคำสั่งจาก manifest; scanner นี้ไม่รันคำสั่งเหล่านั้น");
  if (typeof manifest.license !== "string" || !manifest.license.trim()) {
    add("license-unspecified", "low", "ไม่ระบุ license ใน package.json", "ควรตรวจ license ของโปรเจกต์และ dependency แยกต่างหาก");
  }
  if (dependencyCount === 0) add("no-dependencies", "info", "ไม่พบ dependency declarations", "manifest นี้ไม่มี dependencies ใน sections มาตรฐาน");
  const severityRank = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  const counts = findings.reduce((acc, item) => { acc[item.severity] = (acc[item.severity] || 0) + 1; return acc; }, {});
  return {
    validInput: true,
    verdict: counts.high ? "block-review" : counts.medium ? "review" : "no-manifest-findings",
    dependencyCount,
    dependencySections: sections.filter(key => manifest[key] && Object.keys(manifest[key]).length),
    lockfiles: lockfiles.filter(x => typeof x === "string").map(x => x.slice(0, 100)),
    counts,
    findings: findings.slice(0, 100),
    summary: "ตรวจ manifest แบบ static เท่านั้น · ไม่ได้ติดตั้งแพ็กเกจ ไม่ได้รัน scripts และไม่ได้ตรวจ CVE/advisories แบบสด"
  };
}
