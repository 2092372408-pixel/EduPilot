<p align="right"><strong>English</strong> · <a href="README_zh.md">简体中文</a></p>

# Orikite

**Turn a stack of lecture notes into a course.** Import a PDF or slide deck on your computer, work through it chapter by chapter and pick up on your phone. Ask an AI tutor when you get stuck, or start with a built-in lesson.

**[Open the web app](https://edupilot.online/?lang=en) · [Watch the 48-second demo](https://edupilot.online/edupilot-en.mp4?v=3) · [Download for Windows / macOS](https://github.com/2092372408-pixel/Orikite/releases/latest) · [Send feedback](https://github.com/2092372408-pixel/Orikite/issues/new?template=learning_feedback.yml)**

[![Turn notes into a course, practice, review your progress and resume on mobile](docs/demos/learning-journey-en.gif)](https://edupilot.online/edupilot-en.mp4?v=3)

## Try your first lesson

1. Pick a course card, read a worked example and select **Try the quiz**. Every answer comes with an explanation. Built-in lessons and quizzes need no API key.
2. Open **Your trial** to see your results and revisit mistakes. Guest results disappear on reload. Sign in with Google or Microsoft to save new answers to your account.
3. Connect your own model key when you want AI tutoring. Orikite has no subscription fee. Your provider may charge for key verification and model requests.

| Built-in course | What you will practice | Lessons / questions |
| --- | --- | --- |
| Python Intro | Trace variables, decisions and loops | 7 / 15 |
| Beginner Spanish | Introduce yourself, order at a café and ask for the bill | 6 / 12 |
| Single-variable calculus | Use a moving car to explore rates, tangents and displacement | 6 / 12 |
| Biology | Follow carbon into a plant and energy through a food chain | 6 / 12 |
| Social research methods | Spot sampling bias, rewrite leading questions and check response rates | 6 / 12 |

The five-course bilingual library and guest quizzes are new in this branch. They require a web deployment and are absent from the v2.5.1 installers. Orikite authored the four new short courses. External university and publisher links are further reading.

> Want to study your own notes? On your computer, open **My courses → Choose files**. Review the sections and choose **Create and sync**. Finish the first section, then open **My courses** on your phone. The next section is ready there.

<details>
<summary>Sign-in, device sync and chat tips</summary>

Formerly EduPilot. Keep using **[edupilot.online](https://edupilot.online/?lang=en)** and your original sign-in method to access your courses and progress.

**Skip AI setup or connect a provider.** Choose *This device only* or *Encrypted cloud* before verifying your key. You can return to **Manage API keys** from your profile. The quick tour is skippable and can be replayed.

**Switch devices.** Sign in with the same provider and account. Microsoft and Google accounts stay separate even if they share an email address.

- Switch between Outline and Chat history in the sidebar. Edit and resend a message to start a branch. Choose Original to return. Branches share course progress. Device-only messages start a fresh chat at the edit. Attachments are not resent.
- Automatic skill selection is on by default. Turn it off in the Skill library or choose a skill to override it. Only built-in skills are matched automatically.
- In Chat, open **Skill** to learn step by step, rephrase a concept, test your reasoning, debug a problem or revise your writing. Import Markdown or plain text, review the instructions and choose **Use in this chat**. Tap × above the input to stop.
- Imported skills stay on this device for your account. The active instructions travel with each question to your chosen model. Skills are text only and pause tools and web search. External courses open on their providers’ sites, where progress stays.

[Mobile web](https://edupilot.online/mobile/?lang=en) · [Desktop setup (中文)](docs/桌面启动与退出说明.md)

</details>

## A look inside

<p align="center">
  <a href="https://edupilot.online/?lang=en"><img src="docs/screenshots/web/desktop-home-en.png" width="76%" alt="Desktop Web with the current course, next topic and study calendar"></a>
  <a href="https://edupilot.online/mobile/?lang=en"><img src="docs/screenshots/web/phone-home-en.png" width="21.85%" alt="Mobile Web with Resume practice and My courses"></a>
</p>

### Desktop Web · [edupilot.online](https://edupilot.online/?lang=en)

| Organize your material | Study a section |
| --- | --- |
| ![Review the detected sections and storage choices](docs/screenshots/web/desktop-review-en.png) | ![Read the first section in the course reader](docs/screenshots/web/desktop-reader-en.png) |
| Check the course title and sections before saving. Choose local storage or encrypted sync. | Read alongside the outline. **Ask about this section** prepares a draft. Review the excerpt before sending it to your provider. |

| Ask your tutor | Check your understanding |
| --- | --- |
| ![AI tutor with topic-specific prompts](docs/screenshots/web/desktop-chat-en.png) | ![A Python multiple-choice question with immediate feedback](docs/screenshots/web/desktop-quiz-en.png) |
| Try “Explain assignment with a real-life example, then ask me one question.” | Use the built-in Python questions and explanations without a key. |

| Explore the map | Plan your review |
| --- | --- |
| ![Python prerequisites and the selected concept](docs/screenshots/web/desktop-map-en.png) | ![Learning report showing topic coverage and practice results](docs/screenshots/web/desktop-report-en.png) |
| Follow prerequisite links in Python or open an imported course’s section outline. | Check topic coverage, mistakes and suggested review tasks. |

### Mobile Web · [edupilot.online/mobile/](https://edupilot.online/mobile/?lang=en)

Open a synced course on the go. The bottom tabs take you to Home, Chat, Practice and Account. Use Account for the study calendar, report, language and API key settings.

| My courses | Resume reading | AI tutor | Practice | Account |
| --- | --- | --- | --- | --- |
| ![Synced course](docs/screenshots/web/phone-sync-en.png) | ![Section two on mobile](docs/screenshots/web/phone-reader-en.png) | ![Mobile tutor](docs/screenshots/web/phone-chat-en.png) | ![Answer feedback](docs/screenshots/web/phone-quiz-en.png) | ![Calendar and profile](docs/screenshots/web/phone-profile-en.png) |

Add a study block from Home. Check in to light up today on the calendar and see your streak.

The walkthrough uses a sample account and two browser layouts. The imported notes demonstrate reading and sync. The graded exercises and prerequisite map shown are from the built-in Python course.

## Connect AI when you need it

Open **Manage API keys** from the desktop account menu or mobile Account tab. Select the service that issued your developer key. A consumer chat subscription does not replace an API key.

Each provider starts with a recommended model. Pick another from the list or choose **Custom model ID** and enter the exact chat model ID from the provider. To switch models later, select **Edit model or key**. Leave the key field blank to reuse the saved key for that provider and storage location.

| Provider | Recommended by default | Get a key |
| --- | --- | --- |
| Google Gemini | `gemini-3.1-flash-lite` | [Google AI Studio](https://aistudio.google.com/apikey) |
| Anthropic Claude | `claude-haiku-5-5` | [Claude Console](https://platform.claude.com/settings/keys) |
| Kimi · China | `kimi-k3` | [Kimi Platform](https://platform.kimi.com/console/api-keys) |
| GLM · China | `glm-4.7` | [BigModel](https://open.bigmodel.cn/usercenter/apikeys) |
| DeepSeek | `deepseek-v4-flash` | [DeepSeek Platform](https://platform.deepseek.com/api_keys) |
| Qwen · China | `qwen-plus` | [Alibaba Cloud Model Studio](https://bailian.console.aliyun.com/) |
| OpenAI | `gpt-4.1-mini` | [OpenAI Platform](https://platform.openai.com/api-keys) |

Model access depends on the provider, region and account. Orikite sends a short verification request before saving. If it fails, check the issuing platform, model access and remaining balance. Never paste your key into a conversation or GitHub issue.

<details>
<summary>See the device and encrypted cloud options</summary>

![The two API key storage choices, with an empty key field](docs/screenshots/web/desktop-keys-en.png)

A device key takes priority in that browser. Removing it reactivates a saved cloud key, if present. Orikite processes the key on the server when verifying it or contacting the provider. To revoke it completely, disable it at the provider.

</details>

## Files and privacy

- **Import** PDF, DOCX, PPTX, Markdown, TXT or JSON. Select up to eight files, 10 MiB each and 20 MiB combined. Scans need text recognition first.
- **Keep on this device** leaves the course here. The original files are processed locally in either mode. Keep a backup before clearing browser data.
- **Create and sync** encrypts and uploads the course title, headings and extracted notes, which may include the full text. The cloud course allowance is 5 MiB per account. Reading requires a connection and sign-in.
- **Progress** syncs in either mode. The account also syncs plans, practice records and the latest 10 messages per conversation. Earlier messages and notes stay on the original device.

[Privacy policy](https://edupilot.online/privacy.html?lang=en) · [Terms of service](https://edupilot.online/terms.html?lang=en) · [Report a problem](https://github.com/2092372408-pixel/Orikite/issues)

## How it works

This guide describes the hosted service. The desktop app can also run locally. Local courses stay on that computer. For cross-device study, use the same cloud account on both devices.

| Layer | Implementation |
| --- | --- |
| Browser | Separate desktop and mobile layouts, JavaScript, local document parsing, IndexedDB and Web Crypto |
| Service | Node.js, SQLite, per-account storage and Google / Microsoft sign-in |
| Tutoring | LangGraph and a text-based ReAct loop, retrieval over course materials and provider-specific Chat Completions settings |
| Deployment | Docker on AWS EC2, with separate access controls for administration |

See [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

### Run from source

Install Node.js 22 or later and Python 3. From the repository root, run the following commands.

```sh
npm ci
npm start
```

Open [the local app](http://127.0.0.1:8787/) and pick a course on Home. Local mode keeps progress on this computer. See [Contributing](CONTRIBUTING.md) and the [Roadmap](ROADMAP.md).

## Copyright and citation

Copyright © 2026 Qiu Yanzihan. The [EduPilot Noncommercial Source License 1.0](LICENSE) permits personal and noncommercial use under its conditions. Retain the license and notices when redistributing, and identify your changes. Third-party works keep their own licenses.

To cite the hosted service, use the following format.

> Qiu, Y. (2026). *Orikite* [Web application]. https://edupilot.online/

```bibtex
@misc{qiu2026orikite,
  author = {Qiu, Yanzihan},
  title  = {{Orikite}},
  year   = {2026},
  url    = {https://edupilot.online/},
  note   = {Web application. Source repository: https://github.com/2092372408-pixel/Orikite}
}
```

For reproducible work, include the access date or the specific commit you used.
