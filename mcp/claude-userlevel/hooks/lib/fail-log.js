// Zero dependencies on purpose: the only writer of verify-gate-failures.log, used by lib/shared.js and by
// runner.js when shared.js itself fails to load. check-smoke-tests.ps1 gate_failures reads both paths below.
const fs = require('fs');
const os = require('os');
const path = require('path');

// Persistent fail-open audit log. When a gate hook catches an unexpected exception, we MUST log
// loudly so the operator can audit later (current behavior: pass through silently is a security gap
// per critic C2). Writes a one-line record to ~/.claude/verify-gate-failures.log.
// Falls back to tmpdir if ~/.claude is missing (e.g. fresh-bootstrap machine).
function logFailOpen(hookName, err) {
  const line = `${new Date().toISOString()}\t${hookName}\t${err.code || ''}\t${err.message || err}\n`;
  const primary = path.join(os.homedir(), '.claude', 'verify-gate-failures.log');
  try {
    const dir = path.dirname(primary);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(primary, line, 'utf8');
    return;
  } catch (_) { /* fall through to tmpdir */ }
  try {
    const fallback = path.join(os.tmpdir(), 'verify-gate-failures.log');
    fs.appendFileSync(fallback, line, 'utf8');
  } catch (_) { /* truly unrecoverable — at least we tried */ }
}

module.exports = { logFailOpen };
