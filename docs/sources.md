# 接入多个技能来源

每个来源都是一个包含多个技能子目录的本地文件夹。每个子目录有独立的 SKILL.md。默认写入和同步仅针对 Codex 与 Antigravity，附加来源始终只读，不参与自动精简、归档或云端复制。单独使用某个工具时也可运行清单与语义扫描。

## 添加项目或其他工具

安装后在用户目录的 .skillrelay 中新建 sources.json。文件采用 UTF-8。示例中的路径需换成本机实际存在的技能目录，可以只保留一项，也可以继续增加。请使用本地盘绝对路径，目录不能是链接。

~~~json
[
  {"name":"editor","path":"D:/Tools/Editor/skills"},
  {"name":"project","path":"D:/Projects/Example/.agents/skills","shareWithMcp":true}
]
~~~

再次从 Start.cmd 选择 3。清单按来源区分同名技能，例如 editor/image-export 和 project/image-export。入口文件参与格式和语义检查，附加目录中的脚本不执行。名称限小写英文开头、数字和连字符，最长 32 个字符。单个技能目录名应与元数据 name 一致，使用小写英文、数字和连字符。

默认不把附加来源提供给 MCP。显式打开 shareWithMcp 才能通过 memory_skills 阅读，且可用于 memory_route 推荐。只为可信的目录开启，正文可能被交给客户端的模型。移除相应配置项并重新扫描即可取消接入，不触碰源文件。

## 能力边界

其他支持 stdio MCP 的客户端可用同一个本地服务查询已接入的资料。注册 MCP 不意味着会自动导入该工具的历史会话。内置会话解析面向 Codex、Antigravity 和 AionUi，新增格式需要适配。周评估的默认复核组合仍为 Codex 和 Antigravity。第三方客户端不会被自动选作评审员。
