# 资产与许可

## 自研仿真鱼与环境

v0.3.0 的鱼体网格、鱼鳍、眼睛、嘴部、鳃盖、鱼鳞纹理、身体动画和选鱼插画均由本项目代码生成，不使用真实鱼照片或第三方鱼类模型。

- 鱼体与动画：`src/renderer/rendering/living-fish.ts`
- 鱼种颜色与花纹：`src/renderer/rendering/species-art.ts`
- 鱼种插画：`src/renderer/ui/App.tsx` 中的 `FishPortrait`
- 水草、沙床、石块、水体、焦散和气泡：`src/renderer/rendering/environment.ts`

鱼体采用连续脊柱波形：头部相对稳定，身体到尾部摆动幅度逐渐增大，配合胸鳍划水、鳃盖呼吸、嘴部张合和追食加速。鱼种是自然风格化仿真，不是照片贴图，也不宣称精确生物扫描。

项目此前试用过 CC0 Fish Kit，v0.3.0 已完全移除其模型、图片和代码，不再包含或依赖该资产。

## 开源运行库

应用使用 Electron、React、Three.js、Lucide 等开源依赖。直接依赖的许可证可通过 `npm ls` 与 `node_modules/<package>/LICENSE` 查验；生产打包时由 Electron 和 electron-builder 附带 Chromium 及运行库许可文件。

## 网络资源

应用运行时不需要访问互联网，不请求模型、纹理、字体、CDN 或分析服务。
