# Windows 0.25.2 外部连接学生范围本地候选

## 交付范围

- 豆包电脑版、千问办公和 Kimi Work 的新连接使用主机已保存的学生访问模式，不再在建连时固定一名学生。百度搭子保持现有固定学生范围。
- 旧固定学生连接可在“外部 Agent 连接器”原位选择“改用全局学生范围”。连接凭据和客户端配置继续使用；旧会话版本失效，重新打开后按当前访问模式查询。
- 范围扩大时撤去旧连接的写入权限；全局范围新连接仅开放读取。逐次查询仍由主机校验目标学生、学生排除规则、项目授权和撤权状态。
- 豆包 CLI 增加 `students` 查询，插件 Skill 已更新；已安装在豆包客户端的插件仍需更新，客户端实际查询未在本轮重复验收。

## 验证结果

| 检查 | 结果 |
|---|---|
| 豆包、千问/Kimi 连接与权限专项测试 | 49/49 通过 |
| Windows 完整回归 | 525 项中 524 项原始通过；1 项旧手册仍写 0.24.10，修正为现行正式版 0.25.1 后单项测试 8/8 通过 |
| TypeScript 类型检查、英文资源审计、资源审计、下载页一致性 | 通过；英文审计 0 错误 |
| 本地构建和包内检查 | 通过；源码、暂存运行时、包体密钥扫描均 0 发现；包内资源审计通过 |

## 候选产物

- EXE：`release/windows/candidates/external-scope-r1/AI-edu-manager-console-Windows-0.25.2-external-scope-r1.exe`，99,752,469 字节，SHA-256 `1FF95E904725C5A49DF1AED71952C8EBA15FDBE77CB11F30D041762AE2BB9818`。
- ZIP：同目录 `AI-edu-manager-console-Windows-0.25.2-external-scope-r1.zip`，99,761,836 字节，SHA-256 `69384B158E30B1068B153DB67A7AA177E53965DB4E1D2D599AB3B70CBE9F3CD2`。
- 构建审计：同目录 `AI-edu-manager-console-Windows-0.25.2-external-scope-r1-build-audit.json`，源码提交 `c83032682e90d353ce9a33384bfe2af40ba77621`，源码状态干净。

两个包均低于 100 MB 目标，但高于 95 MB 提醒线。EXE 的 Authenticode 状态为 `NotSigned`。本轮未安装候选到正式数据环境，未改变既有授权账本、客户端插件或公网版本清单；正式清单仍为 Windows 0.25.1。Kimi 客户端真实调用按先前要求跳过。
