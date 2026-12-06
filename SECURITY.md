# Security Policy / 安全与隐私声明

[English](#english) · [简体中文](#简体中文)

---

## English

### Supported Versions

Security fixes are delivered on the latest `1.x` release line:

| Version | Supported |
| :--- | :---: |
| Latest `1.x` | Yes |
| Older `1.x` | Upgrade to latest |

### Privacy & Security Boundaries

**AGY Monitor** is designed as a strictly local telemetry and token analytics plugin:

- **100% Local Telemetry**: Reads only local Antigravity telemetry endpoints, local trajectory caches, and local SQLite ledgers.
- **Zero Account & Credential Access**: Contains no Google OAuth flows, account switching, PowerShell/DPAPI credential scripts, or CloudCode MITM proxies.
- **Non-Invasive Integration**: Desktop and IDE overlays render in memory over local CDP and never modify host binaries or `app.asar`.
- **Minimal Network Surface**: Network requests are strictly limited to optional plugin update checks and public API pricing sync (`pricing-catalog.json`) from `infinitex233/AGY-Monitor` on GitHub.
- **Standalone Web Mode**: Binding `sidecars/panel/standalone.mjs` to non-loopback addresses requires an explicit `--token <secret>` flag or the `USAGE_MONITOR_STANDALONE_TOKEN` environment variable.

### Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public GitHub Issues.

Instead, report them privately via GitHub Security Advisories:

- Open a private report at: **Security → Advisories → Report a vulnerability** (`https://github.com/infinitex233/AGY-Monitor/security/advisories/new`).

Please include:
1. Affected AGY Monitor version and environment (OS, Antigravity Desktop / IDE / CLI, Node.js version).
2. Clear reproduction steps or proof of concept.
3. Redacted logs only (never attach personal tokens, cookies, or sensitive file paths).

---

## 简体中文

### 支持的版本

安全修复均在最新的 `1.x` 发布版本中提供：

| 版本 | 是否支持 |
| :--- | :---: |
| 最新 `1.x` | 支持 |
| 历史 `1.x` | 请升级至最新版本 |

### 隐私与安全边界

**AGY Monitor** 坚持「纯本地遥测、零凭证触碰」的设计原则：

- **纯本地数据采集**：仅读取本机 Antigravity 遥测端点、本地轨迹缓存与本地 SQLite 账本。
- **零账号与凭证接触**：不包含 Google OAuth 登录流程、多账号切换、PowerShell/DPAPI 凭证脚本或 CloudCode 中间人代理。
- **无侵入宿主挂载**：桌面端与 IDE 浮层仅通过本地 CDP 在内存中渲染，绝不修改宿主程序二进制或 `app.asar`。
- **最小化网络请求**：仅在检查插件更新或同步公开定价目录（`pricing-catalog.json`）时访问 `infinitex233/AGY-Monitor` GitHub 仓库，不上传任何本地会话或用量数据。
- **独立 Web 模式鉴权**：将 `sidecars/panel/standalone.mjs` 绑定至非回环地址时，强制要求通过 `--token <secret>` 或环境变量 `USAGE_MONITOR_STANDALONE_TOKEN` 启用访问鉴权。

### 漏洞反馈方式

请**不要**在公开 GitHub Issue 中披露安全漏洞。

请通过 GitHub 仓库的私密安全公告通道提交：

- 前往 **Security → Advisories → Report a vulnerability**（`https://github.com/infinitex233/AGY-Monitor/security/advisories/new`）。

提交时请尽量附带：
1. 受影响的 AGY Monitor 版本及运行环境（操作系统、Antigravity 客户端类型、Node.js 版本）。
2. 清晰的复现步骤或最小复现说明。
3. 脱敏后的报错日志（请务必移除个人 Token、敏感路径等隐私信息）。
