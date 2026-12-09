const fs = require('fs');
const os = require('os');
const path = require('path');

function read(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
}

function cpuTimes() {
  return os.cpus().reduce((sum, cpu) => {
    sum.idle += cpu.times.idle;
    sum.total += Object.values(cpu.times).reduce((a, b) => a + b, 0);
    return sum;
  }, { idle: 0, total: 0 });
}

const requests = { total: 0, errors: 0, inFlight: 0, durationMs: 0, completed: 0 };
function observeRequest(req, res) {
  if (!req.url.startsWith('/api/')) return;
  const start = performance.now();
  requests.total++;
  requests.inFlight++;
  res.once('close', () => {
    requests.inFlight--;
    requests.completed++;
    requests.durationMs += performance.now() - start;
    if (res.statusCode >= 500 || !res.writableFinished) requests.errors++;
  });
}

let previous = { at: performance.now(), cpu: cpuTimes(), process: process.cpuUsage(), requests: 0 };
let cached = null;
let pending = null;
async function snapshot() {
  if (cached && performance.now() - previous.at < 4000) return cached;
  if (pending) return pending;
  pending = sample().finally(() => { pending = null; });
  return pending;
}

async function sample() {
  const at = performance.now();
  const elapsedMs = at - previous.at;
  const cpu = cpuTimes();
  const processCpu = process.cpuUsage();
  const totalDelta = cpu.total - previous.cpu.total;
  const meminfo = read('/proc/meminfo');
  const available = Number(meminfo.match(/^MemAvailable:\s+(\d+)/m)?.[1]) * 1024;
  const totalMemory = os.totalmem();
  const freeMemory = available || os.freemem();
  let disk = null;
  try {
    const stat = await fs.promises.statfs(path.dirname(process.env.EDUOWL_DB || path.join(__dirname, '..', 'data', 'app.db')));
    disk = { totalBytes: stat.blocks * stat.bsize, availableBytes: stat.bavail * stat.bsize,
      usedBytes: (stat.blocks - stat.bfree) * stat.bsize };
  } catch (_) {}
  const containerized = fs.existsSync('/.dockerenv');
  const memoryLimit = Number(read('/sys/fs/cgroup/memory.max').trim());
  const containerMemory = Number(read('/sys/fs/cgroup/memory.current').trim());
  cached = {
    sampledAt: new Date().toISOString(),
    host: {
      platform: os.platform(), cpuCount: os.cpus().length, uptimeSec: Math.floor(os.uptime()),
      cpuPercent: totalDelta > 0 ? Math.max(0, Math.min(100, (1 - (cpu.idle - previous.cpu.idle) / totalDelta) * 100)) : null,
      loadAverage: os.platform() === 'win32' ? null : os.loadavg(),
      memory: { totalBytes: totalMemory, availableBytes: freeMemory, usedBytes: totalMemory - freeMemory },
      disk,
    },
    application: {
      uptimeSec: Math.floor(process.uptime()), nodeVersion: process.version, containerized,
      cpuPercent: elapsedMs >= 1000 ? ((processCpu.user - previous.process.user) + (processCpu.system - previous.process.system)) / (elapsedMs * 10) : null,
      memory: process.memoryUsage(),
      containerMemory: containerized && containerMemory > 0 ? { usedBytes: containerMemory,
        limitBytes: Number.isFinite(memoryLimit) && memoryLimit > 0 ? memoryLimit : null } : null,
    },
    http: { total: requests.total, errors: requests.errors, inFlight: requests.inFlight,
      requestsPerSec: elapsedMs >= 1000 ? (requests.total - previous.requests) * 1000 / elapsedMs : null,
      averageDurationMs: requests.completed ? requests.durationMs / requests.completed : null },
  };
  previous = { at, cpu, process: processCpu, requests: requests.total };
  return cached;
}

module.exports = { snapshot, observeRequest };
