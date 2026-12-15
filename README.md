# MCP Inspector Kit

Catch a tool that returns the wrong answer even when its schema still looks right. Write a small JSON case, replay a saved response in the browser, then run the same case against a trusted stdio server in CI.

[Try a missing field](https://sonnypyo.github.io/mcp-inspector-kit/) · [한국어 안내](README.ko.md) · [Releases](https://github.com/sonnypyo/mcp-inspector-kit/releases) · [Contribute](CONTRIBUTING.md)

![Editable JSON on the left and ten checks against three synthetic responses on the right](https://raw.githubusercontent.com/sonnypyo/mcp-inspector-kit/main/docs/preview.png)

In the playground, select **Wrong status**. The duplicate-input case fails because the tool claimed success. Select **Passing suite**, then **Save** each tab to try the same two files locally. The browser uses synthetic data and cannot launch a server. **Save** includes everything in that tab. **Export report** includes public case IDs and outcomes only.

## Install

Use Node.js 22+ and npm in a clean directory. The public release needs no GitHub login or registry account.

```sh
base=https://github.com/sonnypyo/mcp-inspector-kit/releases/download/v0.1.0
curl -fsSLO "$base/mcp-inspector-kit-0.1.0.tgz"
curl -fsSLO "$base/SHA256SUMS"
shasum -a 256 -c SHA256SUMS
npm install --ignore-scripts ./mcp-inspector-kit-0.1.0.tgz
kit=./node_modules/.bin/mcp-inspector-kit
"$kit" demo
"$kit" replay suite.json responses.json --format markdown
```

The last command uses the two files saved above. A checksum detects a mismatched download. Pin a reviewed digest separately for reproducible CI.

## Run a server

Everything after `--` is an explicit executable and arguments. Only use servers, suites and inputs you have reviewed. **Tools can change files or contact external services.** This runner starts real processes as your user. A fresh temporary home and suppressed child stderr reduce accidental leakage but provide no sandbox. Use an isolated runner without secrets or privileged mounts.

For an independent integration, use Node.js **24+** for the [Everything reference server](https://github.com/modelcontextprotocol/servers/tree/main/src/everything). These cases use echo, arithmetic and a deliberately missing operand. This is a compatibility check run by this project.

```sh
npm install --ignore-scripts --save-exact @modelcontextprotocol/server-everything@2.4.1
server=./node_modules/.bin/mcp-server-everything
"$kit" list -- "$server" stdio
"$kit" check node_modules/mcp-inspector-kit/examples/everything.json --format markdown -- "$server" stdio
```

For a catalog search, install the [Can I Glass? v2.0.0 release](https://github.com/sonnypyo/caniglass/releases/tag/v2.0.0) in the same project. Its [four cases](examples/caniglass.json) freeze a specific catalog snapshot. Update them deliberately when the data changes.

```sh
"$kit" check node_modules/mcp-inspector-kit/examples/caniglass.json -- ./node_modules/.bin/caniglass-mcp
```

| Command | Behavior |
| --- | --- |
| `demo` | Evaluate embedded responses without a process |
| `replay suite.json responses.json` | Check a local object keyed by case ID |
| `list -- command args` | Start a server and print tool names as JSON |
| `check suite.json -- command args` | Discover tools and call cases sequentially in one session |

Reports support `--format text`, `markdown` or `json`. Use `--timeout-ms 5000` to set a per-request timeout between 100 and 60000 ms. The default SDK handshake uses `initialize`. Opt into `--auto` for protocol discovery, which can launch a second short-lived server. The runner accepts up to 32 pages and 4096 distinct tools. It stops after a call exception. A server may continue work after a timeout.

## Write a case

```json
{
  "version": 1,
  "cases": [{
    "id": "echo",
    "tool": "echo",
    "arguments": {"message": "hello"},
    "expect": {
      "isError": false,
      "checks": [
        {"path": "/content", "length": 1},
        {"path": "/content/0/type", "equals": "text"},
        {"path": "/content/0/text", "contains": "hello"}
      ]
    }
  }]
}
```

Save as `suite.json` and pair with this `responses.json` for `replay`.

```json
{"echo":{"content":[{"type":"text","text":"Echo: hello"}]}}
```

- Each case needs a distinct public `id`, a `tool` name, an `arguments` object, an explicit `isError` expectation and a `checks` array. A valid tool result with omitted `isError` means success. An expected rejection requires a real tool error result.
- On the development branch, replay checks the required fields of text, image, audio, resource and resource link blocks. It checks Base64 encoding without interpreting media. The CLI accepts UTF-8 JSON with or without a BOM and rejects malformed UTF-8.
- Use a [JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901) and one operator per check. The empty pointer means the whole result. Escape `~` as `~0` and `/` as `~1`. No expressions execute.
- `equals` uses structural JSON equality. `type` accepts string, number, integer, boolean, array, object or null. `contains` matches a nonempty case-sensitive substring. `length` counts array entries or Unicode code points. `absent: true` distinguishes a missing field from null.
- A replay expects an MCP result object with a `content` array, not a JSON-RPC envelope. Replay checks basic shape and your assertions. The live client also applies its SDK protocol checks. Use purpose-built conformance tooling for full specification coverage.
- Limits are 64 cases, 32 checks per case, 48 JSON nesting levels in a suite and 512 characters per pointer. CLI and browser inputs are capped at 256 KiB for the suite and 4 MiB for responses. The stdio buffer limit is 4 MiB.
- Exit **0** means all passed, **1** means a response mismatched, **2** means invalid input, missing tools, transport or execution errors. Report `#1` refers to the first user check. Arguments, expected values, paths, actual results and child logs are omitted. Keep public IDs free of personal data.

## Add to CI

Commit a reviewed suite and a lockfile with the verified dependency. Run only against a server you trust. This step assumes a trusted checkout and Node.js have already been configured.

```yaml
- run: npm ci --ignore-scripts
- name: Exercise local tools
  run: |
    ./node_modules/.bin/mcp-inspector-kit check cases.json --format markdown -- node server.js >> "$GITHUB_STEP_SUMMARY"
```

The Node API exports `runSuite(suite, { command, args, timeoutMs, auto })`, `listTools(options)`, `formatReport(report, format)` and the portable `validateSuite`, `evaluateCase` and `replay` functions. Import `mcp-inspector-kit/browser` for the pure evaluator.

Independent MIT project built with the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk). The [official Inspector](https://github.com/modelcontextprotocol/inspector) is a separate project. No affiliation or external adoption is implied.
