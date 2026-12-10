# Windows 0.25.2 外部连接学生范围 r2 本地候选

## 本轮修改

- 从千问办公、百度搭子、Kimi Work 的连接卡片中删除“允许受控新增资料与草稿写入”和“允许直接改写已有档案”两个勾选项；豆包连接卡片继续不显示改写授权勾选项。
- 百度搭子的新连接改为复用外部 Agent 全局授权：`session_bound` 按会话选学生，`all_authorized_students` 每次读取指定目标学生。新连接仅开放读取，沿用本机 Streamable HTTP 传输。
- 旧百度固定学生连接可原位切换到全局学生范围，保留连接身份、本机凭据与客户端配置；旧会话版本失效，原有写入权限撤去，授权历史记录切换原因。旧连接在用户切换前维持原范围。

## 验证

| 项目 | 结果 |
|---|---|
| 豆包、千问、百度、Kimi 连接专项测试 | 51/51 通过；覆盖百度会话绑定、全局跨学生查询、无目标拒绝、写入拒绝、旧连接迁移及 HTTP 配置复用 |
| 类型检查、英文资源审计、资源审计、下载页一致性 | 通过；英文资源审计 0 错误 |
| 本地构建、包内资源和密钥扫描 | 通过；源码及包体密钥扫描均 0 发现 |

## 产物与边界

- EXE：`release/windows/candidates/external-scope-r2/AI-edu-manager-console-Windows-0.25.2-external-scope-r2.exe`，99,750,511 字节，SHA-256 `3E50F6ABD1A6C3C18B7B01A6F293BD9AF62A1A8822F713B470F19BA130A2F92B`。
- ZIP：同目录 `AI-edu-manager-console-Windows-0.25.2-external-scope-r2.zip`，99,760,061 字节，SHA-256 `740EB913976C5BAF39D41B9CBCDF1973FEB2CCEB6D28487C3B31C9E4656AE991`。
- 包体低于 100 MB 目标，高于 95 MB 提醒线；EXE 的 Authenticode 状态为 `NotSigned`。
- 构建基于干净源码提交 `a8b07da`。正式下载和更新清单仍指向 Windows 0.25.1；本轮未安装到正式资料环境，也未更新豆包客户端插件或复测 Kimi 客户端。
