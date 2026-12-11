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

打开曲谱后，可在曲名旁直接点击“单页 / 双页”，收起侧栏后仍可切换。默认自动适配，阅读宽度充足时显示双页；窄窗保留单页并提示，避免缩小到无法读谱。谱页纵向连续排列，鼠标放在谱面内可向下滚动；手动滚动会暂停播放跟随，点击“回到播放处”恢复。右侧仍可设置自动单双页、谱面大小和手动翻页。

阅读时顶部使用单条曲名操作栏；跟随提示与返回按钮放在栏内，谱纸不再重复显示大曲名，给实际谱行留出更多高度。原谱曲名、调弦、速度与指法信息保留，谱面字号不因该布局调整而缩小。

谱行和页组按实际内容高度连续排列，取消为凑整屏而补出的页底空白。双页中间保留 20px 间隙与浅竖线，左右页框及首行六线谱对齐；最后只剩一页时仍与左列对齐。左右内容长度不同时，下一组从较高一页的末尾接续。

```powershell
npm run typecheck
npm test
npm run test:coverage
npx playwright test tests/e2e/web-practice.spec.ts
npm run build
```

测试运行需要临时目录时，按项目约定在当前子进程设置 `TEMP` 和 `TMP` 到 `D:\youshengpu\.cache\tmp`，避免原生工具链路径测试被 C 盘临时目录影响。浏览器测试使用项目 `.cache/ms-playwright`，测试截图与日志输出到 `artifacts/`。

开发服务运行且本机私有曲谱已准备时，可执行 `node scripts/verify-web-reader.mjs`。该脚本使用独立无界面 Chromium，通过 `chrome.tabs.setZoom` 连续检查桌面和窄窗的 80%、100%、125%、150%、200% 真实浏览器缩放，核对实际视口与 DPR、完整小节、滚动区、按钮和播放栏。它不连接用户浏览器，结果写入 `artifacts/reader-real-zoom.json`。

和弦图采用有谱么参考图的紧凑细灰网格、黑点与红色正体名称。右侧“谱面大小”可拖动滑块或使用滚轮，每次调节 1%，范围 75%—200%；键盘方向键、Home 和 End 也可使用。拖动时即时缩放现有谱面，松手或停止滚轮 150ms 后统一整理分行与分页，调节期间不显示“正在重新排版”。播放会话与音乐位置保留，Ctrl＋滚轮仍由浏览器处理。

可运行 `npx playwright test tests/e2e/chord-diagrams.spec.ts tests/e2e/score-scale-control.spec.ts` 验证和弦样式、拖动实时反馈、滚轮与键盘、播放连续性；`node scripts/verify-chord-diagrams.mjs` 使用独立无界面浏览器验证本机 27 首有谱么样本、1440 / 960 / 600px 基准窗口的五档真实浏览器缩放，以及独立的应用谱面缩放。结果写入 `artifacts/chord-style/`。

阅读页固定在窗口内，谱面和设置栏各自独立滚动，滚动侧栏或到达侧栏底部都不会带动整页。设置栏支持滚轮和聚焦后的 PageUp / PageDown；窄屏保留上下排列并分别滚动，收起设置后谱面使用完整可用高度。可运行 `npx playwright test tests/e2e/reader-scroll-blank.spec.ts` 检查滚动隔离，或 `node scripts/verify-reader-scroll.mjs` 检查真实浏览器缩放、单双页及侧栏开关。结果位于 `artifacts/sidebar-scroll/`。
