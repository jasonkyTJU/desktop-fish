# Desktop Fish

一个运行在 Linux 桌面上的明亮、可交互 3D 鱼缸。支持 12 种淡水观赏鱼、按鱼种增减数量、水面投喂、主动觅食、窗口自由缩放和本地配置恢复。

仓库地址：`https://github.com/jasonkyTJU/desktop-fish`

## 已实现

- Electron 独立桌面窗口；WebGL2 / Three.js 场景。
- 金鱼、孔雀鱼、霓虹灯鱼、宝莲灯鱼、红鼻剪刀、斑马鱼、虎皮鱼、黑裙鱼、玛丽鱼、月光鱼、红剑尾鱼、斗鱼。
- 每种鱼独立增减，总数 0～30、单种最多 20；默认 8 条、4 个品种。
- 自然三维游动：平滑弧线转向、上下水层起伏巡游与俯仰角、发现/追逐/精准嘴部咬合及吸入吞咽动画、避让状态；鱼食从水面中左侧开阔区域撒下，避免被顶部工具栏遮挡。
- 自研精致仿真鱼体：虹彩鱼鳞与生物花纹、双高光鱼眼、连续身体弯曲、尾鳍/背鳍/臀鳍/胸腹鳍同步随波形变，转身严密贴合不分离，不使用照片模型。
- 明亮水体、沙床、水草、石块、气泡、焦散与速度联动摆尾；轻量化网格与预计算形变权重保证高帧率流畅运行。
- 暂停/继续、三档画质、60/30 FPS、窗口置顶。
- 鱼群和设置本地保存；窗口尺寸、位置和显示区域校正。
- 离线运行，无账号、无分析服务、无 CDN 资源。
- 浏览器预览和 Playwright 交互测试。

## 开发与运行

环境：Node.js 22+（开发使用 Node.js 26），Ubuntu 22.04 / GNOME / X11 已实测。

```bash
npm install
npm run dev              # 浏览器开发预览：http://127.0.0.1:5173
npm run electron         # 编译并启动桌面版
```

构建与测试：

```bash
npm run verify           # TypeScript、36 项核心单元测试、生产构建
npm run test:e2e         # 浏览器交互测试
npm run test:electron    # 桌面 API、选鱼、喂食、保存及重启恢复
npm run dist             # 生成 AppImage 和 .deb 到 release/
```

Playwright 配置使用系统 `/usr/bin/google-chrome`；其他系统请修改 `playwright.config.ts` 的 `executablePath`。已启动服务器时可用：

```bash
PLAYWRIGHT_NO_SERVER=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npm run test:e2e
```

## 使用

| 操作 | 方法 |
|---|---|
| 添加或移除鱼 | 点击“鱼儿”，使用加减按钮或直接在数字框输入 0～20 |
| 喂食 | 点击“喂食”或按 `F`，立即从水面撒下设定粒数 |
| 调整粒数 | “设置”→“每次投喂粒数”，范围 1～20 |
| 取消喂食或关闭面板 | `Esc` |
| 暂停/继续 | 点击“暂停”或按空格 |
| 调整尺寸 | 拖动 Linux 窗口边缘，或最大化窗口 |
| 调整画质/帧率 | 点击“设置” |
| 纯净观赏 | 点击右下角眼睛按钮隐藏工具栏 |

鱼有有限感知范围和反应时间，不会在投食瞬间全部同步转向。同一颗粒鱼食只会被一条鱼吞食；未吃的食物约 45 秒后溶解。

## 安装包

```bash
# AppImage
chmod +x release/Desktop\ Fish-*.AppImage
./release/Desktop\ Fish-*.AppImage

# Debian/Ubuntu
sudo apt install ./release/desktop-fish_*.deb
```

AppImage 在禁止 SUID sandbox 的 Linux 环境可能需要系统启用 unprivileged user namespaces；不建议长期使用 `--no-sandbox`。

## 配置文件

Linux 桌面版：

```text
$XDG_CONFIG_HOME/desktop-fish/config.json
```

未设置 `XDG_CONFIG_HOME` 时为：

```text
~/.config/desktop-fish/config.json
```

配置采用临时文件写入后原子替换。非法字段会逐项回退默认值，坏 JSON 会尝试备份为 `config.json.corrupt-<timestamp>` 后恢复默认。浏览器预览配置存于 `localStorage`，与桌面配置隔离。

## 平台与美术说明

- 当前完整实测平台是 Ubuntu GNOME X11；Wayland 的普通窗口可运行，但置顶等能力受合成器限制。
- 不包含壁纸层嵌入、默认鼠标穿透、养殖经营、疾病或死亡系统。
- 鱼体使用自研网格、花纹与连续身体动画；水草、石块和水体为程序化环境，整体为自然仿真风格，不使用真实图片。
- 菜单保留 12 种观赏鱼选择，模型体现不同体型、颜色、尾鳍和运动特点。
- 模型和资源全部本地生成/打包。详见 `THIRD_PARTY_NOTICES.md`。

## 代码结构

```text
src/main/                    Electron 窗口和配置存储
src/preload/                 contextIsolation 白名单 API
src/renderer/simulation/     固定步长鱼群与食物模拟
src/renderer/species/        12 种鱼数据目录
src/renderer/rendering/      Three.js 场景与程序化资产
src/renderer/ui/             React 交互界面
tests/unit/                  核心逻辑测试
tests/e2e/                   真实浏览器交互测试
```

产品需求和开发计划分别见 `PRD.md`、`docs/plans/2026-12-11-development.md`。
