# Desktop Fish 开发实施计划

> 按 `PRD.md` 执行。每个阶段以实际测试、浏览器或 Electron 运行结果为完成依据。

## 目标

交付可在 Ubuntu GNOME X11 执行的 Desktop Fish：12 种可独立配置的鱼、自然游动和主动进食、明亮 WebGL2 场景、自由缩放、配置恢复以及 Linux 安装包。

## 技术栈

Electron、TypeScript、React、Three.js/WebGL2、Vite、Vitest、Playwright、electron-builder。

## 架构

- `src/shared/`：鱼种定义、配置 Schema 和平台接口。
- `src/renderer/simulation/`：不依赖 DOM 的固定步长鱼群模拟。
- `src/renderer/rendering/`：程序化 3D 鱼模型、环境、模型与模拟对象同步。
- `src/renderer/ui/`：React 工具栏、选鱼和设置，不承载逐帧位置。
- `src/main/` + `src/preload/`：受限 IPC、原子配置写入、窗口边界和持久化。
- `tests/`：核心逻辑单元测试和浏览器交互测试。

## 阶段 1：工程与核心逻辑

1. 初始化 npm、TypeScript、Vite、Electron 和 Vitest，建立开发/构建脚本。
2. 定义 12 种鱼的数据和外观参数，实现默认 8 条鱼配置。
3. 编写失败测试：鱼群增减、总数 30、单种 20、未知鱼种、非法配置回退。
4. 实现鱼群管理和配置校验，使测试通过。
5. 编写失败测试：巡游、发现延迟、追逐、唯一吞食、失效目标、边界、缩放、暂停。
6. 实现固定时间步模拟、食物生命周期和鱼状态机，使测试通过。

**验证**：`npm run typecheck && npm test`，所有核心测试通过。

## 阶段 2：场景与交互

1. 实现 Three.js WebGL2 场景、明亮水体、沙床、三层水草、气泡、石块与焦散。
2. 通过独立几何结构和 CanvasTexture 制作 12 种可辨识鱼；鱼眼、鱼鳍、花纹和尾型有鱼种差异。
3. 将鱼模型绑定到模拟对象，实现速度联动摆尾、平滑朝向、食物和进食反馈。
4. 实现 React 工具栏、鱼种面板、设置、提示和快捷键。
5. 实现 ResizeObserver、坐标重映射、像素比和 FPS 档，不重建鱼群。

**验证**：浏览器实际启动；完成选鱼、喂食、暂停、缩放；截图检查 480×320 和 1100×720。

## 阶段 3：Linux 桌面与发布

1. 实现 Electron 主进程、最小窗口、最大化、显示区域校正、不可见时暂停。
2. 通过 contextIsolation preload 提供白名单 IPC，禁用 renderer Node 集成和远程内容。
3. 在 XDG 配置目录原子保存配置；损坏文件备份后回退。
4. 编写浏览器 E2E 与桌面冒烟测试，实际检查鱼数、投食、配置与重载恢复。
5. 构建 AppImage 和 `.deb`，运行打包产物进行启动验证。
6. 编写 README、资产来源/许可和实测结果。

**验证**：`npm run verify`、`npm run dist`；真实启动 Linux 安装包并检查窗口和核心交互。

## 边界

程序化模型是首版正式自研资产，不冒用摄影级真实模型。美术质感以实际截图评审；若未达到 PRD 的真实感目标，将如实列为后续美术改进，而不宣称完整完成。
