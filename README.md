# API 图像测试平台

一个纯前端的图像接口测试页面，可直接部署到 GitHub Pages。

## 安全说明

- 代码里不包含任何 API Key。
- 页面只在浏览器本地读取用户输入的 API Key。
- API Key 保存在当前浏览器的 `localStorage` 中，不会提交到仓库。
- 公开部署时，请让体验者自行输入测试 Key，避免使用主账号 Key。

## GitHub Pages 部署

将本目录提交到 GitHub 仓库后，在仓库设置中开启 Pages：

1. 进入仓库 `Settings`。
2. 打开 `Pages`。
3. `Build and deployment` 选择 `Deploy from a branch`。
4. Branch 选择 `main`，目录选择 `/root`。
5. 保存后等待 GitHub 生成访问链接。
