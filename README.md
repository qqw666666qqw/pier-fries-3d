# 去码头整点薯条 · 3D 海鸥互动网页

第一人称视角的 3D 滨海码头互动演示：站在阳光木质码头上举起麦当劳薯条，吸引纯白大薄翼海鸥随机滑翔靠近、结伴围食或停在手上安心干饭，同时全自动同步真实的北京时间（日出、白天、日落、星夜）与北京实况天气，并配有真实海浪与远方海鸥实录环境音。

## 直接发布（GitHub Pages / Vercel）

根目录的 `index.html` 已内联全部 Three.js 场景脚本、样式和真实海滨音频，可直接静态托管：

- **GitHub Pages**：进入仓库 `Settings -> Pages`，选择 `Deploy from a branch` -> `main` -> `/ (root)` 保存即可。
- **Vercel**：直接导入本仓库即可自动作为静态站点部署，无需额外构建配置。

## 本地开发与重新构建

```bash
npm install
npm run build   # 重新生成根目录 index.html 与 public/index.html
npm run dev     # 本地预览 http://127.0.0.1:3456
```
