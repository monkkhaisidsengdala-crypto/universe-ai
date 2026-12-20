import { readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const ignored = new Set([".git", "node_modules", ".wrangler", "dist", "coverage"]);
const sourceExtensions = new Set([".js", ".mjs", ".cjs"]);

export function scanSource(source) {
  const rules = [
    { id: "private-key", label: "Private key material", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { id: "google-api-key", label: "Google API key literal", pattern: /AIza[0-9A-Za-z_-]{35}/ },
    { id: "github-token", label: "GitHub access token literal", pattern: /gh[pousr]_[A-Za-z0-9_]{30,}/ }
  ];
  const findings = [];
  const lines = String(source).split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    for (const rule of rules) {
      if (rule.pattern.test(lines[index])) {
        findings.push({ id: rule.id, label: rule.label, line: index + 1 });
      }
    }
  }
  return findings;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) files.push(...await walk(path.join(directory, entry.name)));
    } else if (sourceExtensions.has(path.extname(entry.name))) {
      files.push(path.join(directory, entry.name));
    }
  }
  return files;
}

export async function runQualityCheck(root = process.cwd()) {
  const files = (await walk(root)).sort();
  const errors = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    for (const finding of scanSource(source)) {
      errors.push(`${path.relative(root, file)}:${finding.line} ${finding.label}`);
    }
    const checked = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (checked.status !== 0) {
      errors.push(`${path.relative(root, file)} JavaScript syntax error: ${(checked.stderr || checked.stdout).trim().slice(0, 500)}`);
    }
  }
  const manifestPath = path.join(root, "package.json");
  try {
    JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    errors.push(`package.json is invalid: ${error.message}`);
  }
  return { filesChecked: files.length, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const result = await runQualityCheck();
  if (result.errors.length) {
    process.stderr.write(`Quality check failed (checked ${result.filesChecked} JavaScript files):\n- ${result.errors.join("\n- ")}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`Quality check passed · ${result.filesChecked} JavaScript files syntax-checked · no high-confidence secret patterns found.\n`);
  }
}
