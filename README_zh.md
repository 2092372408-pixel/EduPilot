<p align="right"><a href="README.md">English</a> · <strong>简体中文</strong></p>

# Orikite 知鸢

**把讲义变成一门课。** 在电脑上导入 PDF 或课件，按章节学，换到手机接着读。遇到难点可以问 AI 导师，也可以从内置课程开始，边学边练。

**[打开网页版](https://edupilot.online/?lang=zh) · [看 48 秒演示](https://edupilot.online/edupilot-zh.mp4?v=3) · [下载 Windows / macOS](https://github.com/2092372408-pixel/Orikite/releases/latest) · [试学反馈](https://github.com/2092372408-pixel/Orikite/issues/new?template=learning_feedback.yml)**

[![导入讲义、同步课程、练习和复习，换到手机续学、创建计划和打卡](docs/demos/learning-journey-zh.gif)](https://edupilot.online/edupilot-zh.mp4?v=3)

## 先试一节

1. 点首页的课程卡片，读例题，再点「做随堂练习」。每题都能立即看解析。讲义和随堂题无需 API Key。
2. 在「本次试学」查看结果，点答错的小节重新练习。访客记录只在本页保留，刷新后清空。使用 Microsoft 或 Google 登录后，新作答才会计入账号。
3. 想用 AI 导师时再配置自己的模型密钥。Orikite 不收取订阅费，验证密钥和模型调用可能产生服务商费用。

| 内置课程 | 你会练什么 | 小节 / 题目 |
| --- | --- | --- |
| Python 编程入门 | 读懂变量、条件判断和循环 | 7 / 15 |
| 西班牙语入门 | 从自我介绍到点单、问价和结账 | 6 / 12 |
| 一元微积分 | 用小车的运动理解变化率、切线和位移 | 6 / 12 |
| 生物学 | 追踪碳进入植物、能量沿食物链传递的过程 | 6 / 12 |
| 社会调查方法 | 识别抽样偏差，改写诱导性问题，核对回复率 | 6 / 12 |

五门中英双语课程和访客答题属于本分支新增功能。官网部署后可用，已发布的 v2.5.1 安装包不包含这次更新。新增四门课由知鸢编写，课程库里的高校与出版机构资源供延伸阅读。

> 想用自己的资料？在电脑上打开「我的课件 → 选择学习资料」，核对章节后点「创建并同步」。读完第一节，点「完成本节，继续」。在手机上打开「我的课件」，就能从第二节接着读。

<details>
<summary>登录、跨端同步与对话技巧</summary>

原 EduPilot，网址仍为 **[edupilot.online](https://edupilot.online/?lang=zh)**。请继续使用原来的登录方式访问课程和进度。

**选择是否开启 AI。** 可以跳过配置，先体验课程。要用 AI 时，选择服务商和模型，再选「仅保存在本机」或「加密保存到云端」，粘贴密钥并验证。使用引导可以跳过，也能从账号菜单重新打开。

**在另一台设备继续。** 用同一登录平台和账号进入。即使邮箱地址相同，Microsoft 和 Google 账号也不会自动合并。

- 在侧栏切换「课程大纲」和「历史对话」。编辑并重发自己的消息会创建分支，点击「原对话」即可返回。学习进度由同一课程的各分支共享。仅存本机的旧消息从编辑处开始新对话，附件不会随编辑重发。
- Skill 库默认开启「自动选择 Skill」，根据提问匹配内置教学方式。可随时关闭，手动选择优先，自己导入的 Skill 需要手动启用。
- 在「对话 → Skill」选择分步教学、换种讲法、追问论证、系统排错或写作修改。点「导入 Skill」可预览并保存 Markdown 或纯文本，点输入框上方的 × 停用。
- 自定义指令按账号留在当前设备，启用后随问题发送给所选模型。Skill 只使用文本指令，暂停联网和工具调用。课程库中的延伸阅读在原站打开，外站进度独立保存。

[手机网页版](https://edupilot.online/mobile/?lang=zh) · [桌面安装与升级](docs/桌面启动与退出说明.md)

</details>

## 学习界面

<p align="center">
  <a href="https://edupilot.online/?lang=zh"><img src="docs/screenshots/web/desktop-home-zh.png" width="76%" alt="电脑网页版学习主页，显示课程、下一步和学习日历"></a>
  <a href="https://edupilot.online/mobile/?lang=zh"><img src="docs/screenshots/web/phone-home-zh.png" width="21.85%" alt="手机网页版首页，可继续练习或打开我的课件"></a>
</p>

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

### 从源码运行

准备 Node.js 22 或更新版本和 Python 3。在项目根目录执行以下命令。

```sh
npm ci
npm start
```

打开 [本地学习主页](http://127.0.0.1:8787/)，在首页点课程卡片。本地模式保存到当前电脑。详见[贡献指南](CONTRIBUTING.md)和[路线图](ROADMAP.md)。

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
