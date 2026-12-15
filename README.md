# youshengpu

当前优先开发 Web 端，项目目录为 `D:\youshengpu`。启动：

```powershell
npm run dev
```

打开 http://127.0.0.1:5173/ 。本地开发会准备 `artifacts/private-samples/` 中已有的曲谱包，首次打开页面时校验并复制到 SQLite 曲库，原始下载文件保留。正式 `npm run build` 仍排除这些私有曲谱。

Web 端通过官方 `@sqlite.org/sqlite-wasm` 在独立 Worker 中运行 SQLite，使用 OPFS SAH Pool 持久化，逻辑数据库名为 `/youshengpu.sqlite3`。原始曲谱与版本元数据均存入数据库，目录提交在同一 SQLite 事务中完成；刷新与关闭浏览器后可重新打开。数据库属于当前站点及当前浏览器配置，不是项目目录下可直接查看的 `.db` 文件；清理网站数据会移除曲库。多个标签页通过 Web Locks 协调仓储流程及数据库操作，每次操作后关闭连接并释放 SAH 句柄；沿用原有文件位置，初始化失败保留文件。升级前的旧页面仍持有永久句柄时，需要刷新或关闭旧页面，再点击“重试”。现有 Windows 原生目录存储尚未迁移。

部署 Web 构建时需要 HTTPS（本地 localhost 可例外），并设置以下响应头；开发与预览服务已配置：

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Web 导入页支持本地 Guitar Pro / 有谱么 JSON 文件，以及粘贴有谱么单首链接导入。`npm run dev` 和 `npm run preview` 会同时启用同源来源服务，不依赖 Tauri 桌面应用。来源服务使用项目已有的 Chromium，通过正常曲谱页面响应获取数据；如果来源只提供预览，页面显示实际／总小节数，点击“打开来源登录窗口”，在独立窗口自行登录后回到网页点击“已登录，读取曲谱”。来源返回完整数据且校验通过后才写入当前浏览器的 SQLite 曲库。没有实现 Web 页面本身断网冷启动缓存。

来源登录保存在 `.cache/web-source-profile/`，与日常浏览器分开；账号信息不传入网页曲库、不写日志。浏览器可执行文件仍使用 `.cache/ms-playwright/` 中与锁定依赖对应的版本，临时文件在 `.cache/web-source-temp/`。没有新增 C 盘浏览器下载。单个来源会话最多等待 10 分钟，页面失联超过 60 秒释放浏览器；用户主动取消也会关闭自己这次的来源会话。当前只允许一个活动来源会话，不做整站抓取或自动处理登录验证。

当前来源服务供本机 Web 使用，API 仅接受环回访问和当前站点请求。部署为纯静态文件时，需要另外部署对应来源后端；云端多用户登录和远程控制来源浏览器尚未实现，不能将本机联调结果当作已部署的云端能力。

打开曲谱后，可在曲名旁直接点击“单页 / 双页”，收起侧栏后仍可切换。默认自动适配，阅读宽度充足时显示双页；窄窗保留单页并提示，避免缩小到无法读谱。谱页纵向连续排列，鼠标放在谱面内可向下滚动；手动滚动会暂停播放跟随，点击“回到播放处”恢复。右侧仍可设置自动单双页、谱面大小和手动翻页。

阅读时顶部使用单条曲名操作栏；跟随提示与返回按钮放在栏内，谱纸不再重复显示大曲名，给实际谱行留出更多高度。原谱曲名、调弦、速度与指法信息保留，谱面字号不因该布局调整而缩小。

点击阅读页“全屏阅读”进入应用内专注模式：隐藏主导航和非必要工具，保留曲名、播放时间、播放、返回、设置及退出入口。它不进入浏览器或系统全屏。设置可临时展开，桌面分栏、窄窗上下排列；跟谱／滚动的开始暂停、翻页和阅读方式仍在设置中可用。点击退出或按 Escape 恢复普通阅读；轮次选择弹窗优先处理 Escape。全屏与设置开关会取消拿琴倒数、暂停跟谱和自动滚动，保留位置，有声播放保持原状态。全屏中的返回暂停并回到“我的曲谱”，之后可用“返回曲谱”恢复会话。全屏不跨曲谱或刷新保存。

全屏专用验证：`npx playwright test tests/e2e/fullscreen-reader.spec.ts`；真实浏览器缩放验证：`node scripts/verify-fullscreen-zoom.mjs`（先运行 `npm run dev`，使用独立后台 Chromium，报告写入 `artifacts/fullscreen-reader/`）。正式构建会清空私有验证索引，依赖私有样本的 E2E 应在构建结束后执行 `node scripts/prepare-local-library.mjs --private`，不要与构建并行运行。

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

浏览器缩放保留打开中的谱面分行、分页和单双页结果：缩小会留下空白，放大后可在阅读区滚动查看完整谱行，不因浏览器改变 CSS 视口而重新铺满。真正改变窗口尺寸、开关侧栏及全屏布局时继续适配。浏览器缩放会暂停跟谱与自动滚动、取消准备倒数，有声播放保持原状态。`node scripts/verify-reader-browser-zoom.mjs` 专门验证这一区别，使用独立后台 Chromium 的真实标签页缩放，证据输出至 `artifacts/reader-browser-zoom/`。

和弦图采用有谱么参考图的紧凑细灰网格、黑点与红色正体名称。右侧“谱面大小”可直接输入百分比（回车或失焦应用，Escape 撤销），也可拖动滑块或使用滚轮，每次调节 1%，范围 75%—200%；键盘方向键、Home 和 End 也可使用。输入超出范围时限定在边界，空值恢复当前比例，小数按整数百分比取整。缩放保留原分行，缩小时保留空白、放大后可滚动查看，调节期间不显示“正在重新排版”。画面移动与阅读方式使用下拉菜单，优先向下展开，空间不足时调整方向保证选项可达。播放会话与音乐位置保留，Ctrl＋滚轮仍由浏览器处理。

可运行 `npx playwright test tests/e2e/chord-diagrams.spec.ts tests/e2e/score-scale-control.spec.ts` 验证和弦样式、拖动实时反馈、滚轮与键盘、播放连续性；`node scripts/verify-chord-diagrams.mjs` 使用独立无界面浏览器验证本机 27 首有谱么样本、1440 / 960 / 600px 基准窗口的五档真实浏览器缩放，以及独立的应用谱面缩放。结果写入 `artifacts/chord-style/`。

阅读页固定在窗口内，谱面和设置栏各自独立滚动，滚动侧栏或到达侧栏底部都不会带动整页。设置栏支持滚轮和聚焦后的 PageUp / PageDown；窄屏保留上下排列并分别滚动，收起设置后谱面使用完整可用高度。可运行 `npx playwright test tests/e2e/reader-scroll-blank.spec.ts` 检查滚动隔离，或 `node scripts/verify-reader-scroll.mjs` 检查真实浏览器缩放、单双页及侧栏开关。结果位于 `artifacts/sidebar-scroll/`。

## 曲谱导入导出

左侧“导入导出曲谱”保留本地文件与网站链接导入，并提供导出区域。可按曲名或歌手搜索、勾选曲谱，导出所选或全部可用曲谱；全选搜索结果只作用于当前匹配项，导出全部不受搜索影响。

- 原始曲谱文件：单首直接下载原文件，多首打包 ZIP，并附曲谱信息清单。GP 文件和有谱么 JSON 均保留原始字节；ZIP 请解压后用现有本地导入入口重新导入，不会自动恢复标签或练琴统计。
- PDF：单首直接下载，多首各生成独立 PDF 后打包 ZIP。固定 A4 竖版、12mm 页边距，整首按源谱书写顺序、完整谱行分页，保留六线谱、已有简谱、歌词和和弦图。PDF 使用约 300 DPI 的谱面图片，支持阅读和打印，不提供文字搜索或复制。

PDF 在浏览器本机生成，按需加载随包依赖，不上传曲谱，不启动播放器；可取消，离开页面取消未完成导出。任何一首失败均终止整次导出，并提示曲名，不下载缺少曲谱的结果。

```powershell
npx playwright test tests/e2e/score-export.spec.ts
node scripts/verify-score-export.mjs
```

后一命令依赖已有的 27 首本机私有验证样本及正在运行的开发服务，检查原始文件摘要、完整 PDF 打包、批量耗时、JS 堆采样，以及 1440/960/600px 基准窗口的五档真实浏览器缩放和连续切换。证据位于 `artifacts/export/`；原生安装包和安卓验证另行记录。

导出曲谱列表默认每页 10 首，可切换 20/50 首，支持前后页、首末页和页码跳转。翻页和搜索保留已选曲谱；“全选本页”只选当前页，“全选搜索结果”覆盖所有匹配页，“导出全部”不受分页与搜索限制。
