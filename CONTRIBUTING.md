# Contributing to AGY Monitor / 参与贡献

[English](#english) · [简体中文](#简体中文)

---

## English

Thank you for your interest in contributing to **AGY Monitor**!

### Project Philosophy & Scope Boundaries

AGY Monitor is intentionally focused, lightweight, and dependency-free. Before opening a PR, please check our explicit **non-goals** (changes reintroducing these will not be accepted):

- No Google OAuth flows, account switching, or credential extraction scripts (e.g. PowerShell/DPAPI).
- No subscription quota UI cards/bars or quota reservation heuristics.
- No CloudCode MITM proxy or host request interception.
- No host UI translation injection (`host-i18n`) or cross-client session migration tools.
- Never modify host binaries or `app.asar` (overlays must remain in-memory via CDP).
- Zero external npm runtime dependencies (pure Node.js ESM, Node 22.5+ recommended).

### Local Development

No `npm install` is required. Run commands from `sidecars/panel/`:

```bash
cd sidecars/panel

# Rebuild app.js and styles.css after editing src/
npm run build

# Run the full Node.js test suite
npm test

# Package the clean runtime-only archive (dist/agy-monitor.zip)
npm run pack:release

# Launch standalone web UI for local browser inspection
node standalone.mjs --port 8787
```

### Pull Request Guidelines

1. **Keep PRs focused and small**: One clear goal per PR. For large features or architectural changes, open an Issue first to align on design.
2. **Keep bundles in sync**: Any change under `sidecars/panel/src/` must be followed by `npm run build` so `app.js` and `styles.css` match source (enforced by CI). Ensure new modules appear after their dependencies in `scripts/build-bundle.mjs`.
3. **Keep i18n and tests green**:
   - Keep `src/i18n/zh-CN.js` and `src/i18n/en-US.js` keys 100% identical.
   - Explicitly set and restore locale (`setI18nLanguage` + `t.after`) in tests that assert formatted text so Linux CI (`LANG=C.UTF-8`) passes reliably.
   - Use CSS theme/scale tokens (`var(--fs-*)`, etc.) instead of hardcoded `font-size: Npx` overrides.
4. **Include screenshots for UI changes**: Attach before/after screenshots when modifying visual layout or styles.

### License

By contributing to AGY Monitor, you agree that your contributions will be licensed under the [GNU General Public License v3.0](LICENSE).

---

## 简体中文

感谢你关注并参与 **AGY Monitor** 的改进！

### 项目定位与非目标边界

AGY Monitor 坚持「克制、轻量、零外部依赖、纯本地遥测」的定位。提交 PR 前请确认改动不触碰以下**非目标边界**（相关改动不会被合入）：

- 不引入 Google OAuth 登录、账号切换或本地凭证读取脚本（如 PowerShell/DPAPI）。
- 不引入订阅配额卡片/进度条或配额预占估算逻辑。
- 不引入 CloudCode 中间人代理或宿主请求拦截。
- 不引入宿主界面翻译注入（`host-i18n`）或跨端会话迁移工具。
- 不修改宿主二进制文件或 `app.asar`（浮层必须保持基于 CDP 的纯内存渲染）。
- 保持零外部 npm 运行时依赖（纯 Node.js ESM，推荐 Node.js 22.5+）。

### 本地开发

无需执行 `npm install`，在 `sidecars/panel/` 目录下直接运行：

```bash
cd sidecars/panel

# 修改 src/ 后重新构建产物（app.js 与 styles.css）
npm run build

# 运行全套单元测试与集成测试
npm test

# 构建纯净运行时发行包（dist/agy-monitor.zip）
npm run pack:release

# 启动独立 Web 面板用于浏览器调试
node standalone.mjs --port 8787
```

### PR 提交规范

1. **保持 PR 聚焦、体量可控**：每个 PR 只解决一个明确目标；较大功能或架构改动请先提 Issue 对齐思路。
2. **保持构建产物同步**：修改 `sidecars/panel/src/` 后必须运行 `npm run build` 并一并提交更新后的 `app.js` 和 `styles.css`（CI 会自动校验同步）。新增模块需按依赖顺序登记在 `scripts/build-bundle.mjs`。
3. **保证国际化与测试通过**：
   - 保持 `src/i18n/zh-CN.js` 与 `src/i18n/en-US.js` 的 key 100% 一致。
   - 断言中英文格式化文案的测试需显式调用 `setI18nLanguage(...)` 并在 `t.after(...)` 中恢复，确保 Linux CI（`LANG=C.UTF-8`）稳定通过。
   - 样式优先使用主题与字号变量（如 `var(--fs-*)`），避免在视图样式中硬编码 `font-size: Npx`。
4. **界面改动附对比图**：涉及界面或样式调整时，请在 PR 中附带前后对比截图。

### 开源协议

向本仓库提交贡献即表示你同意将相关代码遵循 [GNU General Public License v3.0](LICENSE) 协议发布。
