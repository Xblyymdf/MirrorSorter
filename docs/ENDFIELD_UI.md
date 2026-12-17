# 终末地风格前端（v0.4.60dsk 起；v0.4.69dsk 硬盘阵列波浪背景）

参考 [hhikr/endfield-ui-skill](https://github.com/hhikr/endfield-ui-skill) 的部件与规则，不搬用任何游戏素材。

## 变体卡

- **变体**：夜班·黄（yellow / neutral / standard / contours / standard / full）。深色是第一主题
  （长时间盯屏的内容分拣台），浅色是完整的第二主题。
- **主视觉**：信息流顶部只留一行状态条（真实日期 + `ITEMS 11 // READ 00`），大标题「今日信息流」、
  空心日号、副标题已撤掉，高度从约 200px 压到 32px；单栏 / 紧凑的记录仍从 `No.01` 起编号。
  画廊 / 双栏 / 头条封面左上的白底 `No.` 牌自 v0.4.65 起撤掉，换成 B 站式封面下沿数据条
  （播放量 / 弹幕 / 评论 / 点赞，右下角时长，底部黑色渐变）。
  宽窗画廊每 8 条一组：上排 3 张重要大卡，下排 5 张小卡。每组的刷新按钮在该组第 3 张卡自己的
  顶部留白条里；卡片动作条横向撑满卡宽，展开时锁原高、超出直接裁掉。
- **页面类型**：信息流按「阅读」处理；卡片点击直接打开原文（v0.4.67 起不再有站内阅读面板）；
  设置页沿用同一套表格式排版，不另起仪表盘。
- **主字体**：`web/fonts/Saira.ttf`（Saira 可变字体，SIL OFL，许可证
  `web/fonts/Saira-OFL.txt`）；中文回落到思源黑体 / 微软雅黑。浏览器里没有楷体、宋体、手写体。

## 文件与加载顺序

主界面 `index.html`：`style.css` → `reader.css` → **`endfield.css`**（最后加载，视觉层只追加在这里）。

- `web/endfield.css`：终末地的纸/墨 token、按钮切角、信号色、等高线、信息流记录行、设置页、
  AI 抽屉、弹窗、快捷键面板、手机底栏等全部视觉覆盖（阅读面板的 CSS 资产保留但 DOM 已撤）。v0.4.61 起还负责：
  宽窗画廊 15 列网格（每 8 条一组，上排 3 张跨 5 列、下排 5 张跨 3 列）、组右上角刷新按钮、
  封面下沿的抽屉式动作条（填满卡宽、标题下压、简介收起；竖式卡片动作条只响应 `.acts-open`）、
  五列小卡动作条 2×2 图标+文字排、组刷新按钮所在的卡内顶部留白条、当前项 chip 底 + 3px trace 记号。
- `web/app.js`：`applyBg()` 改成终末地的中性纸与墨面；`applyPrefs()` 增加 `--signal` /
  `--signal-on`；默认强调色是 `#FFFA00`（旧存档里仍为 `#fb7299` 的默认值会一次性迁移）。
  信号色上的字色由 `accentOn()` 按亮度在墨/纸之间选，保证对比度。v0.4.61 起：
  `syncGalleryGroups()` 按当前可见卡片的顺序给信息流每 8 条分组并挂刷新按钮；
  `refreshGalleryGroup()` 对整组顺序调用 `/api/feed/refresh` 换新（后端会记录 shown，顺序
  请求避免并发抽重）；`insertFresh()`、裁剪、平台筛选、返回信息流时都会重新对账。
  v0.4.62 起：`syncActsCard()` 统一管理竖式卡片动作条的 `.acts-open` / `.acts-frozen`：
  打开前先量原高并把 inline `height` 锁住，行高不变；最多等收起动画结束（300ms）再释放。
  悬停、聚焦、键盘选中、更多菜单都会触发它；平台筛选/切版式/返回列表时会重新同步。
  v0.4.63 修正：锁高读 `getComputedStyle(card).height` 的本地 CSS 高度，不能用
  `getBoundingClientRect().height` —— 它会被 body 的「字体大小」CSS zoom 放大，写回又放大一次，
  中/大字号下连续悬停会把整行越撑越高。
  v0.4.64 起：
  - 信息流宽度：`--streamW` 改为 `min(1680px, calc(100vw / var(--ui-zoom, 1) - var(--railW) - 72px))`
    （≤860 窄屏回退 `100%`），1440 窗下信息流从 976 拉到 1232，约占内容区 94.8%。
  - 背景：`#center` 的深→暖硬边渐变、两处径向光斑，以及顶栏/图标轨的硬边渐变保留；
    v0.4.64 加的 40px 网格/顶部斜线带/等高线在 v0.4.68 的读者视图被动态模块场取代（见下）。
  - 左侧栏：删除侧栏里的 `#btnRailToggle`，顶栏 `#toggleLeft` 是唯一收放键（Ctrl+B 不变）。
    设置 / 检测更新曾在 v0.4.64 移进 `.railFoot`，v0.4.65 按用户要求移回侧栏最上面。
  - 动作条补位：`fitActsCard()` / `fitAllActs()` 只在横向撑满的动作条（头条 / 双栏 / 画廊）
    上运行，按自然宽度补显 `.moreItem`（喜欢 / 稍后读 / 换一条 / 屏蔽作者），
    加上 `.fit-show`；全部放得下时给卡片加 `.acts-all` 隐藏「更多」。剩余宽度由按钮均分，
    五列画廊分组的卡（大卡 g-top / 小卡 g-bottom）在 v0.4.81/83 改成 ⋮ 浮层后不参与补位，
    避免 `.fit-show` / `.acts-all` 和浮层的三列排布打架。
  - 滚轮：`document` 的 `wheel` 监听把顶栏、留白、刊头上的轮子转给当前可见的内容滚动区
    （`#list` / `#svDetail` / `#msgBody` / `#liveBody`）；侧边栏（`#railLeft` / `#railRight`）、
    AI 抽屉上的滚轮不驱动信息流。`#list` 仍是真正的滚动容器，预取与无限滚动逻辑不动。
  v0.4.65 起：
  - 二级界面返回不再重建：去设置 / 消息 / 直播时 `#list` DOM 原地保留（只隐藏），返回同一列表时
    不再 `innerHTML = ...` 重建，滚动条位置原样恢复；进入二级界面前先把 `body.in-settings`
    切好再量动作条宽度，避免 fitActs 缓存失效。`clearActsStates()` 只扫开着/正在收动作条的卡。
    在设置里改筛选触发的 `restartFeed()` 先记到 `S.pendingFeedReload`，回到信息流再重取。
  - 封面懒加载：`img` 只用 `data-src`（不写死 `src`），`IntersectionObserver` 判定真正进入视口
    才赋值；新卡片由 `MutationObserver` 挂进观察列表，移除时退订。看不见的封面只留 16:9 占位。
  - 顶栏只保留一个侧栏按钮 `#toggleLeft`：宽屏收放侧栏，窄屏开合抽屉；`#btnDrawer`（打开导航）
    删除。窄屏抽屉从顶栏下面开始，顶栏按钮在抽屉打开时仍能点。
  - 左侧栏：设置 / 检测更新移回侧栏最上面，栏尾只剩个人入口；设置页仍由设置导航顶替。
  - 信息流按钮防误刷：点当前已在看的信息流（左侧导航 / 底栏首页 / `g f`）不再清空重取；只有
    搜索态点「信息流」才退出搜索并恢复主信息流。
  - 侧栏滚轮隔离：鼠标在 `#railLeft` 上时滚轮不驱动信息流（栏内自己可滚就原生滚，不能滚就停住）；
    顶栏、留白、刊头的滚轮转发保留。
  - 封面数据条：`cardHTML()` 的 `.stats` 增加点赞字段；`hero / dual / big` 的 `.thumb .stats`
    显示在封面下沿（播放图标 + 播放量、弹 / 评 / 赞），底部一层黑色渐变压暗；时长 `.dur` 移到
    右下角透明底；这三类卡片封面上的 `No.` 编号牌撤掉，`FEATURED // 今日焦点` 改挂封面左上。
  - 历史 / 收藏快照：`history` 与 `saved` 表新增 `json` 列，写库时用 `save_history_row()` /
    `save_saved_row()` 保存条目 JSON；读库优先当前 `items`，缺了用快照。内容池 7 天清理或清空
    后不再把正常视频误标成「已下架」；老库用 `hist_snap_v1` 一次性回填，极老无快照记录显示
    「旧记录：标题未保存」并保留 URL。设置页隐藏栏尾由 `body.in-settings #railLeft > .railFoot` 负责。
  v0.4.66 起：
  - 简约图标轨（展开为浮层之前的 40px 窄轨）：信息流、直播排最上面，然后是历史 / 收藏 /
    消息 / AI 聊天，设置和检测更新在后；展开完整侧栏时恢复 DOM 顺序（设置 / 检测更新在最上面）。
    两套顺序都只在 `body:not(.rail-open):not(.in-settings)` + `min-width:861px` 的范围内切。
  - 图标轨悬停跳转标签：`#railLeft` 改为 `overflow:visible`，`data-tip` 的 `::after` 不再被
    `.side.left` 的 `overflow:hidden` 裁掉；信息流 / 直播 / 历史 / 收藏 / 消息 / AI 聊天 /
    设置每个可见 `.nav` 都有对应标签。
  - 小卡「更多」：`g-bottom.more-open .acts` 改为三列网格（未展开仍是四主操作 2×2），按钮压到
    24px 高、10px 字、1px 间距；8 个操作排成三行，全部在锁定的卡高内完整可见，不再被
    `overflow:hidden` 裁掉最后一行。
  v0.4.67 起：
  - 阅读面板停用：`#readerMask` / `#readerPanel` 从 `index.html` 删除；卡片任意空白、标题、封面、
    动作条「打开…」和键盘 `O` / `Enter` 全部走 `openCardItem()` 直接打开原文（`/api/click` 记历史、
    `markRead()` 标已读、`openExternal()` 交给内置浏览器新标签或壳的新窗口）。
  - 卡片动作条撤销「站内阅读」按钮（旧 `read` / `xread` 入口即使残留也改为直接打开原文）；
    快捷键面板把「就地阅读」改为「打开原文」。旧阅读面板的渲染函数仅作为死代码保留，不再有
    调用入口；`openReaderPanel()` 被降级为直开兼容壳。
  v0.4.68 起：
  - 互动背景：`index.html` 的 `#center` 最底层加入一个 `<canvas id="bgField">`，由
    `app.js` 的 `initAmbientField()` 用 Canvas 2D 画斜向排列的立板阵列（v0.4.68 是简单立板，
    v0.4.69 换成 RhineLabUI 式档案匣，见下）。
  - 背景层：`#bgField` 固定 `z-index:-3`、`pointer-events:none`，在 `#center` 的内容下面；
    读者视图的 `#center::before`（等高线）与 `#center::after`（网格/斜线）停用，只保留渐变、
    径向光斑和阵列。v0.4.69 起深色 `opacity:.9`、浅色 `.86`，减少动态效果时 `.8`
    （深色用不透明石墨色立板 + 画布整体压一点透明度；浅色是象牙色立板）。
  - 性能/可访问性：动画上限 30fps（rAF 合帧 + 31ms 间隔），隐藏标签、窄屏（≤860）、
    经典三栏时停止绘制；DPR 上限 1.5；窗口尺寸变化用 `ResizeObserver` 重算画布尺寸；
    背景不截获指针，卡片点击/滚轮/悬停动作条均不受影响。`prefers-reduced-motion: reduce`
    时只画一帧静态背景，不持续动画。JS 只创建这一个 canvas，不按模块创建 DOM。
  v0.4.69 起（参考 LBEILC/RhineLabUI 的档案阵列，MIT；不搬模型/素材，只复刻几何与波包公式）：
  - 单元是立式档案匣（lane × row 方阵）：每枚画顶面 + 长侧面 + 端面三个面，带顶面/端面的
    内嵌盖板、前缘倒角高光、中缝、四角螺丝与左上角标签刻线；顶面/侧面/端面按高度分 16 档明暗。
  - 阵列放大到画面里约 **3 列**（`LANES=11` 的阵列 + `FOV_K=4.45` 透视，每列约 1/3 屏宽），
    透视投影 + 画家算法（从远到近），边缘用 `destination-out` 渐变淡出（上缘融进背景、
    左右/下缘收口）。深色是不透明石墨色立板（`rgb(38,37,34)..rgb(84,81,73)` 顶面），
    浅色是象牙色（顶面 `rgb(232,227,215)..rgb(250,247,239)`）。
  - 高度 = 循环行进的波包（波峰 `bell(u,3.4)` + 尾随波谷 `-0.26*bell(u-6,3.2)`，
    相位 `row + (lane-2)*0.65`，同 RhineLab `archiveWave`，按 `LOOP=30` 行首尾相加无缝循环，
    速度 3.3 行/秒）+ 呼吸波（`idleWave` 的 0.075/0.027 两个正弦，相邻立板错相）
    + 指针附近局部隆起与涟漪（高斯 σ=1.05 列 + `cos(d*3.2 - t*2.6)`，抬升 0.32）。
  - 指针：`pointermove` 只写目标坐标，画面里指数平滑跟随（8/s）；指针位置反投影到阵列平面
    （静息高度上方一点）换算成 lane/row 坐标，驱动局部隆起；整片阵列另有 ±16px / ±9px 的
    视差平移。没有指针时隆起缓慢游走。`cv._msxBg` 是测试缝（暴露阵列参数与 `pf()` 指针落点）。
- `web/start.html`（新标签页）、`web/panel.html`（内置浏览器右侧 AI 面板）都加载
  `/endfield.css`，并分别带 `data-ui="start"` / `data-ui="panel"`，不再各维护一套 token。
- `app.py`：新增 `/endfield.css` 与 `/fonts/Saira*.ttf|txt` 两条静态路由；默认强调色兜底改为
  `#FFFA00`。
- 窗口原生顶栏的颜色：`app.js` 的 `pushThemeNow()` 现在推送纸/墨系配色，激活标签的底与
  页面纸面（`--bg`）一致。

## 规则（改界面时不要破）

1. **一支信号色** `--signal`：只表示当前位置、可点击内容、醒目提醒；只做填充，上面的字用
   `--signal-on`。浅色主题里不要用信号色画线或写字；当前位置用 `--trace` 的 3px 小记号
   （浅色墨、深色黄），导航/设置/底栏/聊天列表都不再整块信号色铺底。卡片悬停/选中时的 trace 条
   必须显式 `background-repeat:no-repeat` —— reader.css 的 `:hover` 简写会把 repeat 改回去，
   导致整张卡变成强调色底。
2. **红色只给删除**。清空记录、清空当前对话这类不可撤销操作才用 `--danger`；告警/失败用
   信号色块 + 墨线。
3. **切右下角 = 可以按**。按钮的切角用 `mask-image` 画；`#railLeft .nav` 与卡片动作条因为
   要保留可点击切角，改用背景渐变画切角。正文、容器、展示图片保持直角。动作按钮的说明走原生
   `title`（五列小卡动作条也保留图标+文字，改成两列两行），不再用 CSS 浮层。
4. **不加圆角、软投影；控件不加装饰渐变**。分隔用 1px 的 `--line` 与墨色线。v0.4.64 起
   内容区允许极淡的分层背景（由 `--bg / --fg / --signal` 派生的渐变、光斑、动态模块场），
   前提是不压正文、深浅两套主题都成立；按钮、容器、正文仍然不加渐变或发光。v0.4.68 起读者
   视图下静态网格/斜线带/等高线停用，背景主层由 `#bgField` 模块场承担。v0.4.65 起封面
   数据条允许一层黑色渐变压暗（只为数据在图片上可读），仍不给按钮/容器加渐变。
5. **编号、日期、计数、进度都是真实数据**，用 `font-variant-numeric: tabular-nums` 与
   Saira 的宽体数字排；不要放假技术文字或装饰编号。英文小字大写并在上、中文粗体在下。
6. **动效短、硬、机械**：`--snap` / `--mech`，单个入场 ≤ 650ms；减少动态效果时由
   `prefers-reduced-motion` 关掉连续动画，动态背景定格为一帧静态图。
7. **动作条高度锁**：竖式卡片的动作条由 JS 加 `.acts-open` 展开（CSS 不再用
   `:hover` / `:focus-within` / `.sel` / `.more-open` 直接展开）。展开前把卡片原高写进 inline
   `height` 并加 `.acts-frozen`；卡片子项禁止 flex 收缩，超出原高的内容由 `overflow:hidden`
   直接裁掉。否则展开会把网格行顶高，整个界面跟着跳。刷新按钮放在卡片自己的顶部留白条里，
   就是为了被裁切时不被裁掉。**量原高必须用 `getComputedStyle().height` 的本地 CSS 高度**；
   `getBoundingClientRect()` 含 body zoom（字号中/大 = 1.15/1.3），写回 `style.height` 会被
   zoom 再放大一次，连续悬停会把卡片越撑越高。回归见 `_test_gallery463.js` 的 medium/large 段。
8. **封面懒加载**：信息流缩略图只写 `data-src`，不要写死 `src`；封面进入视口才赋值。新加的
   卡片/封面必须继续走 `watchLazyCovers()` 的观察路径，否则离屏封面会被一次性解码。
9. **二级界面不重建列表**：设置 / 消息 / 直播只隐藏 `#list`，不要再用 `innerHTML` 缓存整页；
   在二级界面里改筛选用 `S.pendingFeedReload` 排队。设置页的 `in-settings` 必须在量动作条宽度
   之前切好，否则会出现「先用窄中区量一遍、再撤类量一遍」的双倍开销。
10. **分组卡动作面板由标题右侧 ⋮ 唤出**（v0.4.81 小卡起，v0.4.83 大卡也改）：五列画廊分组的
    大卡（g-top）与小卡（g-bottom）都不再悬停摊开动作条；标题（h3）右侧 `.cardKebab`
    （`data-act="more"`，⋮ 图标 `#i-kebab`）点一次加 `.more-open` 展开浮层（absolute，
    `--menu-top` 定位在标题原位置、底边贴卡片下缘，不占流、不写 style.height），拉出后只隐藏
    h3 里的 `.t` / `.pb`、`.byline`、`.bdesc`（`visibility:hidden`，保留占位，卡片高度与下方行
    不动）；h3 本身留着（`pointer-events:none`）并把 ⋮ 浮在面板之上（`z-index:25`、
    `pointer-events:auto`），面板 `padding: 2px 26px 2px 2px` 在右上角给这枚 ⋮ 留位 —— 再点一次
    ⋮ 就收起，卡片上只剩封面 + 按钮列 + ⋮；面板三列排 7 个操作（喜欢 / 不喜欢 / 收藏 / 稍后读 /
    问问 AI / 换一条 / 屏蔽作者，「屏蔽作者」独占一行），不再有「更多」按钮。点面板操作 / 点封面 /
    点外面 / Esc / 版式或换位重排都会收起；**收起时调用 `clearCardSel(card)` 一并撤掉该卡的选中态**
    （`clearCardSel(card)` 清 `.sel`、清对应的 `S.selKey` 并把卡内残留焦点 `blur()` 掉，避免
    `:focus-within` 高亮一直留着）。拉出后 200ms 内忽略面板点击（双击 ⋮ 第二下不误触第一行按钮）。
    分组卡不参与 `syncActsCard` 的悬停锁高（`isKebabCard` 让 `actsWant` 返回 false）；
    hero / dual / 非分组的画廊卡仍保持悬停动作条与 `fitActsCard` 补位。
11. **卡片点击 = 直接打开原文**：不要再把阅读面板接回入口；卡片空白 / 标题 / 封面 / 动作条的
    打开按钮统一走 `openCardItem()`。站内阅读按钮已撤，别再生成 `data-act="read"` / `"xread"`。
12. **硬盘阵列波浪背景**（v0.4.82 起只跟滚轮，v0.4.84 起伏改噪声 + 停就停）：只用一个 `#bgField`
   canvas，不为每个单元建 DOM；保持 `z-index:-3`、`pointer-events:none`。**不再监听 pointermove、
   没有指针视差 / 指针光斑**。**高度场 = 2D 值噪声（两层 fBm）**：`hash2(ix,iz,seed)` + 双线性
   quintic 插值的 `vnoise`，`waveOffset(i,j)` 在 `(i+phase)*NOISE_F` 与 `((j+odd)*NOISE_Z +
   phase*0.55)*NOISE_F` 上取两层（`NOISE_F=1/2.7`、`NOISE_OCT2=2.15`，权重 0.68/0.32），归一化
   `clamp((n-0.22)/0.56,0,1)` 后再 smoothstep 成平台质感，乘 `WAVE_AMP=1.0`（再乘 bgWave%）。
   **初始 `phase=0` 就自带起伏**（不需要先滚）。滚轮事件里**直接** `phase += d * (1/800)`，
   只置 `needsDraw`，没有目标相位 / 缓动尾巴 / 限幅：滚轮一停，下一帧画完就定格（`if (!needsDraw)
   return;` 不空转）；向上 / 向下滚方向相反、可逆。暖光固定在阵列中部（`GLOW_LANE/GLOW_ROW`），
   不随滚轮移动。动画统一在一个 rAF 循环里，上限 30fps；隐藏标签/窄屏/经典三栏停止绘制，
   减少动态效果定格一帧（仍带初始起伏；`onWheel` 在 reduced 下直接 return）。画面里保持约 3 列
   （放大后的档案匣），不要缩回密集小格；深色立板必须是不透明石墨色，不能改回半透明叠色
   （会透出后面单元的线条变成线框）。不要重新把网格/斜线/等高线叠回读者视图，也不要把
   背景层提到内容主体之上。验收用 `_test_ui469.js` 与 `_shot_bg468.js`（深/浅、指针两处、纯背景）。

当前信息流有四种布局：单栏（记录行，左栏 No. 编号）、双栏（两列无框记录）、紧凑（纯标题表）、
画廊（宽窗五列、信息流每 8 条一组上 3 大下 5 小，每组右上角独立「刷新本组」，按钮在卡内顶部
留白条里；窄窗回到 3/2/1 列）。历史/收藏的画廊保持五列等宽、不挂分组刷新。画廊/双栏/头条的
封面 No. 牌在 v0.4.65 撤掉，换成封面下沿数据条；竖式卡片（画廊/双栏/头条）的动作条从封面角上的
浮层改为封面下沿的抽屉式行：横向撑满卡宽，悬停/选中/聚焦时在标题之前展开，把标题向下挤，
简介同时收起；卡片原高被锁住，超出的内容直接裁掉，下面的行不动。五列画廊分组的卡（大卡 g-top
与小卡 g-bottom，v0.4.83 起大卡也改）不再悬停摊开动作条，而是标题右侧有 ⋮ 按钮，点它拉出三列
动作浮层（标题文字 / 作者行 / 简介隐藏，⋮ 留在面板右上角当收起键，卡片上只剩封面 + 7 个操作 +
⋮，没有「更多」）；再点 ⋮ / 点外面 / Esc 收起时会一并撤掉该卡的选中态（.sel / 焦点高亮）。
经典三栏仍能从设置里切回，
视觉统一走同一套纸/墨，但不改其骨架。

## v0.4.69 验收

```bat
:: 先起静态服务：python -m http.server 8791 --bind 127.0.0.1 --directory web
node _test_ui469.js       :: 19 PASS：阵列背景铺在内容下方/低透明度/不挡点击/约 3 列放大/
                          :: 指针落点跟随/连续动画/30fps 不拖慢/浅色/减少动态效果定格/窄屏隐藏/无报错
node _shot_bg468.js       :: 视觉探针：深/浅主题 + 指针两处 + 纯背景，产物到 _shots_ui468/
node _probe_bg469.js      :: 纯画布三处指针落点，产物到 _shots_ui469/
```

## v0.4.68 验收

```bat
:: 先起静态服务：python -m http.server 8791 --bind 127.0.0.1 --directory web
node _test_ui468.js       :: 16 PASS：模块背景铺在内容下方/低透明度/不挡点击/连续动画/
                          :: 指针移动重绘/30fps 不拖慢/浅色/减少动态效果定格/窄屏隐藏/无报错
node _shot_bg468.js       :: 视觉探针：深/浅主题 + 指针两处 + 纯背景，产物到 _shots_ui468/
node _test_ui467.js       :: 9 PASS：卡片标题/空白/键盘 Enter 直接打开原文、无阅读面板 DOM、
                          :: 无站内阅读按钮、菜单展开不误跳、直接打开也记历史+已读
node _test_ui466.js       :: 32 PASS：简约轨信息流/直播置顶 + 悬停跳转标签 + 小卡更多三列完整/
                          :: 唯一侧栏按钮/信息流点击不重刷/侧栏滚轮隔离/封面懒加载/设置返回不重建
                          :: 同时把截图写到 _shots_ui466/
python _probe_history465.py :: 9 PASS：历史/收藏快照写入、清空内容池后仍显示原条目、旧库迁移回填
```

v0.4.64 的宽信息流 / 动作条补位回归仍保留在 `_test_ui466.js`；`_test_ui464.js`
是当时的验收探针（其中「信息流置顶、设置归档尾、侧栏滚轮转发」已被 v0.4.65 按用户要求调整）。

## 验收

本机探针（未入 git，按需保留）：

```bat
:: 先起一个只读静态服务，让探针把 /api 假数据接管（不需要真网络、不碰真库）
python -m http.server 8791 --bind 127.0.0.1 --directory web
node _shot_reader.js      :: 旧的阅读面板截图项已随 v0.4.67 退休；仍用于信息流各版式/窄屏/骨架
node _test_gallery463.js  :: 画廊分组 / 整组刷新 / 锁高 / 小卡两行 / 聚焦 / 中·大字号 zoom（35 PASS）
node _shot_start.js       :: 阅读起始页：深/浅、空态、窄屏
node _ef_panel_shot.js    :: 右侧 AI 面板：380/300 宽、深/浅
node _ef_more.js          :: 设置各页 / 直播 / 消息 / 引导 / 快捷键 / 聊天消息
```

回归：

```bat
python test_shell.py      :: 历史基线 19 条老失败（与本次无关）；不要新增失败
python test_ai_panel.py   :: 78 PASS
node _test_reader_ui.js   :: 历史探针（阅读面板断言已在 v0.4.67 退休；当前用 _test_ui468/467）
node _test_splitghost_zoom.js
node _test_menu452.js
```

需要发布时按 `AGENTS.md`：三处版本号 +0.0.1、重新打包 exe、再用对应的 `_verify_exe_*.py`
反解确认包内是本次的 `web/`。


## v0.4.70 验收（水晶硬盘精灵阵列）

- 单元换成建模定稿的「水晶硬盘」（`desktop/_model_crystal/build_crystal_drive.py`）：横向立板
  0.96 × 0.62 × 0.214，正面朝镜头（能见顶面/右侧面厚度）。Blender 正交相机与波浪相机同偏航/俯仰
  （YAW 0.62 / PITCH 0.55），渲成透明底精灵：`web/bg_drive_light.png`（白色半透明磨砂，细节线走象牙白、
  落影压到 38%）与 `web/bg_drive_dark.png`（烟晶磨砂，细节线近黑，铜环保留暖色）。
- 精灵两遍渲染：本体（`film_transparent` RGBA）+ 落影（硬盘 `is_holdout` 挡光 + 阴影承接面），
  `compose_sprite.py` 裁掉透明留白、阴影边缘羽化、合成到 `web/`，并给出 `app.js` 里 `SPR` 四角坐标。
- `app.js` 的 `initAmbientField()`：每枚硬盘只贴一张图 —— 正面参考矩形四角透视投影到屏幕，
  取三点解仿射变换后 `ctx.transform + drawImage`；`imageSmoothingQuality` 必须是 `low`（`high` 在
  软件画布上 50ms/帧，`low` 14ms/帧）；阵列仍是 11 列 × 30 行、`FOV_K 4.45`、约 3 列可见。
- 高度：`BASE_H 0.52 + WAVE_AMP 0.42 + IDLE_AMP 0.30 + MOUSE_AMP 0.22`，波包公式不变。
- 验收：`node desktop/_test_ui470.js` 20 PASS（含精灵加载 478×477、约 3 列 3.30、rAF 平均 14ms）；
  `C:/Python314/python.exe desktop/_verify_exe_v0470.py desktop/build/dist/洞鉴虚明v0.4.70dsk.exe`。


## v0.4.71 验收（正交精灵 + 静止冻结 + 外观两项）

- **正交投影**：视角固定，相机改 `ORTHO`；`S = (W*cy)/COLS`（每世界单位 CSS 像素，`COLS=3.0`），
  单元屏幕基点 `bx = ox + S*(cy*x0 + sy*(zf-ANCHOR_Z))`、`by = oy - S*(-sp*sy*x0 + cp*(0-ANCHOR_Y) + sp*cy*(zf-ANCHOR_Z))`，
  深度 `d = -sy*cp*x0 + cy*cp*zc`，抬高 h 只让 `Y -= S*DPR*cp*h`；排序键 `(d - h*sp)`。
  `ANCHOR_Y = BASE_H+0.35`、`ANCHOR_Z = 18*ROW_D`（参考面放在波面中值处，等价于旧透视的中心平面）。
- **预缩放精灵 1:1 拷贝**：`buildScaled()` 把 478×477 精灵预缩放到设备像素 `sprW = round(SPR.w * (S*DPR)/SPR_PPS)`
  （`SPR_PPS = (c1x-c0x)/SLAB_W` 是精灵原始每单位像素）；逐帧 `setTransform(1,0,0,1,0,0)` 后
  `drawImage(spr, Math.round(X), Math.round(Y))`，`i0x/i0y` 是参考面左下角在缩放精灵中的偏移。
  不再逐帧仿射 + 重采样（旧透视版 50ms/帧 → 正交版 rAF 平均 6.1ms、单帧 draw 0.4ms、贴图 107 枚）。
- **鼠标静止冻结**：`HOLD_MS=420`，`active = hasPointer && (ts - lastMove < HOLD_MS)`；只有 active 时
  `waveT += dt`，否则画面完全静止且不重绘（`moving` 缓动未到位或 `needsDraw` 才画）。
  指针落点用正交反投影：`dxw=(mx-parX-ox)/S; dy2=(oy-(my-parY))/S - cp*(BASE_H+0.1-ANCHOR_Y);
  wx=dxw*cy - sy*dy2/sp; wz=ANCHOR_Z + cy*dy2/sp + sy*dxw`。
- **外观设置**（`index.html` 外观页 `#bgDepth` 之后两个滑条，`prefs.bgOpacity` / `prefs.bgWave`）：
  - 背景透明度 `bgOpacity` 默认 90（0 = 完全隐藏，`draw()` 首行直接 return 并写 `cv.style.opacity`）；
  - 背景起伏度 `bgWave` 默认 20（%），`bgWaveScale() = prefPct(prefs.bgWave,20)/100` 乘到 `waveOffset()`，
    即默认幅度是 v0.4.70 基准的五分之一；`applyBgField()` 即时生效并持久化到 `ms-new-prefs`。
- 测试缝 `cv._msxBg = { ortho, lanes, lane0, rows, row0, cols, waveAmp, mouseAmp, baseH, waveScale(), waveT(), sprite(), drawn, drawMs, pf(), refresh() }`。
- 验收：`node desktop/_test_ui471.js` 23 PASS（含鼠标静止 hash 不变/waveT 不变、鼠标移动 waveT 增且 hash 变、
  指针落点跟随、滑条 40%→0.4 / 60%→0.6 复原、rAF 平均 6.1ms max 6.5ms draw 0.4ms sprites 107）；
  截图 `_probe_bg471.js` → `_shots_ui471/{dark,light}_1440_{a,b,c}.png`；
  `C:/Python314/python.exe desktop/_verify_exe_v0471.py desktop/build/dist/洞鉴虚明v0.4.71dsk.exe`。

## v0.4.81 验收（五列小卡 ⋮ + 三列动作浮层）

- **入口**：`cardHTML()` 的 `<h3>` 在标题后追加 `.cardKebab`（`data-act="more"`、
  `aria-label="更多操作"`、`aria-expanded`、`ic("kebab")`）；`index.html` 新增
  `#i-kebab` 竖向三点 symbol（`r=1.15`，cy 3.8/8/12.2）。按钮只在
  `#list.big.grouped .card.g-bottom` 显示（22×22、负外边距不撑高标题行；触屏 32×32），
  其它版式 `display:none`。
- **交互**：`isSmallCardActs(card)` 成立时 `actsWant()` 恒为 false —— 悬停 / 选中 / 聚焦都
  不再展开小卡动作条，也不走 `.acts-frozen` 锁高。点 ⋮（或其它卡的 ⋮）→ 只给这张卡加
  `.more-open`（其它卡先 `closeCardMore`），JS 把 `--menu-top` 设成
  `min(h3.offsetTop, clientHeight - 面板自然高)` 并记 `_menuAt`；面板
  `position:absolute; top:var(--menu-top); bottom:0; left:0; right:0`，底边贴卡片下缘、
  整块留在卡片内。拉出时 `h3 / .byline / .bdesc` 变 `visibility:hidden`（占位保留）→ 卡片
  只剩封面 + 三列按钮。点面板里的操作（200ms 防误触窗口之后）、点封面、点卡片外、按 Esc、
  切版式/列数（`applyListCols`）、筛选/裁剪换组（`syncGalleryGroups`）都会收起。
- **面板**：`display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); align-content:center`，
  7 个操作全部常显（`.moreItem{display:inline-flex}`），`.moreBtn{display:none!important}`；
  「屏蔽作者」`grid-column:1/-1` 独占末行。按钮 24px 高 / 10px 字 / 12px 图标。进场
  `ef-kebab-panel` 0.18s（translateY 6px → 0，减少动态效果下关闭）。面板空白处点击被吞掉，
  不会误开原文。
- 验收：`node desktop/_test_ui481.js` 21 PASS（g-top 无 ⋮ / g-bottom 有 ⋮ 22×22 /
  默认收起 / 悬停不展开 / 三列 7 项无「更多」/ 标题隐藏 / 面板在卡片内不顶高 /
  点另一张卡切换 / 点外面 / Esc / 收藏写接口后收起 / 点封面收起并打开原文 / g-top 悬停照旧 /
  浅色 / 无 JS 报错）；`_test_ui466.js`（32 PASS）、`_test_gallery463.js`（36 PASS）、
  `_test_ui467.js`（9 PASS）里小卡相关断言已同步为 v0.4.81 口径。
  `C:/Python314/python.exe desktop/_verify_exe_v0481.py desktop/build/dist/洞鉴虚明v0.4.81dsk.exe`。

## v0.4.82 验收（⋮ 留在浮层上当收起键 + 背景只跟滚轮）

- **小卡面板**：拉出后只藏 `.t` / `.pb` / `.byline` / `.bdesc`，`h3` 保留并 `pointer-events:none`，
  `.cardKebab` 抬到 `z-index:25` 浮在面板右上角（面板 `padding: 2px 26px 2px 2px` 让按钮列让开它），
  再点一次 ⋮ 就收起（`aria-expanded` 回 false，标题恢复）；点面板里的操作 / 封面 / 外面 / Esc 收起同前。
- **背景**：删除 `onPointer` / `pointermove` 监听、指针弹簧与缓冲、视差、指针光斑；
  新增 `window` `wheel`（passive）→ `scrollAcc` / `target` / `phase` 缓动；`_msxBg` 暴露
  `scroll() / phase() / target() / center()`（`waveT()` 仍返回相位，`pt()/vel()` 已撤）。
- 验收：`node desktop/_test_ui481.js` 23 PASS（新增：⋮ 浮在面板上、点它可再收起、按钮列让开 ⋮）；
  `node desktop/_test_ui482.js` 15 PASS（鼠标移动画面 / 相位 / 重绘次数不变、滚轮 600 后 0.2s 只走
  9.6%、1.5s 仍未到目标且 hash 变化、波环中心移动、向上滚反向、约 12s 后收稳定格不再重绘、
  减少动态效果下滚轮也不动、浅色、无 JS 报错）；
  `_test_ui466.js` 32 / `_test_gallery463.js` 36 / `_test_ui467.js` 9 全 PASS；
  `C:/Python314/python.exe desktop/_verify_exe_v0482.py desktop/build/dist/洞鉴虚明v0.4.82dsk.exe` 78 PASS。

## v0.4.83 验收（大卡也改 ⋮ 浮层 + 收起时取消选中态）

- **大卡入口**：`#list.big.grouped` 下 `.card.g-top` 的 `h3` 右侧同样显示 `.cardKebab`
  （24×24、`.ic` 16px、`margin: -3px -2px -3px 0`；触屏 34×34）；`h3 .t { flex: 1 1 auto }`
  把 ⋮ 推到最右。`isSmallCardActs` 更名 `isKebabCard(card)`（grouped 且 g-top / g-bottom），
  `actsWant()` / `fitActsCard()` / `syncActsCard()` 都跳过这些卡（有旧 `.acts-open` / 锁高会释放）。
  CSS 把 v0.4.81 的 ⋮ 按钮 / 标题让位 / 三列浮层 / 隐藏「更多」/「屏蔽作者」占整行全部扩到
  `:is(.card.g-top, .card.g-bottom)`；`syncGalleryGroups` 在换位或退出分组时收掉浮层并清选中态。
- **取消选中态**：新增 `clearCardSel(card)` —— 有 `.sel` 就移除并清 `S.selKey`；卡内还有焦点
  （点过 ⋮ 的按钮）就 `blur()`。在「再点 ⋮ 收起」「点面板里的操作」「`closeCardMore()`（点外面 /
  Esc / 换位 / 切版式）」都会调用，鼠标移开后卡片回到未选中底色（trace 回 `3px 0px`）。
- 验收：新增 `node desktop/_test_ui483.js` 22 PASS（大卡 ⋮ 24×24 / 默认收起 / 悬停不摊开不锁高 /
  点 ⋮ 三列 7 项 / 贴标题上沿且整块留在卡内 / 标题文字+作者行+简介隐藏、封面与 ⋮ 可见 /
  ⋮ 在顶层且按钮列让开它 / 卡高与下方行不动 / 点 ⋮ 不误开原文 / 再点收起后无 `.sel`、无
  `:focus-within`、焦点不在卡内、trace 回 0 / 键盘选中后点操作或点 ⋮ 收起都清选中态 /
  小卡同样正常 / 切卡只开一块 / 点外面收起 / 浅色 / 无 JS 报错）；
  `node desktop/_test_ui481.js` 24 PASS、`_test_ui466.js` 33 PASS、`_test_gallery463.js` 34 PASS
  （悬停抽屉 + 焦点触发 + zoom 锁高回归改到 dual 布局上测）、`_test_ui467.js` 9 PASS、
  `_test_ui482.js` 15 PASS。
  `C:/Python314/python.exe desktop/_verify_exe_v0483.py desktop/build/dist/洞鉴虚明v0.4.83dsk.exe`。

## v0.4.84 验收（背景噪声高度场 + 滚轮停就停）

- **噪声**：`waveOffset` 改为两层 2D 值噪声 fBm（`hash2` / `vnoise` / `NOISE_F=1/2.7` /
  `NOISE_OCT2=2.15`），smoothstep 压平平台；`phase=0` 即起伏（13 列 × 30 行采样波幅覆盖 0~1，
  过半单元在坡面上）。删掉同心涟漪 `RIPPLE_LEN/RIPPLE_R/ringCenter/pfLane/pfRow` 与
  滚轮缓动 `target / EASE_TAU / MAX_LAG / PHASE_EPS`；`_msxBg` 暴露 `scroll() / phase() /
  waveAt(i,j)`（`target()/center()/pf()` 已撤）。暖光固定投影到 `GLOW_LANE/GLOW_ROW`。
- **滚轮**：`onWheel` 直接 `phase += d * SCROLL_NOISE_PER_PX`（1/800）并置 `needsDraw`；
  `frame()` 只做 `if (!needsDraw) return; draw();` —— 没有缓动尾巴，滚轮一停立刻定格；
  reduced-motion 时 `onWheel` 直接 return。
- 验收：`node desktop/_test_ui484.js` 13 PASS（初始非空 + 相位 0 / 初始就有起伏 /
  无滚轮不空转 / 鼠标移动不变 / 滚轮 600 相位立刻 = 0.75 / 画面立刻变化 / 再等 0.7s 相位·重绘次数·
  画面全不变 / 滚回 -600 相位回 0 且画面与初始帧一致 / 减少动态效果仍有起伏且滚轮不动 /
  浅色滚轮立刻变化 / 无 JS 报错）；截图 `_shots_ui484/{dark_after_wheel,light_after_wheel,bg_only_dark}.png`；
  `_test_ui482.js` 为 v0.4.82 缓动版的历史探针，不再对 v0.4.84 生效。
  `C:/Python314/python.exe desktop/_verify_exe_v0484.py desktop/build/dist/洞鉴虚明v0.4.84dsk.exe`。
