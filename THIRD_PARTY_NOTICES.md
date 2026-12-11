# 资产与许可

## 真实鱼类模型：Fish Kit（CC0 1.0）

v0.2.0 的鱼类模型、照片纹理、头部照片和原生运动代码来自 **Fish Kit / Real Fishing Simulator VR**。

- 项目地址：https://cda-social.github.io/fish/kit/
- 原始许可：CC0 1.0 Universal，允许复制、修改、再分发和商业使用。
- 许可原文：`public/assets/fish/kit/LICENSE.txt`
- 原始说明：`public/assets/fish/kit/README.md`
- 集成代码：`src/renderer/rendering/kit/fish-kit.js`
- 模型及照片：`public/assets/fish/kit/models/`

这些是基于真实鱼照片的实时 3D 模型，具有细鳞、鱼鳍、眼睛、嘴部、鳃盖和原生游动动画。它们显著改善了卡通观感，但不是 12 种观赏鱼逐一扫描的摄影级模型。菜单中的观赏鱼名称对应到外观接近的模型，形态和颜色可能与真实观赏鱼种存在差异。水体与环境仍需进一步提升，不能把整个场景称为摄影级写实。

## 程序化环境资产

沙床、曲面水草、石块、水体、焦散、气泡和界面由本项目代码生成：

- 环境：`src/renderer/rendering/environment.ts`
- 界面：`src/renderer/ui/App.tsx`

v0.1.0 使用的程序化卡通鱼代码 `fish-model.ts` 和 `species-art.ts` 已不再进入运行路径，v0.2.0 已替换为 Fish Kit。

## 开源运行库

应用使用 Electron、React、Three.js、Lucide 等开源依赖。直接依赖的许可证可通过 `npm ls` 与 `node_modules/<package>/LICENSE` 查验；生产打包时由 Electron 和 electron-builder 附带 Chromium 及运行库许可文件。

Fish Kit 的 three.js 不属于其 CC0 授权，仍按 three.js 的 MIT 许可使用。

## 网络资源

所有模型、照片、代码和纹理随应用本地打包，运行时不请求 CDN、远程模型或分析服务。
