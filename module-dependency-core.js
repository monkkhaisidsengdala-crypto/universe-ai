const SOURCE_EXTENSIONS = [".js", ".mjs", ".cjs"];
const MAX_FILES = 2000;
const MAX_SOURCE_LENGTH = 300000;

function normalizePath(value) {
  return String(value ?? "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+/g, "/");
}

function resolveLocalImport(fromFile, specifier, knownFiles) {
  if (!specifier.startsWith(".")) return null;
  const base = normalizePath(fromFile).split("/").slice(0, -1).concat(specifier.split("/")).reduce((parts, part) => {
    if (!part || part === ".") return parts;
    if (part === "..") parts.pop();
    else parts.push(part);
    return parts;
  }, []).join("/");
  const candidates = [base, ...SOURCE_EXTENSIONS.map(ext => base.endsWith(ext) ? base : base + ext), ...SOURCE_EXTENSIONS.map(ext => base + "/index" + ext)];
  return candidates.find(candidate => knownFiles.has(candidate)) || null;
}

export function buildModuleGraph(sources) {
  const normalized = new Map();
  for (const item of Array.isArray(sources) ? sources.slice(0, MAX_FILES) : []) {
    const file = normalizePath(item?.path);
    if (!file || file.startsWith("../") || file.startsWith("/") || !SOURCE_EXTENSIONS.some(ext => file.endsWith(ext))) continue;
    const content = String(item.content ?? "");
    if (content.length > MAX_SOURCE_LENGTH) continue;
    normalized.set(file, content);
  }
  const knownFiles = new Set(normalized.keys());
  const edges = [];
  const unresolved = [];
  const importPattern = /(?:\bimport\s+(?:[^"'\n;]*?\s+from\s*)?|\bexport\s+[^"'\n;]*?\s+from\s*|\brequire\s*\(|\bimport\s*\()(["'])(\.\.?\/[^"'\n]+)\1/g;
  for (const [file, content] of normalized) {
    importPattern.lastIndex = 0;
    let match;
    while ((match = importPattern.exec(content))) {
      const specifier = match[2];
      const target = resolveLocalImport(file, specifier, knownFiles);
      if (target) edges.push({ from: file, to: target, specifier });
      else unresolved.push({ from: file, specifier });
    }
  }
  const dependencies = new Map([...knownFiles].map(file => [file, new Set()]));
  const dependents = new Map([...knownFiles].map(file => [file, new Set()]));
  for (const edge of edges) {
    dependencies.get(edge.from).add(edge.to);
    dependents.get(edge.to).add(edge.from);
  }
  return {
    files: [...knownFiles].sort(),
    edges,
    unresolved,
    dependencies: Object.fromEntries([...dependencies].map(([key, value]) => [key, [...value].sort()])),
    dependents: Object.fromEntries([...dependents].map(([key, value]) => [key, [...value].sort()]))
  };
}

export function analyzeModuleImpact(graph, changedPaths = []) {
  const known = new Set(graph?.files || []);
  const changed = [...new Set(changedPaths.map(normalizePath))].filter(file => known.has(file));
  const reverse = graph?.dependents || {};
  const impacted = new Set();
  const queue = [...changed];
  while (queue.length) {
    const current = queue.shift();
    for (const dependent of reverse[current] || []) {
      if (!impacted.has(dependent) && !changed.includes(dependent)) {
        impacted.add(dependent);
        queue.push(dependent);
      }
    }
  }
  const affected = [...impacted].sort();
  const risk = changed.length === 0 ? "unknown" :
    affected.length >= 20 ? "high" : affected.length >= 8 ? "medium" : "low";
  const recommendations = [];
  if (affected.length) recommendations.push("รันทดสอบ regression ของโมดูลที่พึ่งพาไฟล์ที่เปลี่ยน");
  if (graph?.unresolved?.length) recommendations.push("ตรวจสอบ relative imports ที่ไม่สามารถ resolve ได้ใน source inventory");
  if (graph?.edges?.some(edge => changed.includes(edge.from) || changed.includes(edge.to))) recommendations.push("ทบทวน import/export contract ของโมดูลที่เกี่ยวข้อง");
  return {
    changedFiles: changed,
    impactedDependents: affected,
    impactedCount: affected.length,
    risk,
    unresolvedImports: (graph?.unresolved || []).filter(item => changed.includes(item.from) || changed.includes(item.specifier)).slice(0, 50),
    recommendations
  };
}
