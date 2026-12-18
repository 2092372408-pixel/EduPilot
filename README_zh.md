<p align="right"><a href="README.md">English</a> · <strong>简体中文</strong></p>

# Orikite 知鸢

原 EduPilot，网址仍为 **[edupilot.online](https://edupilot.online/?lang=zh)**。请继续使用原来的登录方式访问课程和进度。

**[下载 Windows / macOS 桌面版](https://github.com/2092372408-pixel/Orikite/releases/latest) · [安装与升级](docs/桌面启动与退出说明.md)**

**从想学的主题开始。** 在课程库里找一门公开课，导入自己的讲义，或直接向导师提问。内置 Python 课程提供自动判题和知识图谱。

- 在侧栏切换「课程大纲」和「历史对话」。编辑并重发自己的消息会创建分支，点击「原对话」即可返回。学习进度由同一课程的各分支共享。仅存本机的旧消息从编辑处开始新对话，附件不会随编辑重发。
- Skill 库默认开启「自动选择 Skill」，根据提问匹配内置教学方式。可随时关闭，手动选择优先，自己导入的 Skill 需要手动启用。
- 在「对话 → Skill」选择分步教学、换种讲法、追问论证、系统排错或写作修改。点「导入 Skill」可预览并保存 Markdown 或纯文本，点输入框上方的 × 停用。
- 自定义指令按账号留在当前设备，启用后随问题发送给所选模型。Skill 只使用文本指令，暂停联网和工具调用。课程库在原站打开资源，外站进度独立保存。

**[打开电脑网页版](https://edupilot.online/?lang=zh)　·　[打开手机网页版](https://edupilot.online/mobile/?lang=zh)**

打开浏览器即可使用，无需下载安装，Orikite 不收取使用费。**AI 辅导按需开启**，需要自己的 API Key。验证密钥与后续调用可能产生模型服务商的费用。

**[播放中文版 · 音乐与字幕 · 48 秒](https://edupilot.online/edupilot-zh.mp4?v=3)　·　[English demo](https://edupilot.online/edupilot-en.mp4?v=3)**

[![导入讲义、同步课程、练习和复习，换到手机续学、创建计划和打卡](docs/demos/learning-journey-zh.gif)](https://edupilot.online/edupilot-zh.mp4?v=3)

<p align="center">
  <a href="https://edupilot.online/?lang=zh"><img src="docs/screenshots/web/desktop-home-zh.png" width="76%" alt="电脑网页版学习主页，显示课程、下一步和学习日历"></a>
  <a href="https://edupilot.online/mobile/?lang=zh"><img src="docs/screenshots/web/phone-home-zh.png" width="21.85%" alt="手机网页版首页，可继续练习或打开我的课件"></a>
</p>

## 第一次使用

1. **用 Microsoft 或 Google 登录。** 首次授权会自动创建学习账号。也可以先浏览只读示例，登录后再练习和保存进度。
2. **选择是否开启 AI。** 可以跳过配置，先体验课程。要用 AI 时，选择服务商和模型，再选「仅保存在本机」或「加密保存到云端」，粘贴密钥并验证。使用引导可以跳过，也能从账号菜单重新打开。
3. **试一道 Python 选择题。** 打开「练习」，选完答案看解析。不理解某个概念，可以去图谱看看它依赖哪些基础，再从学习报告里找出需要复习的内容。
4. **在另一台设备继续。** 用同一登录平台和账号进入。即使邮箱地址相同，Microsoft 和 Google 账号也不会自动合并。

> 想用自己的资料？在电脑上打开「我的课件 → 选择学习资料」，核对章节后点「创建并同步」。读完第一节，点「完成本节，继续」。在手机上打开「我的课件」，就能从第二节接着读。

### 电脑网页版 · [edupilot.online](https://edupilot.online/?lang=zh)

| 把资料整理成课 | 对照讲义学习 |
| --- | --- |
| ![确认课件名称、章节和保存方式](docs/screenshots/web/desktop-review-zh.png) | ![在阅读器打开第一节](docs/screenshots/web/desktop-reader-zh.png) |
| 先核对课程名和拆分出的章节，再决定仅存本机还是加密同步。 | 左侧选章节，右侧看原文。「用本节提问」会先生成草稿，确认发送后才把摘录交给模型服务商。 |

| AI 对话 | 随堂练习 |
| --- | --- |
| ![围绕当前知识点提问的 AI 导师页面](docs/screenshots/web/desktop-chat-zh.png) | ![Python 选择题与即时反馈](docs/screenshots/web/desktop-quiz-zh.png) |
| 试着问「请用生活中的例子解释变量赋值，再出一道题让我试试」。 | 内置 Python 选择题和答题解析无需配置密钥。 |

| 看懂知识之间的联系 | 决定下一步复习什么 |
| --- | --- |
| ![Python 知识图谱及选中节点的前置关系](docs/screenshots/web/desktop-map-zh.png) | ![学习报告中的课程覆盖情况与答题记录](docs/screenshots/web/desktop-report-zh.png) |
| 沿箭头查看 Python 知识点的先修关系。导入的课件可以查看章节结构。 | 对照知识点覆盖情况、错题和复习建议，选择下一项任务。 |

### 手机网页版 · [edupilot.online/mobile/](https://edupilot.online/mobile/?lang=zh)

在首页接着读已同步的课件，用底部导航切换对话和练习。「我的」里可以查看打卡日历和学习报告、切换语言、管理 API Key。

| 我的课件 | 接着读第二节 | AI 对话 | 随堂练习 | 个人中心 |
| --- | --- | --- | --- | --- |
| ![云端课件](docs/screenshots/web/phone-sync-zh.png) | ![第二节讲义](docs/screenshots/web/phone-reader-zh.png) | ![手机 AI 对话](docs/screenshots/web/phone-chat-zh.png) | ![答题与解析](docs/screenshots/web/phone-quiz-zh.png) | ![打卡日历与个人中心](docs/screenshots/web/phone-profile-zh.png) |

在首页选好日期，添加一条学习计划。完成后勾选任务，或点「今日打卡」，就能在日历上看到今天的记录。

演示使用示例账号和两种浏览器布局。导入的讲义展示阅读与跨端续学，自动判分的题目和先修关系图来自内置 Python 课程。

## 按需接入 AI

电脑端从左下角账号菜单进入「API 密钥管理」，手机端在「我的」里打开。请选择签发密钥的开发者平台。聊天产品的会员订阅不能直接代替 API Key。

每家服务商都将推荐模型排在首位并默认选中。你可以改选列表里的其他模型，或选「自定义模型 ID」，输入服务商提供的对话模型 ID。以后点「切换模型或密钥」，同一服务商、同一保存位置下，密钥栏留空就可以沿用之前的密钥。

| 服务商 | 默认推荐模型 | 申请密钥 |
| --- | --- | --- |
| Google Gemini | `gemini-3.1-flash-lite` | [Google AI Studio](https://aistudio.google.com/apikey) |
| Anthropic Claude | `claude-haiku-5-5` | [Claude 控制台](https://platform.claude.com/settings/keys) |
| Kimi 国内版 | `kimi-k3` | [Kimi 开放平台](https://platform.kimi.com/console/api-keys) |
| 智谱 GLM 国内版 | `glm-4.7` | [智谱开放平台](https://open.bigmodel.cn/usercenter/apikeys) |
| DeepSeek | `deepseek-v4-flash` | [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) |
| 通义千问国内版 | `qwen-plus` | [阿里云百炼](https://bailian.console.aliyun.com/) |
| OpenAI | `gpt-4.1-mini` | [OpenAI 开发者平台](https://platform.openai.com/api-keys) |

保存前会发送一次简短的验证请求。若验证失败，请检查平台及地区、账号能否调用该模型、余额或额度是否足够。请勿在聊天或 GitHub Issue 中粘贴密钥。

<details>
<summary>查看本机和云端两种保存方式</summary>

![API Key 配置页，密钥输入框为空](docs/screenshots/web/desktop-keys-zh.png)

同一浏览器优先使用本机密钥。移除本机密钥后，如果账号保存了云端密钥，就会恢复使用它。验证与调用模型时，Orikite 服务器会处理密钥。要彻底撤销密钥，请在签发平台停用。

</details>

## 资料与隐私

- **文件导入**支持 PDF、DOCX、PPTX、Markdown、TXT 和 JSON。每次最多 8 个文件，单个不超过 10 MiB，合计不超过 20 MiB。扫描件请先做文字识别。
- **仅存本机**的课件保留在当前浏览器。两种保存方式都在设备上解析文件，原文件不上传。清除浏览器数据前请备份原件。
- **创建并同步**会加密上传课程名、章节标题和提取的讲义。讲义可能包含原件的全部可提取文字。每个账号有 5 MiB 云课件空间，阅读需要联网登录。
- **学习进度**在两种方式下都会同步。账号还会同步学习计划、练习记录和每段对话最近 10 条消息。更早的消息和笔记留在原设备。

[隐私政策](https://edupilot.online/privacy.html?lang=zh) · [服务条款](https://edupilot.online/terms.html?lang=zh) · [反馈问题](https://github.com/2092372408-pixel/Orikite/issues)

## 技术实现

本页介绍网页版。桌面版还支持本地单机模式，资料保存在这台电脑上。如需跨设备学习，请在两台设备上使用同一个云端账号。

| 层次 | 实现 |
| --- | --- |
| 浏览器 | 电脑与手机分别布局，JavaScript、本地文档解析、IndexedDB 和 Web Crypto |
| 服务端 | Node.js、SQLite、按账号隔离的存储，以及 Google 和 Microsoft 身份认证 |
| AI 辅导 | LangGraph 与文本 ReAct 循环、课程资料检索、按服务商适配的 Chat Completions 请求 |
| 部署 | AWS EC2 和 Docker，管理端单独限制访问 |

[参与贡献](CONTRIBUTING.md) · [安全说明](SECURITY.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

## 版权与引用

Copyright © 2026 Qiu Yanzihan。项目采用 [EduPilot Noncommercial Source License 1.0](LICENSE)，允许在许可证规定的条件下用于个人及非商业用途。再分发时请保留许可证和相关声明，并注明修改。第三方内容遵循各自许可。

引用网页版时可使用以下格式。

> Qiu, Y. (2026). *Orikite* [Web 应用]. https://edupilot.online/

```bibtex
@misc{qiu2026orikite,
  author = {Qiu, Yanzihan},
  title  = {{Orikite}},
  year   = {2026},
  url    = {https://edupilot.online/},
  note   = {Web application. Source repository: https://github.com/2092372408-pixel/Orikite}
}
```

如需复现实验，请注明访问日期或所用的具体提交版本。
