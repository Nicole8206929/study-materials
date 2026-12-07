# Nicole 的公开学习书架

网址：https://nicole8206929.github.io/study-materials/

书架向访客开放，首页可按学科浏览，也可直接搜索书名、原文件名、作者或常用别名。每本书提供最多 10 页图片试读，短篇资料按实际试读页数展示。书架主人展开书卡上的「本人原件」，即可用有权限的 GitHub 账号查看或下载完整文件。

已附学习版的书卡显示「本人原件与学习版」。展开后可下载原书、LaTeX 重排 PDF 和参考答案，也可在私有 GitHub 仓库预览重排。页面按书目 ID 从 `study-editions.json` 读取附件，并标注覆盖范围。

已附完整源码的书卡显示「本人PDF与源码」。展开后可分别下载 PDF 和源码 ZIP；「查看文件目录」提供分周文件、编写数据和保存核验记录。源码与 PDF 原件均保存在私有 GitHub 仓库，书架提供固定版本入口。

完整原件和包含原件的旧Git历史已迁移到私有仓库 `Nicole8206929/study-materials-originals`。本人点击卡片入口取回完整文件，沿用 GitHub 登录。静态网页不会凭前端变量伪造本人身份；访客即使得到同一个入口，也没有读取私有仓库的权限。完整合集已发布在私有 Release 归档中，附件 ID、大小和 SHA256 保持不变，下载不再依赖聊天附件。

## 按学科打开试读书架

同一本书只陈列一个版本。单行本已完整收入合集时，可用旧文件名找到合集，书卡简介会标明分册所在页码。GTM 合订本共 34 卷、14,513 页；展开「本人原件与学习版」即可查看或下载整本 PDF。它使用书架上传服务的本人登录，原件存放在私有存储，打开试读无需登录。

| 学科大类 | 分类选读 |
| --- | --- |
| [数学](https://nicole8206929.github.io/study-materials/?group=mathematics) | [大学数学](https://nicole8206929.github.io/study-materials/?cat=university-math)、[竞赛数学](https://nicole8206929.github.io/study-materials/?cat=competition-math) |
| [自然科学](https://nicole8206929.github.io/study-materials/?group=natural-sciences) | [高中物理竞赛](https://nicole8206929.github.io/study-materials/?cat=high-school-physics-competition)、[大学物理](https://nicole8206929.github.io/study-materials/?cat=university-physics) |
| [计算机](https://nicole8206929.github.io/study-materials/?group=computing) | [计算机科学](https://nicole8206929.github.io/study-materials/?cat=computer-science)、[人工智能](https://nicole8206929.github.io/study-materials/?cat=artificial-intelligence)、[信息学竞赛](https://nicole8206929.github.io/study-materials/?cat=informatics-competition) |
| [语言与心理](https://nicole8206929.github.io/study-materials/?group=humanities) | [英语](https://nicole8206929.github.io/study-materials/?cat=english)、[心理](https://nicole8206929.github.io/study-materials/?cat=psych) |
| [经济与管理](https://nicole8206929.github.io/study-materials/?group=business) | [经济](https://nicole8206929.github.io/study-materials/?cat=econ)、[金融](https://nicole8206929.github.io/study-materials/?cat=finance) |

书架默认按分类分段，每次显示 24 份，分段标题旁列出这一类的总数。搜索会查找当前筛选范围内的全部资料，包括尚未显示的书卡。输入学习版标题也能找到所属书目，在学习版较多的书卡里还可以按标题或覆盖范围查找附件。手机浏览器可将当前筛选结果存为书签。

## 上传并自动分类

普通 `upload.html?connect=github` 入口即可开始首次连接，不依赖私人链接片段。页面显示“连接 GitHub（首次）”或“GitHub 登录”，状态和重试提示位于按钮旁。旧文件核对记录不会覆盖上传启用、首次连接或登录返回的信息。

书架的“上传书籍（仅本人）”打开 `upload.html`。在原页分批选择文件、点“×”移除、多选分类和标签，再点“开始上传”。页面显示实际发送字节、重试和服务器校验；只有收齐并校验后才确认上传成功、进入云端整理。同一份资料会同时显示在勾选的各类别中，只建立一条书目。日常上传无需跳转 GitHub、Publish release 或保存草稿。

本人可在原网页点击 GitHub 登录。首次由本人在预填页面确认创建专用登录应用，只验证 GitHub 账号身份，不申请书籍仓库读写权限；接收服务核实固定账号 ID 后，浏览器保存受限上传会话。原私人启用链接继续作为备用。使用已有私有仓库工作流自动接收，不需要复制 PAT 或配置文件归档应用。访客不能上传、列出或读取接收文件。GitHub 密钥和令牌不下发浏览器，登录返回只携带短期、一次性且绑定本浏览器验证信息的回执。`upload-service.json` 控制接收服务地址和上线状态；它不包含凭据。旧 GitHub 手工交接仅由 `?legacyUpload=1` 显式启用，以兼容已有链接，不作为新资料的默认流程。

首次配置由助手代办，用户只在 GitHub 官方设备授权页确认一次 GitHub CLI 授权。助手配置仅限公开书架的可写部署密钥，将私钥密封到私有仓库 `PUBLIC_SHELF_SSH_KEY`，再运行启用检查；不把用户的 OAuth 令牌当作长期发布密钥。工作流仍兼容既有 `PUBLIC_SHELF_TOKEN`。说明在 `upload-setup.html`。未验证配置时 `upload-automation.json` 保持 `ready:false`，按钮禁用，不宣称自动入库已生效。本网站不接收令牌；不要把 GitHub 凭据放进 URL、聊天或公开仓库。

私有仓库的 GitHub Actions 在新批次发布后处理 PDF、EPUB、PPT 和 PPTX。PDF/EPUB 可分别入库；课件使用已有工具生成静态 PDF，含隐藏页和备注；PDF/课件可按文件名自然顺序使用 LaTeX 合订，不改写原文、不保留音视频。只把书目、最多 10 页 WebP 试读和不含原件地址的状态写入公开仓库。原件及自动处理的结果保留在私有 Release 中，不自动删除未来批次的原件。旧的 97 份物理批次继续使用其独立完成记录和既有清理规则。

上传页区分本地核对、分块传输、服务器校验、私有归档、云端整理、网站发布和已入库。后台每 30 分钟检查已完整上传的资料，接收文件不依赖手机保持网页；该短任务和转换使用既有 GitHub Actions 额度。GitHub 任务实查线上全部所选分类、小分类、标签和试读图片后才写 `ready`；前端把确认成功的批次移到最近成功记录，提供各所选分类的入口。重复内容不增加重复书目，保留已有分类、小分类和标签，再补上本次新选项。失败移出未完成列表，重新选择文件时复用已确认的内容；实际云端任务和状态未知的记录不因查询出错被误删。点“×”只移除本机记录，不删除私有原件。

新流程在服务器确认接收整批文件后才加入整理列表。分块回执和整批最终回执丢失时，先查询服务器，不直接重传或误报失败。旧手工上传中两条经实查确认失败的批次有独立失败回执，刷新后自动清理；不会将一般 404 或短暂网络错误当作上传失败。

云端归档和转换启动后可关闭手机，不需运行常驻 Codespaces、扩展或书签。手机传输期间系统仍可能暂停浏览器；接收服务保存已确认分块，重新选择原文件后可以补传缺失内容，不把保持亮屏设置说成后台传输保证。

### 补齐旧批次

原“手机本地核对并生成仅缺失文件补传包”仍在折叠区，携带 batch 的旧私人链接会自动展开。可累计选择最多 1000 份 PDF/PPT/PPTX、逐项移除、撤销移除和按文件夹追加；浏览器的单次选择限制仍由手机控制。手机按 SHA256 和准确大小去重，只将缺失原件打成 ZIP，不上传文件字节。旧批次目前已完成并转为只读私有归档。这个 ZIP 是本地核对产物，不是新自动入库的上传格式；新资料使用上方分类上传入口。

旧核对记录是 AES-GCM 加密快照，解密信息只在私人链接片段和本机已保存上下文。已合订记录明确显示历史归档，不把已清理原件说成仍在线。页面使用 256 KiB 分块读取和 Blob 文件片段，不把整个文件读入单个 ArrayBuffer。缺少记录不能当作零上传；读取失败可重试，主动取消保持取消。

核对/打包期间请求 Screen Wake Lock，后台释放、返回前台重试并刷新记录；离线时保留选择和结果，重新联网后重试。系统杀死网页后需重选文件，已上传附件不丢失。该工具不接管 GitHub 原生上传，不保证手机黑屏传输。旧书签/扩展源码仅保留审查，不作为当前上传方案。OPPO/vivo 真机尚未验证，不把 Chromium/Firefox 的模拟验收说成真机结果。

构建 `npm run build:checker` 后提交生成的 `assets/upload-checker.js`。`npm test` 检查新分类交接、失败与成功状态、重试、手机布局和原核对/打包流程。浏览器验收中的 GitHub 上传交接使用测试替身，不将其称为已实际登录手机并上传。

## 本地运行和检查

```bash
python3 -m http.server 8000
python3 scripts/check_public_shelf.py
npm ci
npx playwright install chromium firefox
npm test
```

只提交试读图片和公开书目信息，不要将原件、压缩包、令牌或环境文件放回公开仓库。CI会检查原件扩展名、目录中的下载路径及试读数量。

生成试读时使用私有原件仓库中的 `scripts/build_public_shelf.py`，在独立目录生成新的公开发布内容，再运行上述检查。不要将私有仓库的历史推送到此仓库。

书籍权利归原作者或出版方所有，根目录MIT许可仅覆盖自有代码，不代表第三方书籍授权。

分类列表由 `books.json` 的 `categories` 字段维护。空分类也会显示，选择后显示“暂未添加书籍”；其筛选网址可分享并在刷新后保留。新增书籍时使用对应分类 ID，无须再修改页面代码。

大学数学包含分析、代数、几何与拓扑、概率与统计、应用数学五个小分类，定义在 `subcategories`。上传时勾选大学数学后，可继续勾选多个小分类；小分类为选填。书目使用 `cats`、`subcats` 保存全部归属，同时保留 `cat`、`subcat` 作为第一项，兼容旧书目。各分类的数量和筛选按归属计算，全部资料始终按唯一书目计数。网址 `cat=university-math&subcat=analysis` 可保存筛选。

## 本人书架管理

在原书架点“管理书架”，复用本人上传时的 GitHub 登录。管理模式下，每张书卡提供“删除书籍”；确认后会从所有访客的书架隐藏，也可在“回收站”恢复。私有原件保留，访客仍只能查看有限试读页。删除和恢复均由服务验证本人会话，浏览器中的标记不能赋予管理权限。

### 固定书架陈列

`shelf-curation.json` 记录这次整理后移出陈列的书目。写有 `replacement` 的条目，会让旧书名或文件名搜到保留的书卡。原目录和有限试读仍供系统核对，私有原件保留原位置。如果要恢复某张书卡，移除其中对应书目 ID 的记录并重新发布。需要通过网页临时移出或恢复资料时，仍使用上面的「管理书架」和「回收站」。

### 分类与检索

跨学科资料可在多个入口找到，同一大类内按书目去重计数。大学数学分五个分支，微分几何归在「几何与拓扑」。标签分为「作者、机构与系列」「知识主题」「用途与版本」。搜索支持「高新雨／松松饼」「格里菲斯／Griffiths」等别名，以及含空格、下划线或连字符的原文件名。

旧统计、微分几何和人工智能链接继续有效。「计算机与人工智能」现显示为「计算机科学」，旧名称仍可检索。分类的 ID 同时用于上传与私有归档；调整分类时需同步验证选类、入库及公开筛选。
