#!/usr/bin/env node
/**
 * 将主源码 JavdbEmbySkin.user.js 切分为符合 GreasyFork 单文件 2 MB（2,097,152 字符）
 * 上限的发布产物：
 *   - Phase 1：语义化抽离 buildEmbyCSS(accent) 静态样式为 styles.css，通过 @resource + GM_getResourceText 加载；
 *   - Phase 2（预置）：抽离位于主 IIFE 外部的 /* @gf-split:start <id> *\/ .. /* @gf-split:end <id> *\/ 块为 <id>.js，
 *     通过 @require 加载。
 *
 * 仅使用 Node 内置模块，不修改输入源文件，不压缩/混淆代码。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';

const GREASYFORK_CHAR_LIMIT = 2097152;
const JSDELIVR_FILE_BYTE_LIMIT = 20 * 1024 * 1024;
const DEFAULT_HARD_LIMIT = 2050000;
const DEFAULT_WARN_LIMIT = 1850000;
const DEFAULT_SRC = 'JavdbEmbySkin.user.js';
const DEFAULT_OUT = 'dist/greasyfork';
const DEFAULT_REPO = '9E307/JavdbEmbySkin';
const DEFAULT_CDN_HOST = 'cdn.jsdelivr.net';
const ACCENT_SENTINEL = '__EMBY_ACCENT__';
const RESOURCE_NAME = 'embySkinCSS';
const CSS_FILE_NAME = 'styles.css';
const MAIN_OUTPUT_NAME = 'JavdbEmbySkin.user.js';

function parseArgs(argv) {
  const opts = {
    src: DEFAULT_SRC,
    out: null,
    tag: null,
    repo: DEFAULT_REPO,
    cdnHost: DEFAULT_CDN_HOST,
    baseUrl: null,
    expectVersion: null,
    check: false,
    hardLimit: DEFAULT_HARD_LIMIT,
    warnLimit: DEFAULT_WARN_LIMIT,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`参数 ${arg} 缺少值`);
      }
      return argv[++i];
    };

    switch (arg) {
      case '--src':
        opts.src = next();
        break;
      case '--out':
        opts.out = next();
        break;
      case '--tag':
        opts.tag = next();
        break;
      case '--repo':
        opts.repo = next();
        break;
      case '--cdn-host':
        opts.cdnHost = next();
        break;
      case '--base-url':
        opts.baseUrl = next().replace(/\/+$/, '');
        break;
      case '--expect-version':
        opts.expectVersion = next().replace(/^v/, '');
        break;
      case '--check':
        opts.check = true;
        break;
      case '--hard-limit':
        opts.hardLimit = parsePositiveInt(next(), '--hard-limit');
        break;
      case '--warn-limit':
        opts.warnLimit = parsePositiveInt(next(), '--warn-limit');
        break;
      case '-h':
      case '--help':
        printHelp();
        process.exit(0);
      default:
        throw new Error(`未知参数: ${arg}`);
    }
  }

  if (opts.hardLimit >= GREASYFORK_CHAR_LIMIT) {
    throw new Error(`--hard-limit (${opts.hardLimit}) 必须小于 GreasyFork 上限 ${GREASYFORK_CHAR_LIMIT}`);
  }
  if (opts.warnLimit > opts.hardLimit) {
    throw new Error(`--warn-limit (${opts.warnLimit}) 不能大于 --hard-limit (${opts.hardLimit})`);
  }
  if (!opts.out && !opts.check) {
    opts.out = DEFAULT_OUT;
  }
  return opts;
}

function parsePositiveInt(raw, flagName) {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${flagName} 必须是正整数，收到: ${raw}`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new Error(`${flagName} 超出有效范围: ${raw}`);
  }
  return n;
}

function printHelp() {
  console.log([
    '用法: node scripts/build-greasyfork.mjs [选项]',
    '  --src <path>             输入主脚本路径 (默认: JavdbEmbySkin.user.js)',
    '  --out <dir>              输出目录 (默认: dist/greasyfork；--check 下未指定时使用临时目录并自动清理)',
    '  --tag <tag>              不可变资源 Tag (默认: gf-v<version>)',
    '  --repo <owner/repo>      GitHub 仓库 (默认: 9E307/JavdbEmbySkin)',
    '  --cdn-host <host>        jsDelivr 域名 (默认: cdn.jsdelivr.net)',
    '  --base-url <url>         完整资源前缀 URL（覆盖默认 jsDelivr 地址）',
    '  --expect-version <ver>   断言 @version 与 VERSION 回退值均等于指定版本（允许带前导 v）',
    '  --check                  仅执行切分构建与全部门禁校验',
    `  --hard-limit <n>         单 JS 文件硬上限码点数 (默认: ${DEFAULT_HARD_LIMIT})`,
    `  --warn-limit <n>         单 JS 文件预警码点数 (默认: ${DEFAULT_WARN_LIMIT})`,
  ].join('\n'));
}

function sha256Hex(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest('hex');
}

function countCodePoints(text) {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i++;
      }
    }
    count++;
  }
  return count;
}

function normalizeSource(raw) {
  if (raw.charCodeAt(0) === 0xfeff) {
    throw new Error('输入文件包含 UTF-8 BOM，违反 USERSCRIPT-HEADER-LINE1');
  }
  const lf = raw.replace(/\r\n/g, '\n');
  if (lf.includes('\r')) {
    throw new Error('输入文件包含孤立的 CR (\\r) 换行符');
  }
  return lf;
}

function parseMetaBounds(code) {
  const lines = code.split('\n');
  if (lines[0] !== '// ==UserScript==') {
    throw new Error(`第 1 行必须严格为 "// ==UserScript=="，实际为: ${JSON.stringify(lines[0])}`);
  }
  const endMarker = '// ==/UserScript==';
  const endIdx = code.indexOf(`\n${endMarker}`);
  if (endIdx === -1) {
    throw new Error('未找到元数据结束标记 "// ==/UserScript=="');
  }
  const blockEnd = endIdx + 1 + endMarker.length;
  return {
    start: 0,
    end: blockEnd,
    block: code.slice(0, blockEnd),
  };
}

function validateVersions(code, metaBlock, expectVersion) {
  const metaMatches = [...metaBlock.matchAll(/^[ \t]*\/\/[ \t]+@version[ \t]+(\S+)[ \t]*$/gm)];
  if (metaMatches.length !== 1) {
    throw new Error(`元数据块中应恰好有 1 条 @version 声明，实际找到 ${metaMatches.length} 条`);
  }
  const version = metaMatches[0][1];

  const varMatches = [...code.matchAll(/\b(?:var|let|const)\s+VERSION\s*=[^\n;]*:\s*'([^']+)'/g)];
  if (varMatches.length !== 1) {
    throw new Error(`脚本中应恰好有 1 处 VERSION 回退值声明，实际找到 ${varMatches.length} 处`);
  }
  const fallbackVersion = varMatches[0][1];

  if (version !== fallbackVersion) {
    throw new Error(`@version (${version}) 与 VERSION 回退值 (${fallbackVersion}) 不一致`);
  }
  if (expectVersion && version !== expectVersion) {
    throw new Error(`脚本版本 (${version}) 与 --expect-version (${expectVersion}) 不一致`);
  }
  return version;
}

/**
 * 查找主外层 IIFE 区间 `[iifeStart, iifeEnd)`。
 * 主脚本形态固定为元数据块后的第一个顶层 `(function () {` 至文件末尾匹配的 `})();`。
 */
function findOuterIIFEBounds(code, metaEnd) {
  // 只匹配行首零缩进的顶层 IIFE 起始，避免误命中 @gf-split 块内部的缩进 IIFE
  const startRe = /^\(function[ \t]*\(\)[ \t]*\{/gm;
  startRe.lastIndex = metaEnd;
  const startMatch = startRe.exec(code);
  if (!startMatch) {
    throw new Error('未定位到主外层 IIFE 起始声明 "(function () {"');
  }
  const iifeStart = startMatch.index;

  const endRe = /^[ \t]*\}\)\(\);[ \t]*$/gm;
  endRe.lastIndex = iifeStart;
  let lastEndMatch = null;
  let m;
  while ((m = endRe.exec(code)) !== null) {
    // 只取行首零缩进的顶层 IIFE 闭合；避免匹配嵌套在主 IIFE 内部的 `  })();`
    if (/^\}\)\(\);[ \t]*$/.test(m[0])) {
      lastEndMatch = m;
    }
  }
  if (!lastEndMatch) {
    throw new Error('未定位到主外层 IIFE 闭合声明 "})();"');
  }
  const iifeEnd = lastEndMatch.index + lastEndMatch[0].length;
  return { iifeStart, iifeEnd };
}

/**
 * 扫描并抽离 Phase 2 预置的 /* @gf-split:start <id> *\/ .. /* @gf-split:end <id> *\/ 块。
 * 强制约束（GF-SPLIT-OUTSIDE-IIFE）：所有可切分块必须位于主外层 IIFE 外部，
 * 避免单文件开发态与切分发布态之间出现隐式闭包作用域漂移。
 */
function extractGfSplitModules(code, iifeBounds) {
  const markerRe = /^[ \t]*\/\*\s*@gf-split:(start|end)\s+([a-z0-9][a-z0-9-]{0,40})\s*\*\/[ \t]*$/gm;
  const markers = [];
  let m;
  while ((m = markerRe.exec(code)) !== null) {
    const lineEnd = m.index + m[0].length;
    const afterNewline = code[lineEnd] === '\n' ? lineEnd + 1 : lineEnd;
    markers.push({
      kind: m[1],
      id: m[2],
      start: m.index,
      end: afterNewline,
    });
  }

  // 额外检查是否存在畸形 @gf-split 标记
  const allTagRe = /@gf-split:/g;
  const allTags = code.match(allTagRe) || [];
  if (allTags.length !== markers.length) {
    throw new Error(`检测到格式不合法的 @gf-split 标记：共 ${allTags.length} 处提及，仅 ${markers.length} 处合法成行`);
  }

  if (markers.length === 0) {
    return { code, modules: [] };
  }

  const seenIds = new Set();
  const blocks = [];
  let open = null;

  for (const mk of markers) {
    if (mk.kind === 'start') {
      if (open) {
        throw new Error(`@gf-split 块不允许嵌套：${open.id} 尚未结束就遇到 start ${mk.id}`);
      }
      if (seenIds.has(mk.id)) {
        throw new Error(`@gf-split 块 ID 重复: ${mk.id}`);
      }
      seenIds.add(mk.id);
      open = mk;
    } else {
      if (!open) {
        throw new Error(`遇到未配对的 @gf-split:end ${mk.id}`);
      }
      if (open.id !== mk.id) {
        throw new Error(`@gf-split 标记不匹配：期望 end ${open.id}，实际为 end ${mk.id}`);
      }
      const blockStart = open.start;
      const blockEnd = mk.end;
      const isOutside = blockEnd <= iifeBounds.iifeStart || blockStart >= iifeBounds.iifeEnd;
      if (!isOutside) {
        throw new Error(
          `GF-SPLIT-OUTSIDE-IIFE: @gf-split 块 "${open.id}" 位于主外层 IIFE 内部。` +
          `可切分模块必须声明在主 IIFE 外部，仅通过显式上下文参数通信，以防止开发态与发布态作用域漂移。`
        );
      }
      const rawContent = code.slice(open.end, mk.start);
      const trimmedContent = rawContent.replace(/^\n+/, '').replace(/\n+$/, '');
      if (!trimmedContent) {
        throw new Error(`@gf-split 块 "${open.id}" 内容为空`);
      }
      blocks.push({
        id: open.id,
        file: `${open.id}.js`,
        blockStart,
        blockEnd,
        content: `${trimmedContent}\n`,
      });
      open = null;
    }
  }

  if (open) {
    throw new Error(`@gf-split 块 "${open.id}" 缺少对应的 @gf-split:end 标记`);
  }

  // 从后向前移除块，保留其余代码原样
  let updatedCode = code;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    updatedCode = updatedCode.slice(0, b.blockStart) + updatedCode.slice(b.blockEnd);
  }

  return {
    code: updatedCode,
    modules: blocks.map(({ id, file, content }) => ({ id, file, content })),
  };
}

/**
 * 语义化提取 buildEmbyCSS(accent) 内的单个模板字面量 CSS。
 * 约束（GF-SPLIT-CSS-STATIC）：函数体只能是一条 return `...`; 且动态插值只能是 ${accent}。
 */
function extractBuildEmbyCSS(code) {
  const declRe = /^[ \t]*function[ \t]+buildEmbyCSS[ \t]*\([ \t]*accent[ \t]*\)[ \t]*\{/gm;
  const matches = [...code.matchAll(declRe)];
  if (matches.length !== 1) {
    throw new Error(`应恰好找到 1 处 "function buildEmbyCSS(accent) {" 声明，实际找到 ${matches.length} 处`);
  }

  const fnStart = matches[0].index;
  const openBraceIdx = fnStart + matches[0][0].length;
  let pos = openBraceIdx;

  // 跳过空白并匹配 return `
  while (pos < code.length && /\s/.test(code[pos])) pos++;
  if (!code.startsWith('return', pos) || !/[\s`]/.test(code[pos + 6] || '')) {
    throw new Error('GF-SPLIT-CSS-STATIC: buildEmbyCSS 函数体开头必须是 "return `...`;"');
  }
  pos += 6;
  while (pos < code.length && /\s/.test(code[pos])) pos++;
  if (code[pos] !== '`') {
    throw new Error('GF-SPLIT-CSS-STATIC: buildEmbyCSS 必须直接返回模板字面量');
  }

  const tplOpenIdx = pos;
  pos++; // 跳过起始反引号

  let rawWithSentinel = '';
  let accentCount = 0;
  let tplCloseIdx = -1;

  while (pos < code.length) {
    const ch = code[pos];
    if (ch === '\\') {
      if (pos + 1 >= code.length) {
        throw new Error('buildEmbyCSS 模板字面量在转义字符处意外结束');
      }
      rawWithSentinel += ch + code[pos + 1];
      pos += 2;
      continue;
    }
    if (ch === '$' && code[pos + 1] === '{') {
      const exprStart = pos + 2;
      let depth = 1;
      let j = exprStart;
      while (j < code.length && depth > 0) {
        const ec = code[j];
        if (ec === '{') depth++;
        else if (ec === '}') depth--;
        j++;
      }
      if (depth !== 0) {
        throw new Error('buildEmbyCSS 模板插值 ${...} 未闭合');
      }
      const expr = code.slice(exprStart, j - 1).trim();
      if (expr !== 'accent') {
        throw new Error(`GF-SPLIT-CSS-STATIC: buildEmbyCSS 仅允许 \${accent} 插值，发现非法表达式: \${${expr}}`);
      }
      rawWithSentinel += ACCENT_SENTINEL;
      accentCount++;
      pos = j;
      continue;
    }
    if (ch === '`') {
      tplCloseIdx = pos;
      pos++;
      break;
    }
    rawWithSentinel += ch;
    pos++;
  }

  if (tplCloseIdx === -1) {
    throw new Error('buildEmbyCSS 模板字面量未找到闭合反引号');
  }
  if (accentCount < 1) {
    throw new Error('GF-SPLIT-CSS-STATIC: buildEmbyCSS 中未找到任何 ${accent} 插值');
  }

  // 校验模板末尾仅含可选空白、可选分号和函数闭合大括号
  while (pos < code.length && /\s/.test(code[pos])) pos++;
  if (code[pos] === ';') {
    pos++;
    while (pos < code.length && /\s/.test(code[pos])) pos++;
  }
  if (code[pos] !== '}') {
    throw new Error('GF-SPLIT-CSS-STATIC: buildEmbyCSS 返回模板字面量后必须立即闭合函数体 "}"');
  }
  const fnEnd = pos + 1;

  const originalFnSource = code.slice(fnStart, fnEnd);
  const rawTplLiteral = code.slice(tplOpenIdx, tplCloseIdx + 1);
  if (rawTplLiteral.includes(ACCENT_SENTINEL)) {
    throw new Error(`buildEmbyCSS 原始 CSS 中已包含占位符 ${ACCENT_SENTINEL}，请更换哨兵值`);
  }

  // 已确认 rawWithSentinel 不含任何未转义 ${，使用无原型隔离上下文按 JS 模板字面量语义求值
  const cssContent = vm.runInNewContext(`\`${rawWithSentinel}\``, Object.create(null));
  if (typeof cssContent !== 'string' || cssContent.length === 0) {
    throw new Error('提取到的 styles.css 为空或不是字符串');
  }

  const replacementFn = [
    'function buildEmbyCSS(accent) {',
    `    var css = (typeof GM_getResourceText === 'function') ? GM_getResourceText('${RESOURCE_NAME}') : '';`,
    '    if (!css) {',
    `      try { log('外部样式资源 ${RESOURCE_NAME} 加载为空，请检查扩展资源缓存或网络后重试'); } catch (e) {}`,
    "      return '';",
    '    }',
    "    var color = accent || '#00a4dc';",
    `    return css.split('${ACCENT_SENTINEL}').join(color);`,
    '  }',
  ].join('\n');

  // 保留原始声明行的前导缩进
  const lineIndent = matches[0][0].match(/^[ \t]*/)[0];
  const indentedReplacement = `${lineIndent}${replacementFn}`;

  // 等价性与空值安全自检
  verifyCssEquivalence(originalFnSource, replacementFn, cssContent);

  const updatedCode = code.slice(0, fnStart) + indentedReplacement + code.slice(fnEnd);
  return {
    code: updatedCode,
    cssContent,
    accentCount,
    originalChars: originalFnSource.length,
    cssChars: cssContent.length,
  };
}

function verifyCssEquivalence(originalFnSource, replacementFnSource, cssContent) {
  const testAccent = '#00a4dc';
  const origFn = vm.runInNewContext(`(${originalFnSource})`, Object.create(null));
  const origOutput = origFn(testAccent);

  // 模拟 UTF-8 落盘后读取还原
  const roundTrippedCss = Buffer.from(cssContent, 'utf8').toString('utf8');
  const stubSandbox = {
    GM_getResourceText: (name) => (name === RESOURCE_NAME ? roundTrippedCss : ''),
    log: () => {},
  };
  const newFn = vm.runInNewContext(`(${replacementFnSource})`, stubSandbox);
  const newOutput = newFn(testAccent);

  if (origOutput !== newOutput) {
    throw new Error(
      `CSS 等价性校验失败：原始输出长度 ${origOutput.length}，切分还原输出长度 ${newOutput.length}`
    );
  }

  // 验证 GM_getResourceText 返回 null / 空串时不抛错且返回空串
  for (const emptyVal of [null, undefined, '']) {
    const emptySandbox = {
      GM_getResourceText: () => emptyVal,
      log: () => {},
    };
    const emptyFn = vm.runInNewContext(`(${replacementFnSource})`, emptySandbox);
    const res = emptyFn(testAccent);
    if (res !== '') {
      throw new Error(`CSS 空值安全校验失败：当资源返回 ${String(emptyVal)} 时应返回 ""，实际返回 ${typeof res}`);
    }
  }
}

function injectMetadata(code, { resourceEntries, requireEntries }) {
  const meta = parseMetaBounds(code);
  const lines = meta.block.split('\n');

  const hasGetResourceGrant = lines.some((l) => /^\/\/[ \t]+@grant[ \t]+GM_getResourceText[ \t]*$/.test(l));
  if (!hasGetResourceGrant) {
    let lastGrantIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\/\/[ \t]+@grant[ \t]+/.test(lines[i])) {
        lastGrantIdx = i;
      }
    }
    const grantLine = '// @grant        GM_getResourceText';
    if (lastGrantIdx !== -1) {
      lines.splice(lastGrantIdx + 1, 0, grantLine);
    } else {
      lines.splice(lines.length - 1, 0, grantLine);
    }
  }

  const injected = [
    ...requireEntries.map((r) => `// @require      ${r.sriUrl}`),
    ...resourceEntries.map((r) => `// @resource     ${r.name} ${r.sriUrl}`),
  ];

  if (injected.length > 0) {
    let insertIdx = lines.findIndex((l) => /^\/\/[ \t]+@run-at[ \t]+/.test(l));
    if (insertIdx === -1) {
      insertIdx = lines.length - 1;
    }
    lines.splice(insertIdx, 0, ...injected);
  }

  return lines.join('\n') + code.slice(meta.end);
}

function runSyntaxCheck(filePath) {
  const res = spawnSync(process.execPath, ['--check', filePath], { encoding: 'utf8' });
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || '').trim();
    throw new Error(`语法校验失败 (${path.basename(filePath)}): ${detail}`);
  }
}

function assertNotMinifiedLike(fileLabel, content) {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 5000 && line.includes('function')) {
      throw new Error(
        `防误判压缩校验失败 (${fileLabel}): 第 ${i + 1} 行长度 ${line.length} (>5000) 且包含 "function"`
      );
    }
  }
}

function assertSriFormatAndDiskMatch(mainContent, outDir, externals) {
  const meta = parseMetaBounds(mainContent);
  const declaredMap = new Map();

  for (const line of meta.block.split('\n')) {
    const reqMatch = line.match(/^\/\/[ \t]+@require[ \t]+(\S+)$/);
    if (reqMatch) {
      declaredMap.set(reqMatch[1], 'require');
      continue;
    }
    const resMatch = line.match(/^\/\/[ \t]+@resource[ \t]+(\S+)[ \t]+(\S+)$/);
    if (resMatch) {
      declaredMap.set(resMatch[2], `resource:${resMatch[1]}`);
    }
  }

  for (const ext of externals) {
    const hashPart = ext.sriUrl.split('#sha256=')[1];
    if (!hashPart || !/^[0-9a-f]{64}$/.test(hashPart)) {
      throw new Error(`SRI 格式不合法 (${ext.file}): 必须为 64 位小写十六进制 #sha256=，实际为 ${ext.sriUrl}`);
    }
    if (!declaredMap.has(ext.sriUrl)) {
      throw new Error(`主脚本元数据中缺少声明: ${ext.sriUrl}`);
    }
    const diskBytes = fs.readFileSync(path.join(outDir, ext.file));
    const diskHash = sha256Hex(diskBytes);
    if (diskHash !== ext.sha256 || diskHash !== hashPart) {
      throw new Error(`磁盘复算哈希不一致 (${ext.file}): 期望 ${ext.sha256}，实际 ${diskHash}`);
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const srcPath = path.resolve(opts.src);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`找不到源脚本文件: ${srcPath}`);
  }

  const rawSource = fs.readFileSync(srcPath, 'utf8');
  const source = normalizeSource(rawSource);
  const meta = parseMetaBounds(source);
  const version = validateVersions(source, meta.block, opts.expectVersion);
  const tag = opts.tag || `gf-v${version}`;
  const baseUrl = opts.baseUrl || `https://${opts.cdnHost}/gh/${opts.repo}@${tag}`;

  // 先识别主 IIFE 边界并抽离位于其外部的 @gf-split 模块（Phase 2）
  const iifeBounds = findOuterIIFEBounds(source, meta.end);
  const splitResult = extractGfSplitModules(source, iifeBounds);

  // 语义化提取 buildEmbyCSS（Phase 1）
  const cssResult = extractBuildEmbyCSS(splitResult.code);

  const resourceEntries = [];
  const requireEntries = [];
  const externals = [];

  const cssBytes = Buffer.byteLength(cssResult.cssContent, 'utf8');
  const cssSha = sha256Hex(Buffer.from(cssResult.cssContent, 'utf8'));
  const cssUrl = `${baseUrl}/${CSS_FILE_NAME}`;
  const cssEntry = {
    kind: 'resource',
    name: RESOURCE_NAME,
    file: CSS_FILE_NAME,
    bytes: cssBytes,
    codePoints: countCodePoints(cssResult.cssContent),
    sha256: cssSha,
    url: cssUrl,
    sriUrl: `${cssUrl}#sha256=${cssSha}`,
    content: cssResult.cssContent,
  };
  resourceEntries.push(cssEntry);
  externals.push(cssEntry);

  for (const mod of splitResult.modules) {
    const modBuf = Buffer.from(mod.content, 'utf8');
    const modSha = sha256Hex(modBuf);
    const modUrl = `${baseUrl}/${mod.file}`;
    const modEntry = {
      kind: 'require',
      name: mod.id,
      file: mod.file,
      bytes: modBuf.length,
      codePoints: countCodePoints(mod.content),
      sha256: modSha,
      url: modUrl,
      sriUrl: `${modUrl}#sha256=${modSha}`,
      content: mod.content,
    };
    requireEntries.push(modEntry);
    externals.push(modEntry);
  }

  const mainOutput = injectMetadata(cssResult.code, { resourceEntries, requireEntries });

  let tempDir = null;
  const outDir = opts.out
    ? path.resolve(opts.out)
    : (tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'javdb-gf-check-')));

  try {
    fs.mkdirSync(outDir, { recursive: true });

    const mainPath = path.join(outDir, MAIN_OUTPUT_NAME);
    fs.writeFileSync(mainPath, mainOutput, 'utf8');

    for (const ext of externals) {
      fs.writeFileSync(path.join(outDir, ext.file), ext.content, 'utf8');
    }

    const mainBytes = Buffer.byteLength(mainOutput, 'utf8');
    const mainCodePoints = countCodePoints(mainOutput);
    const mainSha = sha256Hex(Buffer.from(mainOutput, 'utf8'));

    const manifest = {
      version,
      tag,
      baseUrl,
      greasyForkLimit: GREASYFORK_CHAR_LIMIT,
      mainScript: {
        file: MAIN_OUTPUT_NAME,
        bytes: mainBytes,
        codePoints: mainCodePoints,
        utf16Length: mainOutput.length,
        sha256: mainSha,
      },
      externals: externals.map(({ content: _c, ...rest }) => rest),
    };
    fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

    // 门禁 1：头文件第 1 行与纯 LF 检查
    const mainFromDisk = fs.readFileSync(mainPath, 'utf8');
    if (mainFromDisk.charCodeAt(0) === 0xfeff || !mainFromDisk.startsWith('// ==UserScript==\n') || mainFromDisk.includes('\r')) {
      throw new Error('门禁失败：生成的主脚本第 1 行或换行符不合规');
    }

    // 门禁 2：语法检查
    runSyntaxCheck(mainPath);
    for (const ext of requireEntries) {
      runSyntaxCheck(path.join(outDir, ext.file));
    }

    // 门禁 3：字符数双线门禁与 jsDelivr 单文件上限
    const warnings = [];
    const jsTargets = [
      { file: MAIN_OUTPUT_NAME, codePoints: mainCodePoints, utf16Length: mainOutput.length },
      ...requireEntries.map((e) => ({ file: e.file, codePoints: e.codePoints, utf16Length: e.content.length })),
    ];
    for (const target of jsTargets) {
      const effectiveLen = Math.max(target.codePoints, target.utf16Length);
      if (effectiveLen >= opts.hardLimit) {
        throw new Error(
          `字符数门禁失败 (${target.file}): 码点 ${target.codePoints} / UTF-16 ${target.utf16Length} >= 硬上限 ${opts.hardLimit}` +
          `（GreasyFork 上限 ${GREASYFORK_CHAR_LIMIT}）`
        );
      }
      if (target.codePoints >= opts.warnLimit) {
        const headroom = GREASYFORK_CHAR_LIMIT - target.codePoints;
        warnings.push(
          `[WARN] ${target.file} 当前 ${target.codePoints} 字符（已达预警线 ${opts.warnLimit}，距 GreasyFork 上限 ${GREASYFORK_CHAR_LIMIT} 仅余 ${headroom} 字符），建议规划下一个 @gf-split 外部模块`
        );
      }
    }
    if (cssBytes >= JSDELIVR_FILE_BYTE_LIMIT) {
      throw new Error(`资源体积门禁失败 (${CSS_FILE_NAME}): ${cssBytes} bytes >= jsDelivr 上限 ${JSDELIVR_FILE_BYTE_LIMIT} bytes`);
    }

    // 门禁 4：防 GreasyFork 误判压缩检查
    assertNotMinifiedLike(MAIN_OUTPUT_NAME, mainFromDisk);
    for (const ext of requireEntries) {
      assertNotMinifiedLike(ext.file, fs.readFileSync(path.join(outDir, ext.file), 'utf8'));
    }

    // 门禁 5：SRI 格式与磁盘哈希一致性复核
    assertSriFormatAndDiskMatch(mainFromDisk, outDir, externals);

    // 汇总输出
    const srcCodePoints = countCodePoints(source);
    const headroom = GREASYFORK_CHAR_LIMIT - mainCodePoints;
    console.log('=== GreasyFork 切分构建结果 ===');
    console.log(`版本: v${version} | 资源 Tag: ${tag}`);
    console.log(`资源前缀: ${baseUrl}`);
    console.log(`原始主脚本: ${srcCodePoints.toLocaleString()} 字符 (LF)`);
    console.log(
      `切分后主脚本: ${mainCodePoints.toLocaleString()} 字符 | ${mainBytes.toLocaleString()} bytes | ` +
      `余量 ${headroom.toLocaleString()} 字符 | sha256=${mainSha.slice(0, 12)}...`
    );
    console.log(
      `已抽离 CSS (${CSS_FILE_NAME}): ${cssEntry.codePoints.toLocaleString()} 字符 | ${cssBytes.toLocaleString()} bytes | ` +
      `替换 ${cssResult.accentCount} 处 \${accent} | sha256=${cssSha}`
    );
    if (requireEntries.length > 0) {
      for (const req of requireEntries) {
        console.log(
          `已抽离模块 (${req.file}): ${req.codePoints.toLocaleString()} 字符 | ${req.bytes.toLocaleString()} bytes | sha256=${req.sha256}`
        );
      }
    }
    if (opts.out) {
      console.log(`产物目录: ${outDir}`);
    } else {
      console.log('模式: --check（临时产物已校验并清理）');
    }
    for (const w of warnings) {
      console.warn(w);
    }
    console.log('全部门禁通过。');
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

try {
  main();
} catch (err) {
  console.error(`[ERROR] ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
}
