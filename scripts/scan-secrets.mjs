#!/usr/bin/env node
/**
 * scan-secrets.mjs — L13 密钥泄漏静态扫描（web build 后置门禁）
 *
 * 用法（任意工作目录均可，仓库根按本文件自身位置解析）：
 *   node scripts/scan-secrets.mjs              # 扫描仓库文本文件；命中 exit 1，干净 exit 0
 *   node scripts/scan-secrets.mjs --self-test  # 防线自测（L4 口径：负例必须命中预期防线，前置缺失显式 FAIL）
 *
 * 输出纪律：命中只打印「相对路径:行号:模式名」，绝不打印命中内容原文。
 * 排除纪律：.env / .env.* 按文件名规则直接跳过，不打开内容，路径也不出现在任何输出。
 * 防自匹配：模式字面量一律拆分拼接构造，本文件源码不含可被自身命中的连续字面量；
 *           另在文件级扫描中显式排除本文件自身（双保险）。自测负例为内存字符串，不落盘入库。
 */
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');

// —— 模式定义（拆分构造，防自匹配）——
const P_PAT = 'p' + 't-';
const P_GHP = 'g' + 'hp_';
const P_AKIA = 'AK' + 'IA';
const P_SK = 's' + 'k-';
const PEM_HEAD = '-----BE' + 'GIN ';
const PEM_TAIL = 'PRIVATE ' + 'KEY-----';

const PATTERNS = [
  { name: 'qoder-pat', re: new RegExp('\\b' + P_PAT + '[A-Za-z0-9_-]{8,}', 'g') },
  { name: 'github-pat', re: new RegExp('\\b' + P_GHP + '[A-Za-z0-9]{8,}', 'g') },
  { name: 'aws-access-key', re: new RegExp('\\b' + P_AKIA + '[0-9A-Z]{12,}', 'g') },
  { name: 'openai-style-key', re: new RegExp('\\b' + P_SK + '[A-Za-z0-9_-]{16,}', 'g') },
  {
    name: 'generic-secret-assignment',
    re: new RegExp(
      '(api[_-]?key|apikey|secret|token|password|passwd|access[_-]?key|private[_-]?key)["\']?\\s*[:=]\\s*["\']([A-Za-z0-9+/_=.:-]{12,})["\']',
      'gi',
    ),
  },
  { name: 'private-key-header', re: new RegExp(PEM_HEAD + '(?:RSA |EC |DSA |OPENSSH |PGP )?' + PEM_TAIL, 'g') },
];

// 占位值豁免：文档/示例里的假值不算泄漏（阈值与豁免规则由自测锁定）
// do-not-pass 家族 = React prop-types 哨兵常量（SECRET_DO_NOT_PASS_...），属已知假值
const PLACEHOLDER_RE = /(your[-_]|my[-_]|example|placeholder|changeme|redacted|xxxxx|do[-_]?not[-_]?pass|\$\{|<[^>]*>)/i;

/** 对一段文本逐行匹配，返回 { line, pattern }；绝不返回命中原文。 */
function findHits(text) {
  const hits = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    for (const p of PATTERNS) {
      for (const m of lines[i].matchAll(p.re)) {
        const value = m[2] ?? m[0];
        if (!PLACEHOLDER_RE.test(value)) hits.push({ line: i + 1, pattern: p.name });
      }
    }
  }
  return hits;
}

// —— 文件级排除规则（全部按路径/文件名判定，不依赖内容）——
const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.vite', '.deno', 'coverage', '.shots', '.cache']);
const LOCK_FILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.zip', '.gz', '.tar',
  '.woff', '.woff2', '.ttf', '.eot', '.otf', '.pdf', '.mp4', '.mp3', '.wav',
  '.exe', '.dll', '.node', '.bin', '.wasm',
]);
function isEnvFile(name) {
  return name === '.env' || name.startsWith('.env.');
}

/**
 * 扫描一棵目录树。返回：
 *   hits      — { file(相对路径), line, pattern }
 *   readFiles — 实际打开过内容的相对路径（供自测断言 .env 从未被读取）
 *   envSkipped— 按路径规则跳过的 env 文件计数（只计数，不记录路径）
 */
function scanTree(rootDir) {
  const hits = [];
  const readFiles = [];
  let envSkipped = 0;
  const selfAbs = path.resolve(SELF_PATH);
  function walk(dir) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (EXCLUDED_DIRS.has(e.name)) continue;
        walk(abs);
      } else if (e.isFile()) {
        if (isEnvFile(e.name)) { envSkipped++; continue; } // 不打开内容，路径不进任何输出
        if (LOCK_FILES.has(e.name)) continue;
        if (BINARY_EXTS.has(path.extname(e.name).toLowerCase())) continue;
        if (path.resolve(abs) === selfAbs) continue; // 双保险：显式排除扫描器自身
        let buf;
        try {
          buf = readFileSync(abs);
        } catch {
          continue;
        }
        if (buf.includes(0)) continue; // 二进制嗅探（NUL 字节）
        const rel = path.relative(rootDir, abs).split(path.sep).join('/');
        readFiles.push(rel);
        for (const h of findHits(buf.toString('utf8'))) {
          hits.push({ file: rel, line: h.line, pattern: h.pattern });
        }
      }
    }
  }
  walk(rootDir);
  return { hits, readFiles, envSkipped };
}

function formatHit(h) {
  return `${h.file}:${h.line}:${h.pattern}`;
}
function exitCodeFor(hits) {
  return hits.length > 0 ? 1 : 0;
}

// —— 自测（L4 口径：负例必须命中预期防线消息；前置条件缺失显式 FAIL，绝不静默跳过）——
const EXPECTED_MIN_CASES = 18;

function runSelfTest() {
  const cases = [];

  function expectHit(name, sample, expected) {
    if (typeof sample !== 'string' || sample.length === 0) {
      cases.push(`FAIL ${name} → 前置条件缺失，负例未执行`);
      return;
    }
    const hits = findHits(sample);
    if (hits.length === 0) {
      cases.push(`FAIL ${name} → 扫描器未拒绝注入的负例`);
      return;
    }
    const hit = hits.find((h) => h.pattern === expected);
    if (!hit) {
      cases.push(`FAIL ${name} → 被拒绝但未命中预期防线「${expected}」，实际: ${hits[0].pattern}`);
      return;
    }
    cases.push(`PASS ${name} → 拒绝（${hit.pattern}）`);
  }
  function expectClean(name, sample) {
    if (typeof sample !== 'string' || sample.length === 0) {
      cases.push(`FAIL ${name} → 前置条件缺失，用例未执行`);
      return;
    }
    const hits = findHits(sample);
    cases.push(hits.length === 0 ? `PASS ${name} → 无误报` : `FAIL ${name} → 误报 ${hits[0].pattern}`);
  }

  // 负例样本：内存拼接构造，不写入库内任何文件
  const BODY = 'aB3dE5fG7hJ9kL2mN4pQ6rS8tU';
  const patSample = P_PAT + BODY;
  const ghpSample = P_GHP + BODY;
  const akiaSample = P_AKIA + 'ABCDEFGH12345678';
  const skSample = P_SK + BODY;
  const assignSample = 'api_' + 'key = "' + BODY + '"';
  const pemSample = PEM_HEAD + PEM_TAIL;

  // 1–6：六类模式负例，必须命中预期模式名
  expectHit('负例 qoder-pat', patSample, 'qoder-pat');
  expectHit('负例 github-pat', ghpSample, 'github-pat');
  expectHit('负例 aws-access-key', akiaSample, 'aws-access-key');
  expectHit('负例 openai-style-key', skSample, 'openai-style-key');
  expectHit('负例 generic-secret-assignment', assignSample, 'generic-secret-assignment');
  expectHit('负例 private-key-header', pemSample, 'private-key-header');

  // 7–11：真阴性（阈值 / 占位豁免 / 词内前缀不误报 / prop-types 哨兵）
  expectClean('真阴性 短前缀不足阈值', P_PAT + 'abc12');
  expectClean('真阴性 your- 占位值', 'api_' + 'key: "your-' + 'api-' + 'key-' + 'here-123456"');
  expectClean('真阴性 example 占位值', 'token = "EXAMPLE' + 'TOKEN' + 'abcdef123456"');
  expectClean('真阴性 词内前缀子串', 'risk-management-task-list dept-ops');
  expectClean(
    '真阴性 prop-types 哨兵常量',
    'ReactPropTypes' + 'Secret = ' + "'SECRET_" + 'DO_NOT_PASS_THIS_OR_YOU_WILL_BE_FIRED' + "'",
  );

  // 12：输出格式——只含 路径:行号:模式名，不含命中原文，行号正确
  {
    const text = 'first line\n' + patSample + '\nthird line';
    const hits = findHits(text);
    const line = hits.length > 0 ? formatHit({ file: 'sample.txt', line: hits[0].line, pattern: hits[0].pattern }) : '';
    const okFormat = /^[^:\s]+:\d+:[a-z0-9-]+$/.test(line);
    const okNoLeak = line.length > 0 && !line.includes(BODY) && !line.includes(patSample);
    const okLineNo = hits.length > 0 && hits[0].line === 2;
    cases.push(
      okFormat && okNoLeak && okLineNo
        ? 'PASS 输出格式 → 路径:行号:模式名，行号正确且不含原文'
        : `FAIL 输出格式 → format=${okFormat} noLeak=${okNoLeak} lineNo=${okLineNo}`,
    );
  }

  // 13–17：文件级扫描（临时目录建在系统 tmp，用后即删，绝不进仓库）
  let tmp = null;
  let tmpClean = null;
  try {
    tmp = mkdtempSync(path.join(tmpdir(), 'rp-scan-selftest-'));
    tmpClean = mkdtempSync(path.join(tmpdir(), 'rp-scan-selftest-clean-'));
    writeFileSync(path.join(tmp, 'leak.txt'), 'header\n' + patSample + '\ntail\n');
    writeFileSync(path.join(tmp, '.env'), patSample + '\n');
    mkdirSync(path.join(tmp, 'node_modules'));
    writeFileSync(path.join(tmp, 'node_modules', 'leak.txt'), patSample + '\n');
    writeFileSync(path.join(tmp, 'package-lock.json'), '{"k":"' + patSample + '"}\n');
    writeFileSync(path.join(tmpClean, 'readme.txt'), 'plain text, nothing sensitive\n');

    const r = scanTree(tmp);
    // 13：普通文件负例被检出，路径/行号/模式名全对
    const h = r.hits[0];
    cases.push(
      r.hits.length === 1 && h.file === 'leak.txt' && h.line === 2 && h.pattern === 'qoder-pat'
        ? 'PASS 文件级负例 → leak.txt:2:qoder-pat 被真实拒绝'
        : `FAIL 文件级负例 → 期望恰 1 条 leak.txt:2:qoder-pat，实际 ${r.hits.length} 条`,
    );
    // 14：.env 按路径排除——内容从未被读取、路径不出现在输出
    const envRead = r.readFiles.some((p) => p === '.env' || p.endsWith('/.env'));
    const envInOutput = r.hits.some((x) => x.file.includes('.env'));
    cases.push(
      !envRead && r.envSkipped >= 1 && !envInOutput
        ? 'PASS env 排除 → 未读取内容（readFiles 无 env），输出无 env 路径'
        : `FAIL env 排除 → read=${envRead} skipped=${r.envSkipped} inOutput=${envInOutput}`,
    );
    // 15：node_modules 与锁文件被排除
    const excludedRead = r.readFiles.some((p) => p.startsWith('node_modules/') || p === 'package-lock.json');
    cases.push(
      !excludedRead && r.hits.length === 1
        ? 'PASS 目录/锁排除 → node_modules 与锁文件未扫描'
        : 'FAIL 目录/锁排除 → 排除项被扫描或产生额外命中',
    );
    // 16–17：两态退出码语义
    const rc = scanTree(tmpClean);
    cases.push(exitCodeFor(rc.hits) === 0 ? 'PASS 退出码 干净树 → 0' : 'FAIL 退出码 干净树 → 非 0');
    cases.push(exitCodeFor(r.hits) === 1 ? 'PASS 退出码 命中树 → 1' : 'FAIL 退出码 命中树 → 非 1');
  } catch (e) {
    cases.push(`FAIL 文件级用例 → 前置条件缺失（临时目录创建/写入失败），未执行: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    for (const d of [tmp, tmpClean]) {
      if (d) {
        try {
          rmSync(d, { recursive: true, force: true });
        } catch {
          /* 清理失败不影响判定 */
        }
      }
    }
  }

  // 18：拆分构造生效——扫描器自身源码 0 命中
  {
    const own = readFileSync(SELF_PATH, 'utf8');
    const hits = findHits(own);
    cases.push(hits.length === 0 ? 'PASS 防自匹配 → 扫描器自身源码 0 命中' : `FAIL 防自匹配 → 自身命中 ${hits[0].pattern}`);
  }

  // 用例数门禁：少于声明条目数即 FAIL（防止静默丢用例）
  if (cases.length < EXPECTED_MIN_CASES) {
    cases.push(`FAIL 用例数 → ${cases.length} < 声明的 ${EXPECTED_MIN_CASES}`);
  }

  const passed = cases.every((c) => c.startsWith('PASS'));
  for (const c of cases) console.log(c);
  const passCount = cases.filter((c) => c.startsWith('PASS')).length;
  console.log(`scan-secrets self-test: ${passed ? 'PASS' : 'FAIL'} ${passCount}/${cases.length}`);
  return passed;
}

// —— 入口 ——
const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  process.exit(runSelfTest() ? 0 : 1);
}
const { hits, readFiles } = scanTree(REPO_ROOT);
if (hits.length > 0) {
  for (const h of hits) console.error(formatHit(h));
  console.error(`scan-secrets: FAIL ${hits.length} hit(s)`);
  process.exit(1);
}
console.log(`scan-secrets: PASS (${readFiles.length} text files scanned, 0 hits)`);