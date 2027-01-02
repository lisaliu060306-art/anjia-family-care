# 安家 · 家庭健康档案

给家里老人整理检查报告和医嘱的网页应用。档案加密保存在自己的设备上；AI 识别和问答需要主动开启。

*An encrypted, local-first family health record app with AI report scanning and a records assistant.*

## 2.0 改了什么

| | 原版 | 现在 |
|---|---|---|
| **报告识别** | 浏览器内 Tesseract OCR，表格被拆成散乱文字 | 视觉大模型逐行转录成可编辑的化验表格，并自动找出需要核对的数字 |
| **AI 助手** | 关键词规则，外加只能读 1,250 字的 Qwen3 0.6B | Qwen4-Max（或 Claude Opus 5.6）回答一般健康问题，也阅读相关记录，可追问。档案内容标出处；用通义千问时还会在权威医学网站上搜索，并列出来源 |
| **不联网时** | 同上 | 仍可用：PP-OCRv6 中文识别引擎在本机运行，按表头位置还原表格 |

识别后程序会再检查一遍，不只相信模型：箭头与参考区间是否一致、小数点是否可疑、是否与 PDF 自带文字一致。助手的回答里若出现档案中没有的数字，会明确提示。

密码、加密方式和 `.anjia` 备份格式没有变，**原版导出的备份可以直接恢复**。

## 从原网站搬过来

网页数据跟着网址走，换了网址不会自动带过来。

1. 在原网站：设置与备份 → 导出加密备份
2. 在新网站：设置与备份 → 恢复备份，选择该文件，输入原来的密码
3. 确认记录和附件都在之后，再停用原网站

已有的旧记录可以打开「编辑记录」→「重新识别原件」，用新模型再读一遍。

## 在自己电脑上运行

需要 Node.js 20.12 或更新版本。

```bash
npm install
cp .env.example .env    # 填写 AI_API_KEY 和 AI_ACCESS_CODE
npm run dev
```

打开终端里显示的地址，在「设置」中输入访问码并开启 AI。不填密钥也能用，只是没有 AI。

## 微信小程序（中国大陆，不需要 VPN）

见 [wechat/README.md](wechat/README.md)。

## 放到网上

**香港服务器（中国大陆家人用推荐）**：买一台 2 GB 内存以上的 Ubuntu 服务器，防火墙放行 80 和 443，把域名解析到服务器 IP，然后在服务器上运行：
```bash
git clone https://github.com/lisaliu060306-art/anjia-family-care.git
cd anjia-family-care && sudo bash deploy/install.sh
```
脚本会询问域名和 API Key，自动申请 HTTPS 证书，并显示给家人的访问码。更新时运行 `git pull && sudo bash deploy/install.sh`。

**Vercel**：导入这个仓库，在 Environment Variables 填入 `AI_PROVIDER`、`AI_API_KEY`、`AI_ACCESS_CODE`，然后部署。

**其他服务器**：
```bash
docker build -t anjia .
docker run -d -p 8787:8787 --env-file .env anjia
```
必须通过 HTTPS 访问（`localhost` 除外），否则浏览器不允许加密。放在 Nginx 等反向代理后面时，设置 `TRUST_PROXY=true`，并让代理用真实地址覆盖 `X-Real-IP`、用原域名覆盖 `X-Forwarded-Host`。

**GitHub Pages（免费，无 AI）**：本机识别、档案检索、加密保存和备份都可用；AI 需要能运行服务器的地方，例如 Vercel 免费版。更新页面：`npm run build` 后把 `dist` 发布到 `gh-pages` 分支。

## 选择模型

| `AI_PROVIDER` | 默认模型 | 密钥 |
|---|---|---|
| `qwen`（默认） | `qwen4-max` | [阿里云百炼](https://help.aliyun.com/zh/model-studio/get-api-key) |
| `doubao` | `doubao-seed-2-1-pro-260915` | [火山方舟](https://console.volcengine.com/ark)，需先在「开通管理」开通该模型 |
| `anthropic` | `claude-opus-5-6` | [Claude Console](https://platform.claude.com) |
| `openai` | 自行填写 | 任何 OpenAI 兼容接口 |

- 百炼控制台若给出业务空间专属地址，填到 `AI_BASE_URL`。
- 想让资料完全不出家门：在家里电脑上运行一个支持图片的开源模型，设 `AI_PROVIDER=openai`，并填 `AI_BASE_URL`、`AI_SCAN_MODEL`、`AI_CHAT_MODEL`。
- 其他选项见 `.env.example`。

## 资料会去哪里

- 默认一切只在本机。档案用 AES-256-GCM 加密，密码不会上传，也**无法找回**。
- 开启 AI 后：上传时，报告图片（包括图上的姓名）发给模型服务商；提问时，发送问题、称呼和相关记录的文字，其中身份证号、手机号先隐去。
- 本项目服务器只转发，不写入磁盘，也不记录内容。服务商如何保留数据，以其条款为准。
- 每次上传或提问都能改选「仅本机」。归为「症状照片」的图片不会发送。

## 局限

AI 和 OCR 都会出错，数字请对照原件。应用不判读影像，不作诊断，也不指导用药。紧急情况请拨打 120。

## 代码结构

```
src/lib/vault.js     加密存储与备份
src/lib/logic.js     化验解析、核对、检索、回答检查（纯函数，有测试）
src/lib/reader.js    图片与 PDF 读取、AI 识别
src/lib/ocr-*.js     本机中文识别（PP-OCRv6，模型在 models/）
src/lib/table.js     按文字位置还原化验表格
src/ui/              界面
server/              AI 转发：访问码、提示词、模型适配
api/                 Vercel 入口
tests/               npm test
```
