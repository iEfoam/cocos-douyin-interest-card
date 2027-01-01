# Cocos Creator 3.8 · 抖音兴趣卡导出插件

把一个以 Canvas 为入口的 2D 游戏场景导出到抖音工坊的**全屏沉浸式卡面**和**完整落地页**。适合主要靠点击操作的游戏。插件读取已保存的场景、Prefab 和脚本，在目标模板中生成 Canvas 2D 运行代码，在支持 WebGL 的宿主上自动尝试精灵批绘，仅覆盖部分 Creator 功能。建议先用代表性关卡检查兼容性。

[安装方法](#安装) · [公开发行版本](https://github.com/iEfoam/cocos-douyin-interest-card/releases) · [首次接入](#第一次接入)

## 0.9.0 接入指南

按需启用。升级前保留游戏适配器和配置，检查模板双端 `src/network.ts` 的官方 SDK 导出。插件复用模板的 `getCloudDatabase`，卡面传入 taro，完整页沿用模板默认宿主。遇到不认识的导出形式请先人工核对，禁止直接替换模板。未开启云能力时保留本地存档，不注入云入口。

在游戏 `card-export.json` 顶层增加以下配置即可导出带公开名片能力的版本。开关不会替玩家同意授权。需先完成目标作品的云环境、权限和索引设置。

```json
{
  "sdk": {
    "login": true, "cloud": true, "ranking": true, "profile": true,
    "rankLimit": 20, "rankPageLimit": 20, "profilePromptLimit": 0
  }
}
```

### 用户资料和排行榜

下面的 cloud 指 `sys.interestCard.cloud`，仅在导出运行时可用。原生 Creator 项目应在平台适配层判断能力。

| 调用 | 行为 |
| --- | --- |
| `await cloud.load()` | 返回私有记录 owner、快照和会话 token。owner 只用于本人校验，不展示、不记录到日志 |
| `cloud.user` | 加载后返回本人标识和已同意展示的资料，未加载时为空。隐藏或切换会话后重新读取 |
| `cloud.canManage`、`cloud.openProfile(owner, false, refresh)` | 完整页名片入口。玩家主动点击确认才调用 getUserProfile，支持取消、更新和恢复匿名。refresh 用于重载榜单 |
| `cloud.bindProfile(row, label, sprite)` | 绑定现有 Label 和带占位图的 Sprite。长昵称省略，头像圆形裁切，缺少资料或图片加载失败时使用占位图。翻页和回收时重新绑定，可传空行清除 |
| `await cloud.submit(score, token)` | 返回个人最高分。计分由游戏决定，例如累计星数或已通关数。使用最近一次加载或写入返回的 token |
| `await cloud.page(1)` | 返回 page、rows、hasMore。每行含 rank、score、mine，可选 nickname、avatar。页码从 1 开始。旧版 leaders() 保持 score、mine 契约 |
| `await cloud.myRank()` | 返回 row 和 complete。空行且 complete 为 false 表示查询未覆盖全部数据，不能显示为未上榜 |

profile 默认关闭，依赖 ranking。启用时应在完整页提供可重复打开的名片入口。第二个参数为 true 时仅展示提示，每个本机账号受 profilePromptLimit 限制，默认 0，可设 0 至 2。profileTimeoutMs 为资料授权等待毫秒数，默认 90000，范围 1 至 2147483647。界面文案由 policy.copy 下的 profile 系列字段控制。关闭开关不会删除已经公开的资料，停用前先处理撤回。

rankLimit 和 rankPageLimit 各自默认 20，范围 1 至 100。前者是每页条数，后者限制单次扫描页数。按分数降序、匿名玩家键升序排列，重复玩家只算最高分。同分使用顺序名次。达到上限或宿主不支持 skip 时 hasMore 可为 null。数据变化可能改变分页，榜单不作为高价值发奖依据。

### 云存档同步与错误处理

自动同步和手动 load/save 选择一种写入方式。游戏自己验证版本、道具和关卡规则，避免同时运行原项目和插件的写入队列。

1. 在账号可用后调用 `await cloud.sync.start({onChange, onError, merge})`，回调均可选。首次无云档返回 null。onChange 接收恢复或写入后的快照。冷启动无法识别账号时继续使用原本机存档，联网后重新 start，不自动认领匿名进度。
2. 在进度变化时调用 `await cloud.sync.save(snapshot)`。只提交完整、可 JSON 序列化的非空快照。先写入按端、应用、环境和账号隔离的本机队列，再合并连续更新。写入失败检查 pending 和本机存储，不要清空原存档。
3. 在支持网络监听的宿主上，恢复联网时自动尝试补传。返回前台重新识别账号。也可调用 `await cloud.sync.flush()`。版本冲突默认拒绝覆盖，保留待写内容。merge(local, remote) 返回游戏校验后的快照，返回 null 保留冲突。不要合并发奖次数或相加货币。
4. 捕获异常后用 `sys.interestCard.describe(error)` 获取 code、message 和 retryable。登录、环境绑定、权限、取消、会话变更、冲突、存储、无效数据、功能关闭、超时及网络错误分别处理。仅网络和超时标记可重试。向玩家展示 message，不展示宿主原始错误或账号信息。

### 工坊命令

在游戏根目录执行，先设置 INTEREST_CARD_CLI_JS 为官方 CLI 的 Node 入口绝对路径，创建和上传还需设置实际调用方 INTEREST_CARD_AGENT 与 INTEREST_CARD_MODEL。以下为独立命令，按需逐条执行。创建会产生新作品，push 会写入开发版。仅在获得相应授权后调用。插件不会自动提审、发布或创建数据库。

```sh
PLUGIN=extensions/douyin-interest-card
node "$PLUGIN/main.cjs" workshop create "作品名"
node "$PLUGIN/main.cjs" workshop status
node "$PLUGIN/main.cjs" workshop push "版本说明"
node "$PLUGIN/main.cjs" workshop verify
node "$PLUGIN/main.cjs" workshop verify full
node "$PLUGIN/main.cjs" workshop preview "$PWD/preview.png"
```

已有作品跳过 create。新建后核对返回的项目 ID 和状态，用官方 CLI 拉取模板并绑定，完成素材转存和本地 export 后才能 push。名称和说明限 1 至 20 个字符。检查登录态、工坊 ID、导出摘要和变更列表，拒绝额外文件、未完成提交和冲突。仅自动识别已按原清单归档的旧卡面协议删除。状态不明时先核对工坊，避免重复创建或上传。检查通过后再取码，指定新 PNG 绝对路径，默认个人作品场景且关闭调试控制台。返回图片位置与过期时间，不打印二维码载荷。

## 0.8.2 全屏布局与宿主配乐

使用本版安装包或源码安装后重新导出。已安装的项目不会自动更新。保留项目专用的适配器和配置，先检查本地差异。

- 保留原游戏布局和字号，禁止为宿主导航、手势区、互动栏和入口额外缩放或移动控件。更新插件时检查游戏自定义适配中是否还有重复扣减。原版布局可通过 view.getVisibleSize() 读取按设计单位换算的可见尺寸，通过 canvas-resize 事件重排，并用 UITransform.getBoundingBox() 读取父节点局部边界。固定坐标的场景不会自动重新分配长屏留白。
- 以用户确认的原版同尺寸截图为准，在长短屏逐项核对标题、目标、棋盘、提示、操作栏和热区。保留原有分组、视觉偏移、提示分行和计数格式。只改变宿主遮挡时，这些坐标应保持不变。首页、关卡、弹窗的入口与热区共用同一屏幕锚点。若遮挡导致无法操作，记录冲突，避免擅自改动游戏布局。
- 完整页的两层画布覆盖整个视口。根容器常驻 CustomNavSpace，仅加载和重试提示参与导航避让。游戏画布独立铺满，顶部和底部均不增加内距。检查结果中 `landingBackground: cover` 表示识别到可裁切的静态背景。返回 `color` 时以主题色铺底，请检查首个节点的条件，复杂背景需项目适配。导航文字依主题色估算，图片顶部明暗不同时在配置顶层设置 `navigationBarTextStyle` 为 `white` 或 `black`。
- 沉浸式导出保留 Feed 现有策略，未设置切页行为时默认 `continue`，只续播宿主正在播放的配乐。需要暂停时设置顶层 `bgmConfig.landing_behavior` 为 `pause`。可选的 `auto_play` 为布尔值，`bgm_ducking_volume` 为 0 到 1 的数值，未指定的字段沿用模板。检查结果中的 `bgmConfig` 是最终合并值。
- 两端忽略循环 AudioSource 的 play 请求和 URL 与宿主配乐完全相同的短音效请求。保留普通动作音效。原游戏如有独立播放器、章节切曲或自绘音乐开关，须在兴趣卡适配层停用重复入口，交由宿主管理配乐。引擎独立管理音乐的模板需要单独适配。
- 真机分别检查长短屏的导航背后、四角、操作区和弹窗。让音乐播放到中段后进入完整页，暂停宿主音乐确认没有残留配乐，确认短音效可单独播放。切后台再返回并反复切关，核对音乐没有重新叠加。

## 0.8.0 可选平台能力

在游戏根的 card-export.json 顶层设置 sdk，默认值见 [SDK 配置](host/sdk.json)。未配置时新增能力全部关闭，原有沉浸式入口和本机存档保留。下例启用登录、云快照、榜单、菜单分享和挑战路径，不生成分享按钮。

```json
{
  "sdk": {
    "login": true, "cloud": true, "ranking": true,
    "share": true, "challenge": true, "shareButton": false,
    "vibration": true, "logs": true
  }
}
```

导出后的游戏脚本可从 cc 的 sys.interestCard 取实例，宿主可从 session.sdk 取同一实例。原生 Creator 没有该扩展，请在游戏平台适配层用可选类型判断。开关控制能力，不会自动发起登录、上传进度、弹窗、分享或发奖。未授权时保留本机游戏路径。布尔配置仅接受 true 或 false。timeoutMs 默认为 8000 正整数毫秒，用于单次异步请求。

| 开关 | 调用及边界 |
|---|---|
| login | await sdk.login() 静默登录，返回布尔值，不导出登录凭证。 |
| cloud | 依赖 login 和绑定好的沉浸式双端。用 sdk.cloud.load() 读取，首次自动建立私人记录。写入和冲突处理见下文。 |
| ranking | 依赖 cloud。await sdk.cloud.submit(score, token) 提交非负安全整数最高分，await sdk.cloud.leaders() 读取降序列表，仅返回 score、mine。rankLimit 为 1 到 100，默认 20。 |
| share | 落地页注册 useShareAppMessage，菜单分享回列表。独立开启 shareButton 才会生成可见原生按钮，shareLabel 默认“分享给好友”。如自备原生分享按钮，保持 shareButton 关闭。 |
| challenge | 依赖 share。用 sdk.setLevel(正整数) 设置当前关号。仅用户点击原生分享按钮时附带关号。接收方读取 sdk.incoming 后必须校验解锁状态、关卡范围和续局，不能直接结算。 |
| favorite、follow | 在落地页用户点击时调用 await sdk.request('favorite') 或 await sdk.request('follow')，返回 ok 与 result 或错误码。先用 sdk.supported 检查能力。 |
| vibration、logs | 调用 sdk.vibrate() 或 sdk.log(event, fields)，请勿传入标识、登录凭证或存档。 |
| rewarded | 需配置本作品获准的 adUnitId。在落地页用户操作中调用 await sdk.rewarded()，仅明确完整播放返回 true。游戏负责校验和幂等发奖。 |
| subscribe | templateIds 必须包含 1 至 3 个不同的有效模板 ID。仅在落地页用户点击时调用 await sdk.request('subscribe')。ok 只表示接口调用成功，另查 result 中每个模板的授权结果。 |

### 发布前检查云环境

启用了云功能的项目，请在提审或发布前确认生产库已单独绑定，并核对应用身份、集合权限和数据隔离。开发版能读写开发库，不能证明生产库可用。请勿把开发环境 ID 填入生产配置。运行时按宿主渠道选库，缺少正式绑定时不会降级访问开发库。代码发布不会迁移测试数据。

### 云端接入和回退

沿用工坊 cloud-database 清单版本 1。card_progress 仅创建者读写，保留匿名 player、revision、完整 JSON 快照 snapshot，按授权增加可选 nickname 和 avatar。card_scores 公开读、创建者写，含匿名 player、最高 score 和经同意的展示资料，撤回时清空展示字段。榜单新增 score 降序与 player 升序的复合索引及 player 查询索引，保留已有索引，拒绝同名冲突。只导出声明，不执行远端数据迁移。升级前核对存量集合归属、权限与历史数据，开发库先验证，正式库独立验收。回退时恢复旧插件和配置，保留原数据与索引。

游戏在需要读取进度时调用 await sdk.cloud.load()，取得 {snapshot, token}。首次 snapshot 为 null。游戏应先按自身版本和规则验证快照，再决定是否应用。每次写入调用 await sdk.cloud.save(snapshot, token)，使用返回的新 token。快照应是可 JSON 序列化且非空的完整进度，令牌仅在当前会话有效。切换账号、恢复前台或发生冲突后重新加载，不盲目覆盖。两端通过同一私有集合交接进度，保持本机存储隔离。跨设备并发首次创建与高价值成绩需要业务服务端做唯一性及可信校验，客户端榜单仅供展示。

本地测试运行 node test/sdk.mjs，另用文末的双端导出测试核验开关、权限冲突和无新增界面。用户授权、广告投放资格、订阅模板、真实分享和跨设备回读须另做真机验证。

## 0.7.0 沉浸式导出

- 新建配置和未指定 cardMode 的项目默认按 `immersive` 导出。已有普通卡首次使用新版前，确认是否升级。需要保留旧形态时，在 card-export.json 顶层明确设置 `"cardMode": "classic"`。已是沉浸式的模板不能只切换首页回退。
- 支持开放域 post 动态自定义模板。核对 config/card-routing.json、feed/feed-card.json 和 SDK 提供的 useCardSafeArea、resolveNavigateMiniProgramEnvType、原生 Button 与 APP_ID。完整页和卡面 ID 必须不同，ContentInfoList 中唯一的目标须为 pages/index/index 并带本作品真实的 HTTPS 分享链接。导出沿用目标模板身份和链接，不会创建工坊项目。
- 主题色优先取顶层 primaryColor，未配置则沿用模板 PrimaryColor，再缺省用白色。格式为 #RRGGBB。配乐沿用模板 BgMusicUrl 或顶层 bgMusicUrl 指定的已授权 HTTPS 地址。缺失时补齐本游戏配置，不复用其他作品资源。
- 导出写入 CardRenderMode 数字 1 和沉浸式 schema，移除普通卡专用背景、推荐文案、旧入口，保留并校验 BgmConfig。未编辑的旧 schema 归档在模板 .tmp/creator-card/ 下。若发现旧校验器或冲突，先核对模板版本和本地修改。
- 同视口下两端采用相同设计比例。SDK 遮挡信息只用于定位原生入口，允许覆盖游戏。默认以主题色铺底。首个子节点为居中、无交互、无子节点和脚本、覆盖设计尺寸的纯 Sprite 时，自动等比铺满底图，超出部分裁切。复杂场景可自行适配背景。卡面仅提供一个「进入完整游戏」原生入口，跳转环境由 SDK 解析，固定热区内播放一次入场和按压反馈。完整页不重复添加入口。
- policy.immersive 可逐项覆盖。gap 为入口的最小水平边距，默认 6。buttonBottomGap 为按钮底边距作品首行可见文字的距离，默认 8。captionTextInset 为 post 模板文案区上沿到首行文字的留白，默认 28。三项单位均为逻辑像素，须为非负有限数。已测到文字上沿时将留白设为 0。缺少文案区域时以安全区下沿估算，不叠加留白。buttonWidth 和 buttonHeight 默认 156、44，按逻辑像素计，宽至少 144 且不小于高，高至少 40，须适合最小目标屏幕。label 默认为「进入完整游戏」，允许 2 至 6 个非空白字符。motion、coverBackground 默认均为 true，可分别关闭入场动画和自动背景铺满。SDK 未给出有效安全区时暂不定位按钮。检查真机按钮有无被互动栏遮住、能否进入本游戏及返回。
- 两端包含 WebGL 抗锯齿与缩图多点采样，支持时开启 Canvas 2D 高质量平滑。检查真实后端和设备像素比，尤其是小图标、动画与失去 WebGL 上下文后的画面。仅更新插件不会改写已导出的作品，需重新导出。

## 从早期版本升级

1. 保存原工程的 card-export.json，提交或保存模板手工修改。按下方安装方式完整替换插件，重启 Creator，确认扩展版本为 0.9.0。
2. 旧配置未写 cardMode 时也会使用沉浸式。保留普通卡请在导出前设为 classic。检查模板身份、目标链接和音乐，再执行「检查兼容性」及「导出到本地工坊模板」。
3. 检查卡面只出现一个进入完整游戏按钮。用真机验证导航栏、互动栏、底部文案、跳转环境和返回状态。已有模板若自行注入入口，先去重再导出。

### 0.5.x 用户附加检查

- 更新整个插件目录并重启 Creator。保留原工程配置，重新检查兼容性并导出。自定义模板需同步卡面和落地页的画布、会话及运行时代码，单独更新脚本无法启用新图层。
- 导出时移除 FPS 浮层的环境变量已更名为 `INTEREST_CARD_DIAGNOSTICS=0`。请更新原有构建脚本，旧变量不再生效。未设置时卡面默认显示读数。
- 在卡面进入落地页、窗口变化和返回前台后检查画布尺寸及触点。画布尚未就绪时按 `host/policy.json` 的 `queryDelay`（默认 250 毫秒）和 `queryTries`（默认 12）有限重试。请分别测试 WebGL 可用和不可用的设备。

## 安装和导出前请看

- **版本和范围**　支持 Creator 3.8.x，开发与模拟验证使用 3.8.8。多场景切换、3D、物理、骨骼、任意 Shader、分包动态加载等需自行适配。静态检查通过后，仍要用手机测试点击、字体、存档和前后台切换。
- **准备两个不同目录**　插件装在原 Creator 工程。导出目标是该游戏已绑定的独立工坊模板。每个游戏使用自己的 projectId、模板、UUID 和版本基线，避免素材、存档或版本串用。
- **先保存再导出**　插件从磁盘读取。导出会写入目标模板的两端首页和运行模块。先提交或保存手工修改，遇到冲突按文件名核对差异，不要直接删除清单或锁文件。
- **网络和隐私**　离线安装、初始化和兼容性检查不上传资源。执行 `transfer` 将通过指定的官方 CLI 向目标卡上传图片、音效。请确认上传权限和素材授权，勿将登录信息、预览码、转存回执、私有路径或实际 `card-export.json` 提交到公开仓库。
- **交付边界**　插件只导出本地模板，推送、真机预览、提审和发布各自独立。卡面默认在右下角显示 FPS。公开投放前请决定是否关闭或从导出中移除诊断界面。
- **输入和进度**　卡面接收宿主确认的点击，依赖滑动的游戏需要准备点击替代操作。落地页支持单指触摸。双端本地存档隔离，跨入口同步可用可选的云快照，游戏负责验证和应用。

## 安装

选一种方式即可。公开仓库无需 GitHub 登录。安装前核对下载来源，Release 附件提供 SHA-256 校验值。

下载后可在 ZIP 所在目录核对文件。macOS 使用 `shasum -a 256 douyin-interest-card-v0.9.0.zip`，Linux 使用 `sha256sum douyin-interest-card-v0.9.0.zip`，Windows PowerShell 使用 `Get-FileHash .\douyin-interest-card-v0.9.0.zip -Algorithm SHA256`。请与同一版本附件 `SHA256SUMS.txt` 的摘要比对，一致后再安装。

### 方法一 · 解压安装

1. 使用与目标版本一致的专用 ZIP，解压得到 `douyin-interest-card` 文件夹。把整个文件夹放进原工程的 `extensions/`，没有该目录时先创建。GitHub 自动生成的 Source code 压缩包外层目录带版本号，使用时先改名。
2. 核对目录结构，避免多套一层。

```text
你的游戏/
├── assets/
├── package.json
└── extensions/
    └── douyin-interest-card/
        ├── package.json
        ├── main.cjs
        ├── host/
        ├── lib/
        └── runtime/
```

3. 用 Creator 打开原工程，在扩展管理器中确认该项目扩展已启用。看到「抖音兴趣卡」菜单后进入首次接入步骤。

### 方法二 · 命令安装

适合已安装 Node.js 的用户，建议 Node.js 20 或更新版本。在解压后的 `douyin-interest-card` 文件夹里打开终端，传入游戏根目录。

```sh
# macOS / Linux
node install.cjs "/path/to/MyGame"
```

```powershell
# Windows PowerShell
node .\install.cjs "D:\Games\MyGame"
```

安装脚本只复制运行文件和说明，不修改游戏的 package.json，不安装 npm 依赖。安装目标已存在或 extensions 是链接时会停止。随后回到 Creator 启用扩展。

### 方法三 · Git Subtree

适合需要持续同步的团队。以下命令演示旧版 v0.8.0，不含上述全屏和配乐修复。使用新版前确认远端已经发布对应标签。要求本机有 Git Subtree，游戏在 Git 仓库中，工作区干净，目标目录不存在。在**游戏仓库根目录**执行，命令会在当前分支创建本地提交。团队成员拉取游戏后即可使用插件。

```sh
git subtree add --prefix=extensions/douyin-interest-card https://github.com/iEfoam/cocos-douyin-interest-card.git v0.8.0 --squash
```

### 升级与回退

- ZIP 或脚本安装的用户先停用扩展并保存项目专用修改，把旧目录移出 extensions，再安装新版。不混用两种安装方式。
- Subtree 用户查看[版本列表](https://github.com/iEfoam/cocos-douyin-interest-card/tags)，把下面的标签换成目标版本。需要回退时选择上次验证过的标签。保留每次 Subtree 合并记录。
- 重新加载扩展并复测两个入口。切换插件不会恢复已写入的模板，不会重置构建号。工坊模板应单独做版本管理。

```sh
git subtree pull --prefix=extensions/douyin-interest-card https://github.com/iEfoam/cocos-douyin-interest-card.git v0.8.0 --squash
node -p "require('./extensions/douyin-interest-card/package.json').version"
```

## 第一次接入

1. 确认 `extensions/douyin-interest-card/package.json` 存在。重新打开原工程，在扩展管理器中启用项目扩展。
2. 保存场景。用「抖音兴趣卡 → 初始化配置」生成项目根的 `card-export.json`。如果已有文件，插件会拒绝覆盖。多个场景时从控制台列出的路径选一个填入 scene。
3. 「抖音兴趣卡 → 检查兼容性」列出脚本、媒体和哈希。未绑定工坊也可先检查场景。遇到错误按节点名或脚本路径修正后再运行。检查不会上传、写模板或取构建号。
4. 为该游戏准备独立、已绑定的官方游戏模板。填写配置中的 projectId、template、baseline。目标模板必须含 `.dycard/project.json`、`.dycard/manifest.json`、双端 `pages/index/index` 路由和 `src/components/custom-nav-space.tsx`。请勿把不同游戏指向同一张卡。
5. 有图片或音效时先检查媒体清单。通过下方独立的 transfer 命令完成转存，或填写已有回执。无媒体可跳过。
6. 「抖音兴趣卡 → 导出到本地工坊模板」。查看控制台输出的路径、版本和文件数量。工坊中的封面、跳转、音乐、文案、合规信息、预览、同步和发布另行处理。导出本身只写本地模板。

## 项目配置

```json
{
  "scene": "assets/Scenes/Main.scene",
  "canvas": "Canvas",
  "title": "示例游戏",
  "cardMode": "immersive",
  "projectId": "",
  "template": "",
  "baseline": "1.0.0",
  "transferIntervalMs": 1250,
  "media": {},
  "policy": {}
}
```

- canvas 可以留空，场景中有多个 Canvas 时填写唯一节点名。根节点按设计尺寸等比居中，信息流仅接收点击。依赖滑动的游戏应另做点击操作。落地页支持单指触摸。两个入口按项目 UUID 和页面隔离本机存档。
- template 是绑定工坊模板的绝对路径或相对项目根的路径。本机路径及私有回执不要提交到公共仓库。projectId 须与模板一致。
- baseline 填该游戏现有构建和历史上传的最高版本。全新游戏才可用示例基线。菜单与 CLI 共用项目 UUID、持久流水账本和模板回执，每次实际导出取新号。默认账本在用户目录的 `.local/share/codex-game-builds` 下，迁移机器时核对历史版本。
- policy 可覆盖 [宿主默认值](host/policy.json)。除 fpsDisplay 等另有范围的显示选项外，顶层数值必须为正数，画布像素、边长、查询次数和音效并发须为整数。maxDelta 单位秒，其余延迟单位毫秒。fps 控制画布帧回调和定时器的目标频率。font 和 copy 下的文案须非空。
- transferIntervalMs 是每次批量转存内两项之间的正整数毫秒间隔。media 可按相对工程路径填写已有回执，每项含 id、hash、url。hash 为源文件 SHA-256，HTTPS URL 路径须含完整卡 ID。手工记录优先，过期时先移除并重新转存。

## 命令行

从游戏根目录运行。建议 Node 20 或以上，CREATOR_TS 指向本机 Creator 自带的 TypeScript 模块目录。编辑器会自动查找。无需向游戏安装 npm 依赖。

```sh
# 以下使用 Bash。先按本机实际路径设置 CREATOR_TS 和 INTEREST_CARD_CLI_JS。
PLUGIN=extensions/douyin-interest-card
node "$PLUGIN/main.cjs" init
node "$PLUGIN/main.cjs" check
# 仅在确认素材和目标后运行。该命令会通过指定的官方 CLI 向目标卡上传素材。
node "$PLUGIN/main.cjs" transfer "$INTEREST_CARD_CLI_JS"
node "$PLUGIN/main.cjs" export
```

transfer 后面的参数是 Node 加载官方 CLI 所需的参数，入口脚本用绝对路径。转存只处理清单内的受支持原图和短音效。逐个校验并保存回执到模板的 `.tmp/creator-card/`。重复执行会跳过已有有效回执。无自动重试，返回不确定时先查工坊记录。不会推送代码。

导出写入 `src/` 和 `opencard/src/` 下的首页和 cardgame 模块。写前校验官方清单或上次导出哈希，保护手改文件，拒绝链接和错误卡 ID。写后回读，记录保存在模板 `.tmp/creator-card/export.json`。遇到冲突先保留改动、人工合并，或换同卡干净模板。异常退出遗留 export.lock 时，先确认没有活跃导出并核对文件再处理。

## FPS 显示

### WebGL 精灵批绘

卡面和落地页首帧挂载透明 WebGL 画布。宿主提供同尺寸独立节点时，对前景最下方连续的精灵优先尝试 WebGL 1。背景和文字、界面、事件仍沿用 Canvas 2D。展开卡面 FPS 查看当前帧的 `WebGL` 或 `2D`。已安装的旧包需重新导出模板后才有新后端。

- `runtime/webgl.mjs` 使用 RGBA / RGBA / UNSIGNED_BYTE、预乘透明度、线性过滤和原分辨率。只合并相邻同纹理精灵，不重新排序。无变化时保留上一帧，退出对应分层时清空，释放不再使用的纹理。
- 需要透明、抗锯齿、高精度片元着色和保留绘图缓冲。设备无法提供或编译、上传失败时回到 2D。文字、矢量、复杂裁剪等不兼容内容整段交还原画布。收到上下文恢复事件时重建批绘资源。
- 自定义宿主要确保所选路径之前的内容已经绘制在下层，所有输入仍交给顶部 2D 画布。缺少 WebGL 节点时保持原画布路径。增加的同尺寸缓冲和图集会占用显存，真机要复核叠放、首屏、丢失恢复、温升与内存。
- `test/smoke.cjs --metal` 在支持 Apple Metal 的 Chrome 中验证 WebGL 批绘、半透明叠放和回退清屏。常规测试仍支持无 GPU 环境。

展开面板按采样窗口显示回调间隔 P95、P99，首次采样没有间隔时显示短横线。扫描峰值包含状态比较和区域合并，绘制峰值包含画布命令提交，单位为毫秒。两项峰值可能来自不同帧。变化节点数包括出现、消失、越过其他节点和视觉参数改变的节点，多画布按提交累加。隐藏诊断后不再逐帧计时。

动态场景复用本次扫描的纹理查询结果。插入、删除时保留其余节点的相对顺序，换序时按旧位置和新位置重画交叠内容。自定义渲染器的 `keep(sp,frame,row)` 可以返回本帧纹理，`sprite(sp,x,y,w,h,row)` 通过 `row?.source` 获取。无扫描的离屏绘制仍需自行查图。

默认在卡面右下角常驻一行浅色读数。点一下展开诊断，再点一次收起。静态场景休眠时的 **0 FPS 表示游戏已经停止请求帧**。持续运行的 update、动画或定时任务仍可能产生帧。读数反映游戏回调频率，无法直接判断屏幕实际呈现、温度或电量。

在游戏根目录的 `card-export.json` 里合并下面的 `policy`，已有设置请保留。只需填写要覆盖的字段。

```json
{
  "policy": {
    "fpsDisplay": {
      "visible": true,
      "position": "bottom-right",
      "offsetX": 7,
      "offsetY": 6,
      "fontSize": 10,
      "color": "#425f59",
      "backgroundColor": "#ffffff",
      "opacity": 0.68
    }
  }
}
```

- `visible` 为布尔值。`position` 支持 `bottom-right`、`bottom-left`、`top-right` 和 `top-left`。距所选角的横纵边距各 0–64 px，字号 9–20 px，颜色使用六位十六进制，透明度 0–1。避免覆盖游戏按钮。
- `policy.fps` 仍然控制固定目标帧率。`policy.sampleIntervalMs` 控制运行中统计窗口，默认 1000 毫秒。显示层不新增独立定时器或网络上报。
- 自定义卡面宿主可在持有的 CardSession 实例上动态切换。内置卡面页面已连接第六个参数的报告回调，关闭时回调收到 null。未传回调的实例不创建采样器。下例中 session 指卡面页面持有的实例，游戏脚本中没有这个全局变量。

```ts
session.setFPS(false)
session.setFPS(true)
session.setFPS(true, { position: 'top-left', opacity: 0.5 })
```

只需默认隐藏时用 `visible: false`。需要在导出物中移除整块浮层、样式和回调时，在启动导出命令前设置环境变量 `INTEREST_CARD_DIAGNOSTICS=0`。该构建不能再通过方法打开浮层。取消变量后重新导出即可恢复。

## 常见问题

| 现象 | 排查方式 |
|:---:|:---:|
| 没有插件菜单 | 确认路径恰好是 `extensions/douyin-interest-card/package.json`，重新加载项目扩展，查看 Creator 控制台 |
| 已有配置或安装目录 | 保留已有内容，按升级步骤操作。初始化不会覆盖同名配置 |
| 找不到 TypeScript | 在 Creator 内执行，或将 `CREATOR_TS` 指向 Creator 自带 TypeScript 模块的绝对路径 |
| 卡 ID 不匹配、缺少路由或 CustomNavSpace | 检查模板路径、模板类型和绑定，核对 `.dycard/project.json`，不要手工伪造清单 |
| 媒体未就绪 | 检查项目和素材哈希、CLI 登录及回执。超时先查工坊再决定是否重传 |
| 导出冲突 | 保存差异，核对上次导出记录和官方同步清单，合并后再导出 |
| 画面可见但无法滑动 | 在信息流中验证点击路径，滑动手势请在落地页测试 |
| 扫码仍是旧版 | 检查本次构建号与目标模板，确认工坊同步、构建和预览均已成功 |

## 能力边界

- 支持 Creator 3.8 常见二维节点、位置缩放旋转、基础 Widget、Sprite 与九宫格、系统字体 Label、透明度、矩形遮罩、基础 Graphics、Button、点击事件和简单进度条。支持 Prefab 根节点位置、名字、激活覆盖。每个实例单独解析引用。
- 挂载脚本需有 .meta 和一个导出的 Component 子类，使用 cc 具名导入和相对 TS 依赖。支持常见生命周期、基础定时回调、节点与组件引用、原始值和数组、向量、颜色、JsonAsset、SpriteFrame、AudioClip 及脚本创建的短音效播放。按钮支持脚本监听和指定组件 ID 的编辑器回调。
- 检查器会拦截未知组件、部分未实现的 cc API、外部模块、动态导入和缺失引用。检查只做静态分析，无法证明所有方法、装饰器和动态行为等价。节点克隆、文本排版、布局、调度和触摸只覆盖部分引擎行为。首次迁移务必核对实际交互。
- 暂未提供多场景切换、复杂嵌套 Prefab 覆盖、运行时加载资源包、自动合图、任意 Shader、骨骼动画、物理、3D、微信专用调用、云存档或广告的通用转换。自定义材质和游戏规则应留在项目适配层。
- 已有适配层可继承 [SceneSource](lib/scene.cjs) 和 [CanvasRenderer](runtime/display.mjs)，直接复用节点和资源模块。升级插件前保留项目配置和上一版插件，勿将游戏 ID、素材、玩法分支写入通用包。

## 离线验证

在插件仓库根目录运行下列命令。使用仓库源码运行测试。先指定可写的隔离 CODEX_BUILD_DIR 和 CREATOR_TS。指定 PLAYWRIGHT_PATH 为 playwright-core 入口时，还会用本机 Chrome 测试双端页面运行模块。测试采用合成场景、隔离版本账本、模拟 CLI 和 Taro 接口，无需真实账号。

```sh
node test/power.mjs
node test/sdk.mjs
node test/profile.cjs
node test/workshop.cjs
node test/smoke.cjs
```

## 0.4.0 休眠和诊断

- 同一轮 Hook 清理后注入相同宿主时复用会话。更换宿主、实际卸载仍清理旧会话，不共享账号或棋局。
- 派生自组件的脚本可以显式将 `cardUpdatesPaused` 设为 true 冻结 update 和 lateUpdate，默认 false。任务和触摸仍可运行，改回 false 后唤醒。未知脚本不会自动降帧。绘制保留前帧，局部重绘避免因小范围相交把大片静态区域合并重画。
- 可在开发页将回调作为 CardSession 第六个参数接收 FrameMeter 快照。policy.sampleIntervalMs 为正数，默认 1000 毫秒。首次、休眠和恢复时即时报告，运行时按窗口聚合。fps 表示游戏回调频率，drawFps 表示发生画布提交的帧频率，peak 是该窗口最大回调间隔毫秒数。会话编号仅在本次 JS 环境内有效。无独立轮询或网络上传，v0.5.0 起内置卡面默认显示读数。

## 0.3.0 卡面分层与刷新率

- 可将 policy.cardBackground 设为 Canvas 的第一个子节点名称，默认空字符串关闭。背景子树按原顺序绘制，有变化时刷新，输入仍交给上层。节点改序、根节点自身绘图、第二层尺寸不符或不可用时退回单层。两层都用完整像素比，额外占用一张同尺寸画布。自定义宿主可复用 FrameDamage.pair 并自行指定安全的底层节点。
- 默认沿用固定 fps。自适应项目可指定 `"refresh":{"standard":60,"preferred":120,"probeMs":500,"enterHz":114,"exitHz":105,"middle":{"fps":90,"enterHz":86,"exitHz":78}}`。单位为 Hz 和毫秒，探测周期须为正。各档退出阈值大于前档目标且小于进入阈值，进入阈值不超过该档目标。middle 可省略，定时器使用 standard。点击唤醒后重新探测，静止和隐藏仍按原策略停帧。
- 局部回放先排除不相交叶节点。节点扫描继续校验纹理、材质和变换，保持裁剪和原动画时间。升级后请按实际宿主复核画布叠放、透明度、触点、温升和呈现节奏。

## 0.2.0 调度及渲染

- 画布刷新回调和定时器都使用 policy.fps，默认目标 60 FPS。输入、尺寸变化和异步素材回调合并唤醒。没有持续更新、没有到期任务的静态页面在首帧后停帧。定时任务单独唤醒，隐藏时撤销待执行帧。
- 保留 update、lateUpdate 和 schedule 的逻辑时钟。组件激活、增减和节点层级变化时重建活动列表。常用显示属性和坐标变更会通知宿主。接入自定义渲染字段时需在修改后调用 node.wake?.() 并在渲染器的状态比较里登记该字段。
- 保留原始分辨率及动画。可见画面相同则跳过绘制。变化时按设备像素合并新旧边界并依次回放所有相交图层。遮罩、矢量路径或无法界定的效果变化时整层重画。为使局部重绘生效，宿主须保留 Canvas 2D 上一帧内容，并支持标准路径裁剪。
- 图集默认沿用 releaseMs。定制宿主可按场景调用 atlas.pin(key) 保留一个周期性使用的媒体文件，离开时调用 atlas.pin() 解除。页面销毁仍释放全部资源。
- 新增 node extensions/douyin-interest-card/test/power.mjs 离线回归，覆盖 60/120 Hz、检测脚本空更新、静态唤醒、属性变动、延迟任务、页面恢复和图集释放。另行运行原 smoke.cjs 验证双端导出与 Chrome 绘制。
