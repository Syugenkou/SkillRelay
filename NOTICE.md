# Components and attribution

SkillRelay is an independent integration. The names of supported clients identify interoperability only. Client applications, subscriptions and accounts are not distributed.

- [Node.js](https://nodejs.org/dist/v24.24.0/) and [Python](https://www.python.org/downloads/windows/) are distributed with notices in the Windows release. The Node license is in runtime/NODE-LICENSE.txt and Python's license is in runtime/care/python.
- [Sentence Transformers MiniLM](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2), [Xenova ONNX export](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) and Tokenizers use Apache 2.0. See [inference notices](runtime/care/vendor/NOTICE.txt) and the [license](runtime/care/vendor/license.txt).
- NumPy, PyYAML and ONNX Runtime are accompanied by their distribution notices. PyYAML is loaded from the original wheel as pure Python.
- The skill validator comes from OpenAI Codex skill-creator. See runtime/care/vendor/license.txt.
- [codex-app-server-mcp](https://github.com/4714407/codex-app-server-mcp) is included with local changes to routing and launch paths. Its [MIT license](runtime/codex-app-server-mcp/LICENSE) is preserved.
- The project interoperates with [AionUi](https://github.com/iOfficeAI/AionUi) via its local history format and MCP. The AionUi desktop program is separate.

## 设计参考

- [ThreadKeeper](https://github.com/po4erk91/thread-keeper) 的 Curator 与 Caliper 提供了行为对照、候选先评估再应用的思路。SkillRelay 用原版、停用和候选三组结果逐项比较。
- [Hermes Agent Curator](https://github.com/NousResearch/hermes-agent/blob/main/agent/curator.py) 提供了技能整理、归档、恢复与保留人工控制的参考。本项目采用本机预览和版本核对。
- [MCP-SKILL-RULES](https://github.com/JuryBu/MCP-SKILL-RULES_packages) 提供了组织 MCP、技能和协作规则的参考。SkillRelay 将可选连接与本地技能目录分开配置。

以上为设计参考，未把这三个项目作为安装依赖。第三方组件遵循各自许可证。SkillRelay 原创部分适用 [非商业许可](LICENSE)，商业使用须取得作者事先书面许可。
