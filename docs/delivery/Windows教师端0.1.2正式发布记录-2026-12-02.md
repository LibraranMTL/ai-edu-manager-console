# Windows 教师端 0.1.2 正式发布记录

2026-12-02 发布 Windows 教师端 0.1.2（版本码 3）。用户确认 Windows 主机 r3 和教师端 r3 已通过真机测试。正式安装包在已验收教师端源码上增加版权标识和开源字体。配套主机采用真机验收时的同一文件，作为独立下载提供。

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `AI-edu-manager-teacher-terminal-Windows-0.1.2-Setup.exe` | 105532977 | `E17935C12541D70F5105E4AECB5DB6A381DA6C1912889B65F741277103C48382` |
| `AI-edu-manager-console-Windows-0.24.6-r8-teacher-r3.exe` | 102900041 | `64C6B8275136F893B3B27D75E4054137B834306F9F6F8B8E9257C6760C59540B` |

教师端界面底部和 Windows 可执行文件版权字段均显示「版权所有 © 嘉玛蓝(北京)科技有限公司」。应用内置 Noto Sans SC 2.004，保留原作者声明和 SIL Open Font License 1.1，许可证位于安装目录的 `resources/licenses`。中英文下载页自托管该字体的 WOFF2 子集及许可证。Edge 实测两个下载页加载了本地托管的字体，安装链接及宽窄视口均通过核对。

正式构建提交为 `9c4c1b7`。54 项定向测试和 TypeScript 检查通过，正式版通过隔离环境配对、档案与报告、上传回执、MCP 和撤销回归。安装包解出的 26 个运行文件与实测构建匹配。两份 Windows 文件均未签名，最终教师安装向导未在另一台实机重跑。

生产服务器为青岛 `i-m5e6r68cl11nbh2y0o6z`。中英文下载页、两处版本清单和网页字体资源的公网正文哈希与发布文件一致。两个 EXE 均返回 HTTP 200 和预期长度。常规主机下载仍为 0.24.5。服务端回退备份位于 `/www/backup/edu-windows-teacher-012-20261202`，暂存目录已清理。

[中文下载页](https://www.greatbg.com/education/download.html) · [English downloads](https://www.greatbg.com/education/download-en.html) · [网页字体许可证](https://www.greatbg.com/education/assets/downloads-noto-sans-sc-ofl.txt)
