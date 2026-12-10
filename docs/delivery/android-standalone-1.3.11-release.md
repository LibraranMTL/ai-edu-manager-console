# Android单机版1.3.11正式发布与真机验收

日期：2026-12-10。版本：**1.3.11 / versionCode45**。包名：`com.qxmatrix.edumanager.standalone`。

## 修复内容

- 首页学生摘要、标准年级、资料数量与等待/处理中/自动恢复状态、学习闭环、五维学情及来源标记、项目入口和统计图提示使用英文资源，动态名称和来源正文保持原文。
- 学前成长、生涯导航组合入口和档案折叠菜单按界面语言显示；补全固定工具按钮、无年级提示和展开/折叠无障碍说明。
- 单机成长阅读页正确显示“本机计算结果”和本机报告空态，读取失败不再提示更新配对主机。共享阅读器默认仍使用主机说明，其他端现有安装包未替换。
- 学前成长报告语言选择器显示Simplified Chinese/English；界面、学习、报告生成语言继续分别设置，原有报告和摘录不改写。本次未生成或修改学生报告、评分和规划。
- 对话框关闭使用Close；升级检查、下载提示和英文发布说明按界面语言显示。

另修复原平台签发公钥遗漏PLATFORM上限导致旧授权被误拒绝的问题，与Windows/云端同一公钥的既有配置一致；在线签发密钥仍限制为ORG。新增两项兼容/越权回归通过，旧授权保留并直接识别。英文操作卡片增加高度，容纳多行标题和说明。

## 真机与数据保留

在华为TAS-AL00/Android12上从原单机版1.3.9/43通过`install -r`覆盖升级到1.3.11/45。原证书、包名、UID、数据目录和首次安装时间一致；从手机拉回的新APK与正式包完整SHA-256一致。原7份学生档案仍可选择，当前学生的8份资料、3个项目和已激活状态保留。未卸载、清空数据、降级或扩大目录授权。

英文首页滚动检查、学生选择与标准年级、学前成长四标签及25个有效指标（1–23、37、38）、90/30/90天观察周期切换、生涯导航五标签和缺资料状态、本机报告空态通过。报告语言选择器只打开核对并取消，未改变报告语言设置。实际发布后的英文“检查版本更新”显示Already the latest version及v1.3.11。原界面语言在验证后恢复中文。

309项Android、学生教师协作与成长本地化合同通过。单机版debug/release单元测试共626次执行通过；正式包编译和原证书v1/v2签名验证通过。

现有学生未提供已评分的持续曲线或阶段/诊断报告历史，本次验证对应空态和规则标签，未声称验证历史报告正文或真实模型全链路。综合性能九项对比未重测，发布清单继续保留`pending_verification`。无特权条件下没有逐字节读取应用私有数据；数据保留依据为原证书、覆盖安装身份及原档案、材料、项目的实际可用性。

## 发布文件

- 文件：`AI-Education-Manager-Android-Standalone-1.3.11.apk`，69,378,073字节。
- SHA-256：`C264F55747AB78286CD4AE310E3DC8F3395838A9C0A64F17386F664AAAE1D262`。
- 原证书SHA-256：`647087C196380BED06FF285A95B29617DC5A31C4977A0C04DDBA895ADC67164F`。
- [正式APK](https://www.greatbg.com/download/AI-Education-Manager-Android-Standalone-1.3.11.apk) · [官网下载](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html)。
- 已同步两份升级清单及中英文下载页、单机手册；其他客户端发布字段保留。服务器文件哈希、属主/组/权限及路由核验通过；操作端公网7个文件的完整SHA-256全部匹配，已清理精确暂存目录，保留回滚备份。
- ECS：`i-m5e6r68cl11nbh2y0o6z`，`cn-qingdao`；回滚备份`/var/backups/edu-standalone1311-20261209-r1`。
- 使用[aliyun-ecs-file-update](C:/Users/bxw00/.codex/skills/aliyun-ecs-file-update/SKILL.md)执行备份、隔离上传、哈希核验和原子发布，清单最后替换。

## English

Standalone 1.3.11 / build 45 completes English home summaries, processing progress, five learning dimensions, student selection and standard grades, growth/career entry points, archive captions and fixed utility actions. Local readers now identify local assessments and local report empty states. Update notes follow the interface language. Original names, source quotations and existing report bodies are preserved; report language is independent of interface language.

The original platform issuer authority is restored consistently with Windows and cloud trust configuration; the online issuer remains limited to ORG. English action cards have room for multiline titles and descriptions.

Original-certificate in-place upgrade from 1.3.9 passed on Huawei TAS-AL00/Android12. UID, data directory and initial installation time remained unchanged. Seven existing student profiles and the current student’s eight materials and three projects remained available. The installed APK hash matched the release. Home scrolling, four preschool tabs, 25 active objectives, period switching, five career tabs and local report empty states passed. 309 contracts and 626 unit-test executions passed.

Populated historical trend curves, saved report bodies, the live model-processing workflow and comprehensive performance comparisons were not exercised. Install over the existing app without uninstalling or clearing data. Other client binaries are unchanged.

Both update manifests, bilingual download pages and standalone manuals are published. All seven canonical public response bodies match their SHA-256 inventory; server ownership/mode and local routing checks passed. The actual app shows the English current-version result after publication. Staging was removed, rollback files retained, and the original Chinese interface restored.
