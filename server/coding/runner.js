/**
 * coding/runner.js — Python 代码沙箱运行（演示级安全）
 * ------------------------------------------------------------
 * 设计（学习场景演示级，非 docker/nsjail 强沙箱）：
 *   1. 危险操作预检（正则黑名单）：system 调用/网络/文件写/import 危险模块
 *   2. python -I 隔离模式（不加载 site-packages、不把脚本目录加 path）
 *   3. 在临时目录运行，脚本写入临时 .py
 *   4. 超时 5s → kill 进程
 *   5. stdout/stderr 各截断 10KB
 */

const { spawn, execFile, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolvePython } = require('../python'); // 跨机器可移植的 Python 定位（PYTHON_BIN / venv / PATH）

let cachedLangs = null;
function probeBinary(bin, args = ['--version']) {
  try {
    execFileSync(bin, args, { encoding: 'utf8', timeout: 2500, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    return true;
  } catch (_) {
    return false;
  }
}

function listLanguages() {
  if (cachedLangs) return cachedLangs;
  const pyOk = probeBinary(resolvePython(), ['--version']);
  const nodeOk = probeBinary(process.execPath, ['--version']);
  const gccOk = probeBinary('gcc', ['--version']);
  const gppOk = probeBinary('g++', ['--version']);
  const javaOk = probeBinary('javac', ['-version']) && probeBinary('java', ['-version']);
  const goOk = probeBinary('go', ['version']);
  cachedLangs = [
    { id: 'python', label: 'Python 3', available: pyOk, supportsGrading: true },
    { id: 'javascript', label: 'JavaScript (Node.js)', available: nodeOk, supportsGrading: false },
    { id: 'typescript', label: 'TypeScript', available: nodeOk, supportsGrading: false },
    { id: 'c', label: 'C (GCC)', available: gccOk, supportsGrading: false },
    { id: 'cpp', label: 'C++ (G++)', available: gppOk, supportsGrading: false },
    { id: 'java', label: 'Java', available: javaOk, supportsGrading: false },
    { id: 'go', label: 'Go', available: goOk, supportsGrading: false },
  ];
  return cachedLangs;
}

const JS_TS_DANGEROUS = [
  { re: /\brequire\s*\(/, reason: '不允许调用 require()' },
  { re: /\bimport\s*\(/, reason: '不允许动态 import()' },
  { re: /\b(?:from\s+['"](?:node:)?(?:fs|child_process|net|http|https|dgram|dns|vm|worker_threads|cluster|os|path|tls|readline|repl|module)|import\s+['"](?:node:)?(?:fs|child_process|net|http|https|os|vm|worker_threads|module))/i, reason: '不允许导入系统/文件/网络内置模块' },
  { re: /\b(?:child_process|process|globalThis|global|Buffer|process\.(?:env|exit|kill|abort|binding|dlopen|mainModule)|Deno|Bun)\b/, reason: '不允许访问进程控制、全局宿主对象或环境变量' },
  { re: /(?:\.\s*constructor\b|\[\s*['"`]constructor['"`]\s*\]|\bReflect\s*\.\s*(?:construct|get|apply)\b)/, reason: '不允许反射或原型链构造器逃逸' },
  { re: /\b(?:eval\s*\(|new\s+Function\s*\(|Function\s*\()/, reason: '不允许动态代码执行 eval/Function' },
  { re: /\b(?:fetch\s*\(|XMLHttpRequest|WebSocket)\b/, reason: '学习沙箱禁用了外网请求' },
];

const C_CPP_DANGEROUS = [
  { re: /#\s*include\s*<\s*(?:unistd\.h|windows\.h|winsock|sys\/|fcntl\.h|dlfcn\.h|pthread\.h)/i, reason: '不允许包含系统/进程/网络头文件' },
  { re: /\b(?:system|popen|pclose|execv?[pe]?|fork|vfork|socket|connect|bind|listen|fopen|freopen|remove|rename|getenv)\s*\(/, reason: '不允许系统调用、文件读写或网络操作' },
];

const JAVA_DANGEROUS = [
  { re: /\bimport\s+(?:java\.io\.File|java\.nio\.file|java\.net\.|java\.lang\.reflect|javax\.script)/, reason: '不允许导入文件/网络/反射包' },
  { re: /\b(?:Runtime\.getRuntime|ProcessBuilder|System\.exit|System\.getenv|Class\.forName)\b/, reason: '不允许执行系统进程或访问敏感环境' },
];

const GO_DANGEROUS = [
  { re: /["'](?:os\/exec|net|net\/http|syscall|unsafe|plugin)["']/, reason: '不允许导入系统执行、网络或 unsafe 包' },
  { re: /\bos\.(?:Open|OpenFile|Create|WriteFile|ReadFile|Remove|RemoveAll|Rename|Getenv|Setenv|Exit)\b/, reason: '不允许文件写入、删除或环境变量访问' },
];

function runWithTimeout(cmd, args, opts, resolve) {
  const { tmpDir, timeoutMs, env, stdinText } = opts;
  const cleanup = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} };
  const child = spawn(cmd, args, {
    cwd: tmpDir,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    detached: process.platform !== 'win32',
  });
  let stdout = '', stderr = '';
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; killProcessTree(child); }, timeoutMs);
  try { child.stdin.end(stdinText); } catch (_) {}
  child.stdout.on('data', (d) => { if (stdout.length < MAX_OUT) stdout += d.toString('utf8').slice(0, MAX_OUT - stdout.length); });
  child.stderr.on('data', (d) => { if (stderr.length < MAX_OUT) stderr += d.toString('utf8').slice(0, MAX_OUT - stderr.length); });
  child.on('error', (e) => {
    clearTimeout(timer);
    cleanup();
    resolve({ stdout, stderr, exitCode: null, timeout: timedOut, unavailable: e.code === 'ENOENT', error: `运行失败: ${e.message}` });
  });
  child.on('close', (exitCode) => {
    clearTimeout(timer);
    cleanup();
    resolve({ stdout, stderr, exitCode: timedOut ? null : exitCode, timeout: timedOut, error: timedOut ? `运行超时（${Math.round(timeoutMs / 100) / 10} 秒）` : null });
  });
}

function buildIsolatedEnv(tmpDir) {
  return {
    PATH: process.env.PATH || '',
    SystemRoot: process.env.SystemRoot || process.env.WINDIR || '',
    WINDIR: process.env.WINDIR || process.env.SystemRoot || '',
    TEMP: tmpDir,
    TMP: tmpDir,
    TMPDIR: tmpDir,
    HOME: tmpDir,
    USERPROFILE: tmpDir,
  };
}

function runCode(language, code, opts = {}) {
  if (require('../cloud-storage').cloud) return Promise.resolve({ rejected: true, exitCode: null, stdout: '', stderr: '', error: '代码执行仅在桌面本地模式开放' });
  const lang = String(language || 'python').toLowerCase().trim();
  if (lang === 'python' || lang === 'py') return runPython(code, opts);

  return new Promise((resolve) => {
    const src = String(code || '');
    if (src.length > MAX_CODE_CHARS) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, rejected: true, error: `代码超过 ${MAX_CODE_CHARS} 字符上限` });
      return;
    }
    const rawTimeout = Number(opts.timeoutMs);
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.max(MIN_TIMEOUT, Math.min(MAX_TIMEOUT, Math.floor(rawTimeout)))
      : DEFAULT_TIMEOUT;

    const rules = (lang === 'javascript' || lang === 'js' || lang === 'typescript' || lang === 'ts') ? JS_TS_DANGEROUS
      : (lang === 'c' || lang === 'cpp' || lang === 'c++') ? C_CPP_DANGEROUS
      : lang === 'java' ? JAVA_DANGEROUS
      : lang === 'go' ? GO_DANGEROUS
      : null;

    if (!rules) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, rejected: true, error: `暂不支持语言：${language}` });
      return;
    }
    for (const r of rules) {
      if (r.re.test(src)) {
        resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, rejected: true, error: `代码包含不允许的操作（${r.reason}），学习沙箱已拦截` });
        return;
      }
    }

    let tmpDir;
    try { tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edubox-')); } catch (e) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, error: `沙箱创建失败: ${e.message}` });
      return;
    }
    const env = buildIsolatedEnv(tmpDir);
    const cleanup = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} };

    if (lang === 'javascript' || lang === 'js' || lang === 'typescript' || lang === 'ts') {
      const isTs = (lang === 'typescript' || lang === 'ts');
      const codeFile = path.join(tmpDir, isTs ? 'main.ts' : 'main.js');
      const runnerFile = path.join(tmpDir, '__vm_runner.cjs');
      fs.writeFileSync(codeFile, src, 'utf8');
      const vmRunner = [
        "'use strict';",
        "const fs = require('node:fs');",
        "const vm = require('node:vm');",
        "const util = require('node:util');",
        "const mod = require('node:module');",
        `const raw = fs.readFileSync(${JSON.stringify(codeFile)}, 'utf8');`,
        `const code = ${isTs ? "mod.stripTypeScriptTypes(raw, { mode: 'strip' })" : 'raw'};`,
        "const fmt = (...a) => a.map(x => typeof x === 'string' ? x : util.inspect(x)).join(' ');",
        "const safeConsole = Object.freeze({",
        "  log: (...a) => process.stdout.write(fmt(...a) + '\\n'),",
        "  info: (...a) => process.stdout.write(fmt(...a) + '\\n'),",
        "  warn: (...a) => process.stderr.write(fmt(...a) + '\\n'),",
        "  error: (...a) => process.stderr.write(fmt(...a) + '\\n'),",
        "});",
        "const sandbox = {",
        "  console: safeConsole, Math, JSON, Date, Array, Object, Map, Set, WeakMap, WeakSet,",
        "  RegExp, Number, String, Boolean, Symbol, BigInt, Error, TypeError, RangeError, SyntaxError,",
        "  Promise, parseInt, parseFloat, isNaN, isFinite, encodeURI, decodeURI, encodeURIComponent, decodeURIComponent,",
        "};",
        "sandbox.globalThis = sandbox;",
        "const ctx = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });",
        `vm.runInContext(code, ctx, { filename: ${JSON.stringify(isTs ? 'main.ts' : 'main.js')}, timeout: ${timeoutMs} });`,
      ].join('\n');
      fs.writeFileSync(runnerFile, vmRunner, 'utf8');
      return runWithTimeout(process.execPath, ['--disallow-code-generation-from-strings', '--no-warnings', runnerFile], { tmpDir, timeoutMs, env }, resolve);
    }

    if (lang === 'c' || lang === 'cpp' || lang === 'c++') {
      const compiler = (lang === 'c') ? 'gcc' : 'g++';
      if (!probeBinary(compiler, ['--version'])) {
        cleanup();
        resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, unavailable: true, error: `当前运行环境未安装 ${compiler}，无法本地编译运行 ${lang.toUpperCase()}（仍可在对话中进行静态分析与代码评审）` });
        return;
      }
      const srcFile = path.join(tmpDir, lang === 'c' ? 'main.c' : 'main.cpp');
      const binFile = path.join(tmpDir, process.platform === 'win32' ? 'main.exe' : 'main');
      fs.writeFileSync(srcFile, src, 'utf8');
      execFile(compiler, [srcFile, '-O2', '-o', binFile], { cwd: tmpDir, env, timeout: 8000, windowsHide: true }, (err, _so, ce) => {
        if (err) {
          cleanup();
          resolve({ stdout: '', stderr: String(ce || err.message).slice(0, MAX_OUT), exitCode: 1, timeout: false, error: null });
          return;
        }
        runWithTimeout(binFile, [], { tmpDir, timeoutMs, env }, resolve);
      });
      return;
    }

    if (lang === 'java') {
      if (!probeBinary('javac', ['-version']) || !probeBinary('java', ['-version'])) {
        cleanup();
        resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, unavailable: true, error: '当前运行环境未安装 JDK (javac)，无法运行 Java 代码' });
        return;
      }
      const clsMatch = src.match(/public\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
      const clsName = clsMatch ? clsMatch[1] : 'Main';
      const srcFile = path.join(tmpDir, `${clsName}.java`);
      fs.writeFileSync(srcFile, src, 'utf8');
      execFile('javac', ['-encoding', 'UTF-8', srcFile], { cwd: tmpDir, env, timeout: 8000, windowsHide: true }, (err, _so, ce) => {
        if (err) {
          cleanup();
          resolve({ stdout: '', stderr: String(ce || err.message).slice(0, MAX_OUT), exitCode: 1, timeout: false, error: null });
          return;
        }
        runWithTimeout('java', ['-cp', tmpDir, clsName], { tmpDir, timeoutMs, env }, resolve);
      });
      return;
    }

    if (lang === 'go') {
      if (!probeBinary('go', ['version'])) {
        cleanup();
        resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, unavailable: true, error: '当前运行环境未安装 Go 工具链，无法本地运行 Go 代码' });
        return;
      }
      const srcFile = path.join(tmpDir, 'main.go');
      fs.writeFileSync(srcFile, src, 'utf8');
      runWithTimeout('go', ['run', srcFile], { tmpDir, timeoutMs, env }, resolve);
    }
  });
}

// 危险模式黑名单（正则，命中即拒）——防系统级破坏，非防 LLM 逃逸
const DANGEROUS = [
  /^\s*(import|from)\s+(os|sys|subprocess|socket|shutil|requests|urllib|http\.client|ctypes|multiprocessing|signal|pickle|shelve|sqlite3|threading|ftplib|telnetlib|smtplib|webbrowser|pty|grp|pwd|resource|fcntl)\b/m,
  /os\.(system|popen|spawn|fork|kill)/,
  /subprocess\./,
  /socket\./,
  /open\s*\(\s*['"](?!['"])(?!stdin|stdout|stderr)([^'"]+)/m, // open() 打开外部文件
  /shutil\./,
  /(eval|exec)\s*\(/,
  /__import__\s*\(/,
  /globals\(\)|locals\(\)/,
  /sys\.modules/,
  /__builtins__/,
  /getattr\s*\(/,
  /open\([^)]*['"]w/,
];

function precheck(code) {
  const hits = [];
  for (const re of DANGEROUS) {
    if (re.test(code)) hits.push(re.toString());
  }
  return hits;
}

/** 找到可用的 Python 解释器（见 server/python.js：PYTHON_BIN → 项目 venv → PATH） */
const PRECHECK_PY = path.join(__dirname, 'sandbox_precheck.py'); // AST 白名单预检脚本
const MAX_OUT = 10 * 1024;   // 输出截断 10KB
const DEFAULT_TIMEOUT = 5000; // 默认超时 5s
const MIN_TIMEOUT = 100;
const MAX_TIMEOUT = 10000;
const MAX_CODE_CHARS = 120000;

/**
 * 运行一段 Python 代码
 * @param {string} code
 * @param {object} [opts] { timeoutMs, stdin }
 * @returns {Promise<{stdout, stderr, exitCode, timeout, error, rejected?}>}
 */
function runPython(code, opts = {}) {
  if (require('../cloud-storage').cloud) return Promise.resolve({ rejected: true, exitCode: null, stdout: '', stderr: '', error: '代码执行仅在桌面本地模式开放' });
  return new Promise((resolve) => {
    if (String(code || '').length > MAX_CODE_CHARS) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, rejected: true, error: `代码超过 ${MAX_CODE_CHARS} 字符上限` });
      return;
    }
    const rawTimeout = Number(opts.timeoutMs);
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.max(MIN_TIMEOUT, Math.min(MAX_TIMEOUT, Math.floor(rawTimeout)))
      : DEFAULT_TIMEOUT;

    // 危险预检（第一道：正则黑名单，快）
    const hits = precheck(code);
    if (hits.length) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, rejected: true, error: '代码包含不允许的操作（文件/系统/网络等），学习沙箱已拦截' });
      return;
    }

    // 第二道：AST 白名单预检（黑名单可被 __subclasses__ 等绕过，白名单更严）
    runAstPrecheck(code).then((ast) => {
      if (!ast.ok) {
        // 区分"环境缺失"与"代码违规"：前者是可操作的能力缺口提示，后者才是安全拦截
        resolve({
          stdout: '', stderr: '', exitCode: null, timeout: false,
          rejected: !ast.unavailable,
          error: ast.reason || '代码未通过安全预检，学习沙箱已拦截',
          unavailable: !!ast.unavailable,
        });
        return;
      }
      runIsolated(code, { ...opts, timeoutMs }, resolve);
    }).catch(() => {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, rejected: true, error: '安全预检失败，未执行代码' });
    });
  });
}

/** AST 白名单预检（sandbox_precheck.py）：返回 { ok, reason } */
function runAstPrecheck(code) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(resolvePython(), ['-I', '-X', 'utf8', PRECHECK_PY], {
        stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 8000,
      });
    } catch (e) {
      resolve({ ok: false, reason: '安全预检不可用: ' + e.message });
      return;
    }
    let out = '';
    let settled = false;
    const done = (r) => { if (!settled) { settled = true; resolve(r); } };
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    // 解释器缺失/无法启动：给出可操作的提示，而不是含糊的"解析失败"
    child.on('error', (e) => done({
      ok: false,
      reason: `无法启动 Python 解释器（${resolvePython()}）：${e.code === 'ENOENT' ? '未找到，请安装 Python 3 或设置 PYTHON_BIN' : e.message}。编程实践功能需要 Python 环境，其余学习功能不受影响`,
      unavailable: true,
    }));
    child.on('close', () => {
      if (settled) return;
      try {
        const r = JSON.parse(out.trim());
        done({ ok: r.ok === true, reason: r.ok ? null : (r.reason || '代码未通过安全预检') });
      } catch (_) {
        done({ ok: false, reason: '安全预检未返回有效结果（通常是没有可用的 Python 解释器；请安装 Python 3 或设置 PYTHON_BIN）', unavailable: true });
      }
    });
    try { child.stdin.write(code); child.stdin.end(); } catch (_) { done({ ok: false, reason: '安全预检写入失败' }); }
  });
}

/** 真正执行（临时目录 + -I 隔离 + 超时 + 输出截断） */
function runIsolated(code, opts, resolve) {
    const { timeoutMs, checks, spec } = opts;
    // 临时目录 + 脚本文件
    let tmpDir = null;
    try {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edubox-'));
    } catch (e) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, error: `沙箱创建失败: ${e.message}` });
      return;
    }
    const script = path.join(tmpDir, 'main.py');
    try { fs.writeFileSync(script, code, 'utf8'); } catch (e) {
      resolve({ stdout: '', stderr: '', exitCode: null, timeout: false, error: `脚本写入失败: ${e.message}` });
      return;
    }

    // -I 隔离模式会忽略 PYTHON* 环境变量，因此用 -X utf8 命令行标志强制 UTF-8 输出（防中文乱码）
    const python = resolvePython();
    const safeEnv = {
      PATH: process.env.PATH || '',
      SystemRoot: process.env.SystemRoot || process.env.WINDIR || '',
      WINDIR: process.env.WINDIR || process.env.SystemRoot || '',
      PYTHONIOENCODING: 'utf-8',
      PYTHONUTF8: '1',
      PYTHONNOUSERSITE: '1',
      TEMP: tmpDir,
      TMP: tmpDir,
      TMPDIR: tmpDir,
      HOME: tmpDir,
      USERPROFILE: tmpDir,
      PYTHONPATH: '',
    };
    const child = spawn(python, ['-I', '-X', 'utf8', checks || spec ? path.join(__dirname, 'judge.py') : script], {
      cwd: tmpDir,
      env: safeEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });

    let stdout = '', stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);

    // User programs should never wait for interactive input in the server.
    try { child.stdin.end(checks || spec ? JSON.stringify({ code, checks, spec }) : undefined); } catch (_) {}

    child.stdout.on('data', (d) => { if (stdout.length < MAX_OUT) stdout += d.toString('utf8').slice(0, MAX_OUT - stdout.length); });
    child.stderr.on('data', (d) => { if (stderr.length < MAX_OUT) stderr += d.toString('utf8').slice(0, MAX_OUT - stderr.length); });

    child.on('error', (e) => {
      clearTimeout(timer);
      cleanup();
      resolve({ stdout, stderr, exitCode: null, timeout: timedOut, error: `沙箱启动失败: ${e.message}` });
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      cleanup();
      resolve({ stdout, stderr, exitCode: timedOut ? null : exitCode, timeout: timedOut, error: timedOut ? `运行超时（${Math.round(timeoutMs / 100) / 10} 秒）` : null });
    });

    function cleanup() {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    }
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }, () => {});
    return;
  }
  try { process.kill(-child.pid, 'SIGKILL'); } catch (_) {
    try { child.kill('SIGKILL'); } catch (_) {}
  }
}

module.exports = { runPython, runCode, listLanguages, resolvePython };
