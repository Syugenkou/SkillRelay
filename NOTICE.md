# Components and attribution

SkillRelay is an independent integration. The names of supported clients identify interoperability only. Client applications, subscriptions and accounts are not distributed.

- [Node.js](https://nodejs.org/dist/v24.24.0/) and [Python](https://www.python.org/downloads/windows/) are distributed with notices in the Windows release. The Node license is in runtime/NODE-LICENSE.txt and Python's license is in runtime/care/python.
- [Sentence Transformers MiniLM](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2), [Xenova ONNX export](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) and Tokenizers use Apache 2.0. See [inference notices](runtime/care/vendor/NOTICE.txt) and the [license](runtime/care/vendor/license.txt).
- NumPy, PyYAML and ONNX Runtime are accompanied by their distribution notices. PyYAML is loaded from the original wheel as pure Python.
- The skill validator comes from OpenAI Codex skill-creator. See runtime/care/vendor/license.txt.
- [codex-app-server-mcp](https://github.com/4714407/codex-app-server-mcp) is included with local changes to routing and launch paths. Its [MIT license](runtime/codex-app-server-mcp/LICENSE) is preserved.
- The project interoperates with [AionUi](https://github.com/iOfficeAI/AionUi) via its local history format and MCP. The AionUi desktop program is separate.

Third-party licenses apply to their respective components. Public access to this repository does not grant an additional license for original project materials.
