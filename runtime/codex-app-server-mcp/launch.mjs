import fs from 'node:fs';
import path from 'node:path';

/**
 * 扫描目录中符合条件的 codex.exe 候选路径，并返回按修改时间降序排列的列表。
 * 严禁向 stdout 输出任何日志，以免干扰 MCP stdio 通信。
 */
function findNewestCodexExecutable() {
  const candidates = [];

  const collectIfExists = (exePath) => {
    try {
      const st = fs.statSync(exePath);
      if (st.isFile()) {
        candidates.push({ path: exePath, mtimeMs: st.mtimeMs });
      }
    } catch {
      // 忽略无权限或不存在的路径
    }
  };

  // 1. 优先扫描 %LOCALAPPDATA%\OpenAI\Codex\bin\*\codex.exe
  const localAppData = process.env.LOCALAPPDATA || '';
  if (localAppData) {
    const binDir = path.join(localAppData, 'OpenAI', 'Codex', 'bin');
    try {
      for (const entry of fs.readdirSync(binDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          collectIfExists(path.join(binDir, entry.name, 'codex.exe'));
        }
      }
    } catch {
      // 忽略目录不存在或权限错误
    }
  }

  // 2. 兜底扫描 C:\Program Files\WindowsApps\OpenAI.Codex_*\app\resources\codex.exe
  const windowsAppsDir = 'C:\\Program Files\\WindowsApps';
  try {
    for (const entry of fs.readdirSync(windowsAppsDir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith('OpenAI.Codex_')) {
        collectIfExists(path.join(windowsAppsDir, entry.name, 'app', 'resources', 'codex.exe'));
      }
    }
  } catch {
    // 忽略 WindowsApps 目录权限限制
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0]?.path || null;
}

const currentExe = process.env.CODEX_EXECUTABLE;
if (!currentExe || !fs.existsSync(currentExe)) {
  const resolved = findNewestCodexExecutable();
  if (resolved) {
    process.env.CODEX_EXECUTABLE = resolved;
  }
}

await import('./server.mjs');
