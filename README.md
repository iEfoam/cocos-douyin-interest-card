# 抖音兴趣卡导出 · Creator 3.8

适合以一个 Canvas 为入口、可以用点击操作的 2D 游戏。插件从保存到磁盘的场景、Prefab 和 TypeScript 生成两套页面，分别用于信息流小卡和完整落地页。只依赖原工程、TypeScript 和目标卡的本地工坊模板。

## 安装与同步

当前稳定版为 `v0.4.0`。仓库根目录就是 Creator 项目扩展，安装路径固定为 `extensions/douyin-interest-card`。每款游戏单独管理 `card-export.json`、素材和平台模板。不要把游戏配置放进插件目录。

### Git 项目推荐使用 subtree

在游戏仓库根目录操作。需要能读取这个私有仓库，且本机 Git 有 `git subtree`。接入前先提交或妥善保留游戏改动，确认工作区干净、目标目录不存在。以下命令会在游戏当前分支生成本地提交。其他成员拉取游戏后即可使用插件，无需再克隆依赖。

```sh
git subtree add --prefix=extensions/douyin-interest-card \
  https://github.com/iEfoam/cocos-douyin-interest-card.git v0.4.0 --squash
```

**升级**时先在[版本列表](https://github.com/iEfoam/cocos-douyin-interest-card/tags)选择已验证的标签。把下方的 `v0.4.0` 换成目标标签，仍从游戏根目录执行。未执行更新的游戏会保留原来的版本。

```sh
git subtree pull --prefix=extensions/douyin-interest-card \
  https://github.com/iEfoam/cocos-douyin-interest-card.git v0.4.0 --squash
node -p "require('./extensions/douyin-interest-card/package.json').version"
```

重新加载扩展，运行兼容性检查，验证小卡和落地页后再推送游戏分支。需要回退时可将同一条 `subtree pull` 命令的标签改为上次使用的版本。先核对项目配置及已有导出物，回退插件不会恢复模板或回退构建流水号。

已有手工复制的插件时，先比对并保留项目专用修改。首次迁移前将原目录移出目标路径并在游戏仓库单独提交这项变更，再按首次接入添加 subtree。通用修改在本插件仓库维护，游戏专用逻辑放在扩展目录之外。

### 手动安装

登录 GitHub，下载 [v0.4.0 源码 ZIP](https://github.com/iEfoam/cocos-douyin-interest-card/archive/refs/tags/v0.4.0.zip)。解压后将含 `package.json` 的目录改名为 `douyin-interest-card`，放进游戏的 `extensions/`。手动安装不会自动跟随仓库更新。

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
- policy 可覆盖 [宿主默认值](host/policy.json)。数值必须为正数，画布像素、边长、查询次数和音效并发须为整数。maxDelta 单位秒，其余延迟单位毫秒。fps 控制画布帧回调和定时器的目标频率。font 和 copy 下的文案须非空。
- transferIntervalMs 是每次批量转存内两项之间的正整数毫秒间隔。media 可按相对工程路径填写已有回执，每项含 id、hash、url。hash 为源文件 SHA-256，HTTPS URL 路径须含完整卡 ID。手工记录优先，过期时先移除并重新转存。

## 命令行

从游戏根目录运行。建议 Node 20 或以上，CREATOR_TS 指向本机 Creator 自带的 TypeScript 模块目录。编辑器会自动查找。无需向游戏安装 npm 依赖。

```sh
PLUGIN=extensions/douyin-interest-card
node "$PLUGIN/main.cjs" init
node "$PLUGIN/main.cjs" check
# 仅在确认素材和目标后运行。该命令会通过指定的官方 CLI 向目标卡上传素材。
node "$PLUGIN/main.cjs" transfer "$INTEREST_CARD_CLI_JS"
node "$PLUGIN/main.cjs" export
```

transfer 后面的参数是 Node 加载官方 CLI 所需的参数，入口脚本用绝对路径。转存只处理清单内的受支持原图和短音效。逐个校验并保存回执到模板的 `.tmp/creator-card/`。重复执行会跳过已有有效回执。无自动重试，返回不确定时先查工坊记录。不会推送代码。

导出写入 `src/` 和 `opencard/src/` 下的首页和 cardgame 模块。写前校验官方清单或上次导出哈希，保护手改文件，拒绝链接和错误卡 ID。写后回读，记录保存在模板 `.tmp/creator-card/export.json`。遇到冲突先保留改动、人工合并，或换同卡干净模板。异常退出遗留 export.lock 时，先确认没有活跃导出并核对文件再处理。

## 能力边界

- 支持 Creator 3.8 常见二维节点、位置缩放旋转、基础 Widget、Sprite 与九宫格、系统字体 Label、透明度、矩形遮罩、基础 Graphics、Button、点击事件和简单进度条。支持 Prefab 根节点位置、名字、激活覆盖。每个实例单独解析引用。
- 挂载脚本需有 .meta 和一个导出的 Component 子类，使用 cc 具名导入和相对 TS 依赖。支持常见生命周期、基础定时回调、节点与组件引用、原始值和数组、向量、颜色、JsonAsset、SpriteFrame、AudioClip 及脚本创建的短音效播放。按钮支持脚本监听和指定组件 ID 的编辑器回调。
- 检查器会拦截未知组件、部分未实现的 cc API、外部模块、动态导入和缺失引用。检查只做静态分析，无法证明所有方法、装饰器和动态行为等价。节点克隆、文本排版、布局、调度和触摸只覆盖部分引擎行为。首次迁移务必核对实际交互。
- 暂未提供多场景切换、复杂嵌套 Prefab 覆盖、运行时加载资源包、自动合图、任意 Shader、骨骼动画、物理、3D、微信专用调用、云存档或广告的通用转换。自定义材质和游戏规则应留在项目适配层。
- 已有适配层可继承 [SceneSource](lib/scene.cjs) 和 [CanvasRenderer](runtime/display.mjs)，直接复用节点和资源模块。升级插件前保留项目配置和上一版插件，勿将游戏 ID、素材、玩法分支写入通用包。

## 离线验证

在插件仓库根目录运行下列命令。先指定可写的隔离 CODEX_BUILD_DIR 和 CREATOR_TS。指定 PLAYWRIGHT_PATH 为 playwright-core 入口时，还会用本机 Chrome 测试双端页面运行模块。测试采用合成场景、隔离版本账本、模拟 CLI 和 Taro 接口，无需真实账号。

```sh
node test/power.mjs
node test/smoke.cjs
```

## 0.4.0 休眠和诊断

- 同一轮 Hook 清理后注入相同宿主时复用会话。更换宿主、实际卸载仍清理旧会话，不共享账号或棋局。
- 派生自组件的脚本可以显式将 `cardUpdatesPaused` 设为 true 冻结 update 和 lateUpdate，默认 false。任务和触摸仍可运行，改回 false 后唤醒。未知脚本不会自动降帧。绘制保留前帧，局部重绘避免因小范围相交把大片静态区域合并重画。
- 可在开发页将回调作为 CardSession 第六个参数接收 FrameMeter 快照。policy.sampleIntervalMs 为正数，默认 1000 毫秒。首次、休眠和恢复时即时报告，运行时按窗口聚合。fps 表示游戏回调频率，drawFps 表示发生画布提交的帧频率，peak 是该窗口最大回调间隔毫秒数。会话编号仅在本次 JS 环境内有效。无独立轮询或网络上传，默认不安装读数界面。

## 0.3.0 小卡分层与刷新率

- 可将 policy.cardBackground 设为 Canvas 的第一个子节点名称，默认空字符串关闭。背景子树按原顺序绘制，有变化时刷新，输入仍交给上层。节点改序、根节点自身绘图、第二层尺寸不符或不可用时退回单层。两层都用完整像素比，额外占用一张同尺寸画布。自定义宿主可复用 FrameDamage.pair 并自行指定安全的底层节点。
- 默认沿用固定 fps。自适应项目可指定 `"refresh":{"standard":60,"preferred":120,"probeMs":500,"enterHz":114,"exitHz":105,"middle":{"fps":90,"enterHz":86,"exitHz":78}}`。单位为 Hz 和毫秒，探测周期须为正。各档退出阈值大于前档目标且小于进入阈值，进入阈值不超过该档目标。middle 可省略，定时器使用 standard。点击唤醒后重新探测，静止和隐藏仍按原策略停帧。
- 局部回放先排除不相交叶节点。节点扫描继续校验纹理、材质和变换，保持裁剪和原动画时间。升级后请按实际宿主复核画布叠放、透明度、触点、温升和呈现节奏。

## 0.2.0 调度及渲染

- 画布刷新回调和定时器都使用 policy.fps，默认目标 60 FPS。输入、尺寸变化和异步素材回调合并唤醒。没有持续更新、没有到期任务的静态页面在首帧后停帧。定时任务单独唤醒，隐藏时撤销待执行帧。
- 保留 update、lateUpdate 和 schedule 的逻辑时钟。组件激活、增减和节点层级变化时重建活动列表。常用显示属性和坐标变更会通知宿主。接入自定义渲染字段时需在修改后调用 node.wake?.() 并在渲染器的状态比较里登记该字段。
- 保留原始分辨率及动画。可见画面相同则跳过绘制。变化时按设备像素合并新旧边界并依次回放所有相交图层。遮罩、矢量路径或无法界定的效果变化时整层重画。为使局部重绘生效，宿主须保留 Canvas 2D 上一帧内容，并支持标准路径裁剪。
- 图集默认沿用 releaseMs。定制宿主可按场景调用 atlas.pin(key) 保留一个周期性使用的媒体文件，离开时调用 atlas.pin() 解除。页面销毁仍释放全部资源。
- 新增 node extensions/douyin-interest-card/test/power.mjs 离线回归，覆盖 60/120 Hz、检测脚本空更新、静态唤醒、属性变动、延迟任务、页面恢复和图集释放。另行运行原 smoke.cjs 验证双端导出与 Chrome 绘制。
