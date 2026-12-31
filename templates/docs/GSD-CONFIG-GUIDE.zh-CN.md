# GSD 启动前配置指南（极简扫盲）

> **什么时候读这份文档**：在执行 `/gsd-new-project`（或 `/gsd-onboard`）**之前**花 3 分钟扫一遍，选好自己舒服的节奏与质检档位，避免立项时看不懂英文选项一路选默认、做到一半才觉得别扭。

---

## 1. 先搞懂两个关键问题：写在哪？会不会被覆盖？

### 配置放在哪？
| 文件位置 | 生效范围 | 什么时候改 |
| --- | --- | --- |
| **`~/.gsd/defaults.json`**（用户主目录） | **本机所有新项目**（全局默认） | **立项前配一次**，以后每次开新项目自动继承，不用重配 |
| **`.planning/config.json`**（当前项目内） | **仅当前项目**（覆盖全局默认） | **立项之后**，针对某个项目或某个阶段随时微调 |

### 先配好再跑 `/gsd-new-project`，会不会覆盖我的配置？
- **把配置写在 `~/.gsd/defaults.json`：绝对不会覆盖，推荐这样做。**
  - Open-GSD 生成项目配置时按三层合并：`系统内置默认` ← **`~/.gsd/defaults.json`** ← `你在立项现场明确改动的那几项`。
  - 只要 `~/.gsd/defaults.json` 里存了你的核心偏好，跑 `/gsd-new-project` 到偏好设置一步时，系统会直接把你的配置列出来并问你选哪一项：
    - 选 **`Use as-is`** → 直接沿用你配好的全部选项，跳过整串英文问答；
    - 选 **`Modify some settings`** → 只修改你点名的那几项，其余全部原样保留。
- **不要在跑 `/gsd-new-project` 之前手动创建 `.planning/config.json`。**
  - 虽然工具不会覆盖已存在的 `.planning/config.json`，但如果你提前手写了一个不完整的文件，立项流程会跳过完整默认字段初始化。正确顺序是：**立项前配 `~/.gsd/defaults.json`；立项后再按需微调当前项目的 `.planning/config.json`**。

---

## 2. 真正需要你关心的 11 个开关（其余 30+ 项保持默认即可）

Open-GSD 配置文件里有 40 多个字段，绝大多数是第三方搜索 API 或底层默认参数，平时根本不用碰。你只需要看懂下面 **4 张表**：

### 表 A：语言与工具兼容（2 项，建议首次即配好）
| 配置键 | 人话含义 | 可选值 | 选了之后的真实体感 |
| --- | --- | --- | --- |
| `response_language` | 问答、规划和子代理用什么语言和你对话 | `"zh-CN"` / `"Simplified Chinese"` / `null`（默认英文） | 设为中文后，新开阶段和子代理全程中文沟通，不会突然切回英文 |
| `workflow.text_mode` | 提问时用“聊天编号文本”还是“交互选项卡片” | `true`（纯文本编号）/ `false`（交互卡片） | **用 Codex 强烈建议设 `true`**（防止选项卡片回合结束消失点不了）；Antigravity 按个人习惯选 |

### 表 B：开发节奏与你的参与度（4 项，最影响使用体感）
| 配置键 | 人话含义 | 可选值 | 选了之后的真实体感 |
| --- | --- | --- | --- |
| `mode` | 单条命令内部要不要步步暂停等你点“继续” | `"interactive"`（步步确认） / `"yolo"`（自动放行常规确认） | `interactive` 控制最细但容易产生确认疲劳；`yolo` 省掉琐碎弹窗，**仍保留**代码评审、安全检查与最终验收 |
| `workflow.discuss_mode` | 需求讨论阶段（`/gsd-discuss-phase`）谁先出题 | `"discuss"`（AI 逐项采访你） / `"assumptions"`（AI 先给完整默认草案你来改） | 对需求还不熟时选 **`"assumptions"`**（从“写作文”变成“批改作业”）；自己想法极清晰时选 `"discuss"` |
| `workflow.auto_advance` | 跑完一步后，要不要自动接力跑完下一步（规划 → 施工） | `false`（每步停下等你发下一条命令） / `true`（自动连跑到底） | 设为 `true` 可彻底摆脱“新开会话复制命令”，但会**跳过大部分中途人工审计划环节**（高不确定性或主观视觉方向确认仍会保留轻草图刹车）；想每阶段都亲眼审完计划再编码就留 `false` |
| `granularity` | 一个阶段切分成多少个小计划 | `"coarse"`（粗：2–4 阶段，每阶段 1–3 计划） / `"standard"`（中） / `"fine"`（细） | 中小项目或 MVP 选 **`"coarse"`**，避免一个简单功能被拆得太碎；大型复杂工程再选 `standard` / `fine` |

### 表 C：代码质量护栏（3 项，质量优先时建议全开 `true`）
| 配置键 | 人话含义 | 关闭的风险 / 开启买到的价值 |
| --- | --- | --- |
| `workflow.code_review` | 阶段写完代码后，自动拉独立视角查 Bug | **强烈建议 `true`**。专门抓重复提交、边界漏校验、线上配置缺陷等“页面点不出来的暗坑” |
| `workflow.security_enforcement` | 自动做权限与安全边界核验 | **强烈建议 `true`**。专门拦截越权访问、未登录直连敏感链接、危险输入等事故 |
| `workflow.verifier` | 阶段完工后，逐条对照目标验证代码真做到了没 | **强烈建议 `true`**。防止 AI 偷工减料、漏掉验收条件或只写了假实现 |

### 表 D：按项目大小取舍的重文档步骤（2 项，想降耗时优先调这里）
| 配置键 | 人话含义 | 什么时候开 `true` / 什么时候关 `false` |
| --- | --- | --- |
| `workflow.pattern_mapper` | 规划前额外扫一遍仓库风格并写一份模式测绘文档 | 大型存量老项目建议 `true`；几千行以内的小新项目可设 **`false`**（AI 直接读源码即可，省时间与 token） |
| `workflow.research` | 每阶段规划前先做一轮技术调研并写调研报告 | 引入陌生第三方库、新架构或高风险模块时开 **`true`**；常规 CRUD / 表单 / 界面微调阶段可改 **`false`** |

> 其余 `brave_search`、`firecrawl`、`ship`、`git`、`hooks` 等 30 余项按默认留空即可；需要时随时可在当前项目的 `.planning/config.json` 中单独调整。

---

## 3. 常见场景搭配参考（帮你快速拿主意）

配置没有唯一标准答案，而且**可以按阶段随时改**（比如 Phase 1 摸索用 A，Phase 2 熟了换 B）：

| 你的当前场景 | 推荐组合 | 背后逻辑 |
| --- | --- | --- |
| **陌生领域摸索 / 需求还不清晰，但路线图想亲自把关** | `mode: "interactive"` + `discuss_mode: "assumptions"` + `auto_advance: false` + 质量护栏全 `true` | 靠 AI 先出假设草案降低提问门槛，立项与切换阶段仍留刹车门 |
| **需求已想清，质量优先但不想陪跑琐碎确认（最常用）** | `mode: "yolo"` + `discuss_mode: "assumptions"` + `granularity: "coarse"` + 质量护栏全 `true` | 讨论时你定死业务边界，施工自动推进少打扰，把精力留给阶段末亲手验收成品 |
| **讨厌反复复制命令、希望讨论拍板后一口气出成品** | 上一行基础上再开 `auto_advance: true` | 讨论通过后自动串联规划、编码与尾段质检；记得用 `docs/OPERATIONS.md` 亲眼上手验收 |
| **自己对业务极熟、每个细节都想亲自定规矩** | `mode: "yolo"` + `discuss_mode: "discuss"` + `auto_advance: false` | 讨论阶段由你主导定规矩，施工阶段免打扰交付 |

---

## 4. `/gsd-new-project` 现场英文问答速查表

如果立项时还没写 `~/.gsd/defaults.json`（或选择了重新配置），Open-GSD 会在现场依次问下面这几个英文问题，直接对照含义选即可：

| 现场出现的英文标题 | 对应配置键 | 人话解释与怎么选 |
| --- | --- | --- |
| **Mode** (`YOLO` / `Interactive`) | `mode` | 要不要每小步都停下来问你“继续吗”（见表 B） |
| **Granularity** (`Coarse` / `Standard` / `Fine`) | `granularity` | 任务切多细；中小项目和试点选 `Coarse` |
| **Execution** (`Parallel` / `Sequential`) | `parallelization` | 互不依赖的计划要不要并行跑；通常选 `Parallel` 更快 |
| **Git Tracking** (`Yes` / `No`) | `commit_docs` | 要不要把 `.planning/` 规划文件提交进 Git；个人/团队留档选 `Yes` |
| **Research** (`Yes` / `No`) | `workflow.research` | 每阶段前要不要先写技术调研报告（见表 D） |
| **Plan Check** (`Yes` / `No`) | `workflow.plan_check` | 写代码前要不要先独立审查一遍计划防遗漏；质量优先选 `Yes` |
| **Verifier** (`Yes` / `No`) | `workflow.verifier` | 写完后要不要逐条核对验收目标；质量优先选 `Yes` |
| **Compact Content** (`No` / `Yes`) | `workflow.compact_content` | 是否压缩系统提示词省上下文；常规选 `No`，超长会话或超大型仓库再选 `Yes` |
| **AI Models** (`Adaptive` / `Standard tier` / `Inherit`) | `model_profile` | 子代理用什么模型；**在 Codex / Antigravity 中通常选 `Inherit`（沿用当前对话模型）或 `Adaptive`** |
| **Executor** (`Allow installed executors` / `gsd-executor only`) | `workflow.agent_hint_routing` | 是否允许按计划路由到已安装的专用执行代理；保持默认 `Allow installed executors` 即可 |

---

## 5. 怎么动手配置（不用背 JSON 语法）

决定好上面各表的选择后，直接选一种最顺手的方式即可：

1. **推荐：让 AI 帮你写入全机默认（立项前只需做 1 次）**
   在任意对话中直接把你选好的项用自然语言告诉 AI，例如：
   > `请帮我更新 ~/.gsd/defaults.json（保留已有字段，只合并以下设置）：中文回复、text_mode 开启、mode 设为 yolo、granularity 设为 coarse、discuss_mode 设为 assumptions、auto_advance 设为 false、code_review / security_enforcement / verifier 全开、pattern_mapper 关闭。改完后把最终文件内容列给我核对。`
2. **项目立项后的随时微调**：
   - 运行 `/gsd-settings`（Codex 用 `$gsd-settings`）交互调整；
   - 或直接编辑当前项目的 `.planning/config.json`（也可直接用中文让 AI 帮你改其中某一项）。
