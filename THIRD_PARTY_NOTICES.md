# 资产与许可

## 程序化资产

Desktop Fish 当前版本的鱼体、鱼鳍、眼睛、纹理、选鱼缩略图、沙床、水草、石块、水体、焦散和气泡均由本项目代码程序化生成，不下载或引用第三方模型、图片、在线字体和 CDN 脚本。

- 鱼类模型：`src/renderer/rendering/fish-model.ts`
- 鱼体纹理与鱼种外观：`src/renderer/rendering/species-art.ts`
- 鱼种缩略图：`src/renderer/ui/App.tsx` 中的 `FishPortrait`
- 环境：`src/renderer/rendering/environment.ts`

这些资产以 Desktop Fish 项目的 MIT 许可发布。鱼种造型是轻量 3D 艺术化表达，不宣称摄影级写实或专业生物模型。

## 开源运行库

应用使用 Electron、React、Three.js、Lucide 等开源依赖。直接依赖的许可证可通过 `npm ls` 与 `node_modules/<package>/LICENSE` 查验；生产打包时由 Electron 和 electron-builder 附带 Chromium 及运行库许可文件。

## 网络资源

运行时不需要访问互联网，不加载外部模型、纹理、字体或分析服务。
