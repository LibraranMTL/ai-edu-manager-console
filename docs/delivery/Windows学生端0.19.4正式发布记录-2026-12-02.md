# Windows 学生端 0.19.4 正式发布记录

2026-12-02 发布 Windows 学生端 0.19.4，版本码 244。Codex 和 WorkBuddy 可在学生端一键配置。共享终端的只读查询限本次登录学生的教育档案和学习轨迹，退出立即撤销。本次仅切换 Windows 学生端的安装版、便携版及下载入口。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `AI-edu-manager-student-terminal-Windows-0.19.4-Setup.exe` | 87323724 | `F02DDE6755BB78C15C91113B528CAB02F3CCF4EF24E3B4755FA98996252BDA33` |
| `AI-edu-manager-student-terminal-Windows-0.19.4.exe` | 87012001 | `BF766D8200AE7983F6CA95429259D4111B3E2685CEB098F6601B45F5F5595FB8` |

正式构建提交为 `c1217c6`。与 r2 候选比对，封包内 186 个文件中只有包元数据 `package.json` 不同。正式安装包解出的 45 个文件与实测构建一致。104 项定向测试、TypeScript 检查和正式包隔离环境回归通过。安装包未签名。另一台学生电脑与真实 Codex、WorkBuddy 对话仍待复验。

生产实例为青岛 `i-m5e6r68cl11nbh2y0o6z`。中英文下载页及站点和客户端两份版本清单均通过公网 HTTP 200 和正文哈希验证，两个正式 EXE 的公网下载状态和长度与本地工件一致。0.19.3 的安装版和便携版仍可下载。

服务器回退备份位于 `/www/backup/edu-windows-student-0194-20261202`。发布暂存目录已清理。

[中文下载页](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html)
