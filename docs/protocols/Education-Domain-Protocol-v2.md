# Education Domain Protocol v2

> 协议标识：`edu-manager.education-domain.v2`  
> 生效日期：2026-12-09  
> 目标：允许 AI 从持续采集的材料自动发布正式成长画像，不要求逐条人工审核。

## 1. 对象与知识语义

Student、LearningProject、GrowthEvidence、LearningReport 和 EducationPolicy 的对象 Schema 仍为 v1；本次改变的是 Claim 发布规则。既有 ID、物理路径、旧审核历史和知识引擎合同不迁移。

Claim 必须区分 `fact`、`report`、`observation`、`inference` 和 `recommendation`。AI 根据材料形成的成长画像属于 `inference`，即使正式发布也不得展示为事实、诊断或永久学生标签。每条依据保留学生 ID、来源 URI、原文片段、观察时间和来源主体。

## 2. 正式发布的两条路径

`confirmed` 表示可进入正式报告的 Claim；发布方式由 `publication.mode` 区分。

### 人工发布

旧路径保持：`review.status=approved`，审核角色为学生、家长、教师或管理员，并记录 `reviewerId`、`reviewedAt`。画像级结论仍需至少两个不同来源 URI 和反例检查。旧版已确认记录的兼容与补审规则不变。

### AI 自动发布画像

允许 `publication.mode=automatic` 的 Claim 无人工审核直接进入 `confirmed`，但只限 `scope=profile` 且 `epistemicType=inference`。发布前由确定性校验器检查：

1. `publication` 记录 `publisherRole=agent`、`publisherId`、`publishedAt`、`modelId`、`policyVersion`；不得伪造人类审核身份。
2. 至少两条非 `agent_inference` 的一手材料，明确绑定当前学生，来自不同 `sourceUri` 和不同 `sourceGroupId`，有可核对摘录和落在本次观察期内的时间；最早与最晚观察相隔至少七天。不同照片若属于同一次活动，应使用同一来源组。
3. `validFrom`、`validTo` 标明观察期，`expiresAt` 晚于发布时间；到期后须重新计算或退出当前画像，不沿用过期结论。
4. `confidence` 为 `medium` 或 `high`；低置信度、仅有一次表现、来源不足或没有观察机会时保持 `candidate`。没有证据不等于零分或“Not Yet”。
5. `counterEvidenceReviewed=true`，并提供 `counterEvidenceCheck={status:'completed',checkedAt,unresolvedCount:0}`；检查时间在观察期结束后、发布前。存在未解决的相反证据时保持 `candidate`，待后续材料自动重算；不生成日常人工审核任务。
6. 发布和报告必须显示“AI 生成的推断”、观察期、证据覆盖、来源和有效期，并提供纠正、申诉、撤回与历史版本入口。自动发布不授权系统给出医疗诊断。

AI 可以自动提取观察、提议量表级别、对照该维度年龄色带并生成报告；确定性校验器决定能否正式发布。底层知识引擎不能自行绕过校验。年龄只依据已确认的出生日期或人工登记的年龄阶段；无法确定时不作精确年龄对照。量表版本、评分规则版本和材料处理模型版本应随画像记录，以便重算和追溯。

## 3. 年龄和角色

低龄儿童仍采用适龄说明、监护人可查看与纠正的界面。v1 中 `guardianConfirmation=required` 指人工发布路径的确认规则；在 v2 自动发布路径中，不构成逐条发布审批。产品启用、资料采集和共享权限仍按各自授权策略执行。Agent 不是人类审核人，只能以 `publication.publisherRole=agent` 发布符合第 2 节条件的推断。

## 4. 纠正、撤回和兼容

沿用 `correction`、`appeal`、`supersede`、`revoke` 治理事件。新材料到来、证据被撤回、学生归属改变或模型与量表版本更新时，重新评估相关画像；旧版本保留审计记录。人工纠正是可用入口，不是日常发布前置步骤。

旧成长模型中的能力汇总只是派生视图，不能因 v2 放开 AI 发布便直接变成正式画像；须重新形成独立 Claim，并通过本协议的证据与发布校验。旧 `confirmed` 记录不会被自动补写 AI 发布元数据或改变历史含义。

实现入口：`electron/education-domain-protocol.cjs`。本次仅更新协议和发布校验；自动采集、评分、存储、报告展示与到期重算需要在产品接入任务中实现并验收。
