# Orikite community launch kit

[Web app](https://edupilot.online/) · [English demo](https://edupilot.online/edupilot-en.mp4?v=3) · [中文演示](https://edupilot.online/edupilot-zh.mp4?v=3) · [Desktop installers](https://github.com/2092372408-pixel/Orikite/releases/latest) · [Feedback](https://github.com/2092372408-pixel/Orikite/issues/new?template=learning_feedback.yml)

## Web beta

Use the lesson links below after the new web build is deployed. Verify each link in a signed-out browser on desktop and mobile first. The v2.5.1 installers predate these courses. The four additions are original Orikite lessons. Their external readings are separate resources.

### 中文学习社区

**只采访图书馆里的人，能知道全校同学每周读多久吗？**

我们给知鸢做了一节可以直接答题的社会调查课。读一个例子，试着找出抽样的问题，选完就能看解析。想换个口味，也可以试试西语点单、用小车理解微积分，或者看看植物里的碳从哪儿来。

[试学社会调查方法](https://edupilot.online/?lang=zh&lesson=survey-intro&utm_source=community) · [试学西班牙语](https://edupilot.online/?lang=zh&lesson=spanish-intro&utm_source=community)

随堂题不用登录，也不用模型密钥。试完后想听听你的感受，尤其是哪一道题的解析还没讲清楚。点页面里的「使用反馈」就能告诉我们。

### 微信群

我们在做知鸢，可以把自己的课件按章节整理，在电脑上学完一节，换手机继续。想请大家帮忙试一节[微积分短课](https://edupilot.online/?lang=zh&lesson=calculus-intro&utm_source=wechat)。不用注册，看完例题做两道题就能看到解析。如果有哪一步不知道该点哪里，欢迎告诉我们。

### Developers

**Show HN – Orikite, a bilingual study workspace with graded lessons**

I built Orikite to keep my lecture notes, practice and review in one place. Try [a short biology lesson](https://edupilot.online/?lang=en&lesson=biology-intro&utm_source=hn) without an account or model key. A guest quiz runs in the browser. Signed-in practice is graded on the server and saved by course. AI tutoring uses your own provider key and may incur charges.

The [source](https://github.com/2092372408-pixel/Orikite) includes the Node.js course registry, SQLite progress tracking, lesson retrieval and LangGraph tutoring workflows. It is available under the [EduPilot Noncommercial Source License](../../LICENSE). I'd especially like feedback on switching languages mid-course and picking up a lesson on a second device.

### 中文开发者社区

知鸢这次把五门中英双语课程放进同一套课程目录。讲义、练习、检索和进度共用知识点 ID。你可以从[课程定义](../../server/data/starters.js)看到一节课怎样进入[试学页面](../../public/study-course.js)，再到[学习服务](../../server/agent/core.js)核对服务端判分。欢迎试一下切换语言、重复提交或错题重练，遇到问题可以[提 Issue](https://github.com/2092372408-pixel/Orikite/issues/new?template=bug_report.yml)。

## GitHub Topics proposal

Suggested topics to review and set in repository settings:

`ai-learning`, `ai-education`, `ai-tutor`, `learning-assistant`, `langgraph`, `rag`, `knowledge-graph`, `electron`, `desktop-app`, `local-first`

GitHub topic slots are limited. Prefer the most accurate and discoverable terms; do not add unrelated tags.

## External curated-list submission drafts

### Awesome Learning with AI

Suggested category: **Practise and get tested** or **Follow a path**, depending on the maintainer's judgment.

Suggested entry:

- **[Orikite](https://github.com/2092372408-pixel/Orikite)**: A web and desktop learning workspace that turns personal study materials into structured courses, guides learners through preview, study and review, and checks understanding with executable Python practice and progress tracking. `self-hosted`

Why it fits: the list's stated criteria prioritize tools that let learners manipulate something or test what they know. Orikite's executable diagnostic exercises and review flow are the strongest fit. Do not describe it as a browser tool.

### Awesome LangGraph & LangChain Ecosystem

Suggested category: **Workplace & Productivity** or another category the maintainer recommends.

Suggested entry:

| Project | Description | GitHub Stars |
|---|---|---|
| [2092372408-pixel/Orikite](https://github.com/2092372408-pixel/Orikite) | Bilingual web and desktop learning workspace using LangGraph-based workflows, material-grounded study, executable Python practice, and a personal knowledge graph | ![GitHub stars](https://img.shields.io/github/stars/2092372408-pixel/Orikite?style=social)<br>![Last commit](https://img.shields.io/github/last-commit/2092372408-pixel/Orikite) |

Before submitting, verify the current LangGraph implementation and the target list's inclusion rules. Keep the description under 200 characters if the maintainer requires it.

## Maintainer checklist before external submissions

- [ ] Confirm the current license and rights to all original code and assets.
- [ ] Complete any approved license transition before describing the repository as MIT / Apache-2.0.
- [ ] Confirm third-party notices and model terms remain accurate.
- [ ] Ensure the latest release links and screenshots work.
- [ ] Submit only to lists whose scope and contribution rules genuinely fit.
- [ ] Do not ask maintainers or users for artificial Stars, votes, or endorsements.
