import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const REQUIRED = ["common","navigation","footer","home","about","services","categories","pricing","contact","register","forms","validation","errors","metadata","packagePayment"];
const VISIBLE_ATTRS = new Set(["alt","aria-label","description","helperText","label","placeholder","summary","title"]);
const ALLOWLIST = new Map([
  ["components/common/export.tsx|jsx|CSV", "File format"],
  ["components/common/export.tsx|jsx|Excel", "Product/file format"],
  ["components/common/export.tsx|jsx|PDF", "File format"],
  ["components/pages/Register/components/delivery/RadiusDeliverySettings.tsx|jsx|km →", "International unit"],
  ["components/pages/Register/components/form/UserInfoStep.tsx|placeholder|Ahmed", "Example name"],
  ["components/pages/Register/components/form/UserInfoStep.tsx|placeholder|Ali", "Example name"],
  ["components/pages/Register/components/form/UserInfoStep.tsx|placeholder|StrongPassword123!", "Example password"],
  ["components/pages/Register/components/form/UserInfoStep.tsx|placeholder|owner@indusfoods.com", "Example email address"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|support@kfc.com.pk", "Example email address"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|12px", "CSS measurement example"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/logo.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/cover.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/hero.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/placeholder.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|/favicon.ico", "Example path"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/logo-primary.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/logo-compact.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/logo-light.png", "Example URL"],
  ["components/pages/Register/components/TenantInfoStep.tsx|placeholder|https://cdn.example.com/logo-dark.png", "Example URL"],
  ["components/layout/footer/Footer.tsx|attribute|Facebook", "Brand name"],
  ["components/layout/footer/Footer.tsx|attribute|Twitter", "Brand name"],
  ["components/layout/footer/Footer.tsx|attribute|Instagram", "Brand name"],
  ["components/layout/footer/Footer.tsx|attribute|YouTube", "Brand name"],
  ["components/pages/About/components/aboutHero.tsx|jsx|120K+", "Locale-invariant statistic"],
  ["components/pages/Home/components/Hero.tsx|jsx|$567.34K", "Locale-invariant mock statistic"],
  ["components/pages/Register/components/OrdersPublishStep.tsx|jsx|.food.com", "Example domain suffix"],
  ["components/pages/Register/components/OrdersPublishStep.tsx|jsx|https://food.com", "Example URL"],
  ["components/pages/Register/components/delivery/RadiusDeliverySettings.tsx|jsx|km", "International unit"],
  ["components/ui/chart.tsx|expression|useChart must be used within a <ChartContainer />", "Developer-only invariant"],
]);

const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const flatten = (value, prefix = "", out = new Map()) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    if (prefix) out.set(prefix, value);
    return out;
  }
  for (const [key, nested] of Object.entries(value)) {
    flatten(nested, prefix ? prefix + "." + key : key, out);
  }
  return out;
};
const args = (message) => {
  const found = new Set();
  if (typeof message !== "string") return found;
  for (const match of message.matchAll(/\{([A-Za-z_][A-Za-z0-9_.-]*)\s*(?:,|\})/g)) found.add(match[1]);
  return found;
};
const sameSet = (a, b) => a.size === b.size && [...a].every((item) => b.has(item));
const filesUnder = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(async (entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  }))).flat();
};
const clean = (text) => text.replace(/\s+/g, " ").trim();
const hasWords = (text) => /[A-Za-zÄÖÜäöüß]/.test(text);

const visibleFindings = async () => {
  const root = path.resolve("src");
  const files = [
    ...await filesUnder(path.join(root, "app")),
    ...await filesUnder(path.join(root, "components")),
    ...(process.env.I18N_SCAN_EXTRA_FILE
      ? [path.resolve(process.env.I18N_SCAN_EXTRA_FILE)]
      : []),
  ];
  const findings = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const relative = path.relative(root, file).split(path.sep).join("/");
    const add = (node, kind, raw) => {
      const text = clean(raw);
      if (!text || !hasWords(text) || ALLOWLIST.has(relative + "|" + kind + "|" + text)) return;
      const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      findings.push(relative + ":" + (pos.line + 1) + " (" + kind + "): " + JSON.stringify(text));
    };
    const renderedLiteral = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node, "expression", node.text);
      else if (ts.isParenthesizedExpression(node)) renderedLiteral(node.expression);
      else if (ts.isConditionalExpression(node)) {
        renderedLiteral(node.whenTrue);
        renderedLiteral(node.whenFalse);
      } else if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
          node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
      ) {
        renderedLiteral(node.left);
        renderedLiteral(node.right);
      }
    };
    const visit = (node) => {
      if (ts.isJsxText(node)) add(node, "jsx", node.getText(sf));
      if (ts.isJsxAttribute(node) && VISIBLE_ATTRS.has(node.name.text) && node.initializer) {
        const kind = node.name.text === "placeholder" ? "placeholder" : "attribute";
        if (ts.isStringLiteral(node.initializer)) add(node, kind, node.initializer.text);
        else if (ts.isJsxExpression(node.initializer) && node.initializer.expression && (ts.isStringLiteral(node.initializer.expression) || ts.isNoSubstitutionTemplateLiteral(node.initializer.expression))) add(node, kind, node.initializer.expression.text);
      }
      if (
        ts.isJsxExpression(node) &&
        !ts.isJsxAttribute(node.parent) &&
        node.expression
      ) renderedLiteral(node.expression);
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText(sf);
        const isNotification =
          /^(toast\.(error|info|success|warning)|window\.alert|alert)$/.test(name);
        const isVisibleErrorState = /^set[A-Z][A-Za-z0-9]*(Error|Message)$/.test(name);
        if (isNotification || isVisibleErrorState) {
          for (const argument of node.arguments) renderedLiteral(argument);
        }
      }
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(sf) === "Error"
      ) {
        for (const argument of node.arguments ?? []) renderedLiteral(argument);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return findings;
};

const en = await readJson("src/messages/en.json");
const de = await readJson("src/messages/de.json");
const errors = [];
for (const namespace of REQUIRED) {
  if (!(namespace in en)) errors.push("Missing English namespace: " + namespace);
  if (!(namespace in de)) errors.push("Missing German namespace: " + namespace);
}
const enLeaves = flatten(en);
const deLeaves = flatten(de);
for (const key of enLeaves.keys()) if (!deLeaves.has(key)) errors.push("Missing German message: " + key);
for (const key of deLeaves.keys()) if (!enLeaves.has(key)) errors.push("Missing English message: " + key);
for (const [key, enValue] of enLeaves) {
  if (!deLeaves.has(key)) continue;
  const deValue = deLeaves.get(key);
  if (typeof enValue !== "string" || typeof deValue !== "string") errors.push("Non-string message leaf: " + key);
  else if (!sameSet(args(enValue), args(deValue))) errors.push("Interpolation argument mismatch: " + key);
}
for (const finding of await visibleFindings()) errors.push("Hardcoded visible text at " + finding);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("i18n checks passed: " + enLeaves.size + " EN/DE keys with argument parity and no unapproved hardcoded visible text.");
