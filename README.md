# youshengpu

当前优先开发 Web 端，项目目录为 `D:\youshengpu`。启动：

```powershell
npm run dev
```

打开 http://127.0.0.1:5173/ 。本地开发会准备 `artifacts/private-samples/` 中已有的曲谱包，首次打开页面时校验并复制到 SQLite 曲库，原始下载文件保留。正式 `npm run build` 仍排除这些私有曲谱。

Web 端通过官方 `@sqlite.org/sqlite-wasm` 在独立 Worker 中运行 SQLite，使用 OPFS SAH Pool 持久化，逻辑数据库名为 `/youshengpu.sqlite3`。原始曲谱与版本元数据均存入数据库，目录提交在同一 SQLite 事务中完成；刷新与关闭浏览器后可重新打开。数据库属于当前站点及当前浏览器配置，不是项目目录下可直接查看的 `.db` 文件；清理网站数据会移除曲库。不要同时在多个标签页打开该本地库。现有 Windows 原生目录存储尚未迁移。

部署 Web 构建时需要 HTTPS（本地 localhost 可例外），并设置以下响应头；开发与预览服务已配置：

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

目前 Web 端支持导入本地 Guitar Pro / 有谱么 JSON 文件。有谱么链接自动抓取仍依赖桌面来源窗口；没有实现 Web 页面本身断网冷启动缓存。

```powershell
npm run typecheck
npm test
npm run test:coverage
npx playwright test tests/e2e/web-practice.spec.ts
npm run build
```

测试运行需要临时目录时，按项目约定在当前子进程设置 `TEMP` 和 `TMP` 到 `D:\youshengpu\.cache\tmp`，避免原生工具链路径测试被 C 盘临时目录影响。浏览器测试使用项目 `.cache/ms-playwright`，测试截图与日志输出到 `artifacts/`。
