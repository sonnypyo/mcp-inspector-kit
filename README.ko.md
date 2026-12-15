# MCP Inspector Kit

도구 목록이나 응답 형식이 그대로여도 잘못된 값을 돌려줄 수 있습니다. 기대하는 값과 오류 여부를 JSON으로 적고 브라우저, CLI, CI에서 같은 조건으로 확인합니다.

[데모](https://sonnypyo.github.io/mcp-inspector-kit/) · [설치 파일](https://github.com/sonnypyo/mcp-inspector-kit/releases/tag/v0.1.0) · [전체 사양](README.md#write-a-case) · [기여 안내](CONTRIBUTING.md)

## 1분 체험

1. 데모에서 **Missing field**를 누르면 두 번째 응답에서 `exact` 필드가 사라져 한 건이 실패합니다.
2. **Wrong status**에서는 중복 입력을 거부해야 하는 도구가 성공을 반환합니다. 응답 문구가 같아도 검사에 실패합니다.
3. **Passing suite**에서 두 탭을 열고 각각 **Save**로 저장하세요. JSON을 수정했다면 **Run checks**로 다시 검사합니다. 예제를 바꾸면 편집 내용이 초기화됩니다.

브라우저는 합성 응답을 로컬에서 처리하며 서버를 실행하거나 입력값을 전송하지 않습니다. **Save**는 열린 파일의 내용 전체를 저장합니다. **Export report**는 공개 가능한 검사 ID와 결과를 저장합니다.

## 설치 및 실행

Node.js 22 이상과 npm을 준비합니다. 빈 폴더에서 실행합니다. 마지막 명령은 앞서 저장한 두 파일이 필요합니다.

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

## 실제 서버와 연결

[Everything 예제](examples/everything.json)는 Node.js **24 이상**에서 에코, 덧셈, 필수 인자 누락을 확인합니다. [caniglass 예제](examples/caniglass.json)는 v2.0.0의 카탈로그와 추천 결과, 잘못된 입력 두 가지를 확인합니다.

```sh
npm install --ignore-scripts --save-exact @modelcontextprotocol/server-everything@2.4.1
"$kit" check node_modules/mcp-inspector-kit/examples/everything.json -- ./node_modules/.bin/mcp-server-everything stdio
```

`list`와 `check`는 `--` 뒤에 적은 프로그램을 실제로 실행합니다. `check`는 파일 변경이나 외부 통신이 가능한 도구도 호출할 수 있습니다. 서버와 검사 파일을 검토하고 비밀값이 없는 격리 환경에서 실행하세요. 임시 홈 디렉터리만으로 격리되지는 않습니다. `--auto`는 프로토콜 탐색용 서버를 추가로 실행할 수 있습니다.

`expect.isError`에 예상 오류 여부를 적고 `checks`에 JSON Pointer와 비교 조건을 넣습니다. `equals`는 값, `type`은 자료형, `length`는 길이, `contains`는 문자열 포함 여부, `absent`는 필드 부재를 비교합니다. 종료 코드는 모두 통과하면 0, 응답 불일치면 1, 잘못된 입력이나 연결 실패 등은 2입니다. 시간 초과는 예상한 도구 오류로 인정되지 않습니다.

개발 브랜치에서는 텍스트, 이미지, 오디오, 리소스, 리소스 링크의 필수 필드와 바이너리 데이터의 Base64 인코딩을 검사합니다. CLI는 BOM이 붙은 UTF-8 JSON을 읽고 잘못된 UTF-8은 오류로 처리합니다.

공식 MCP Inspector와 별개로 운영되는 MIT 라이선스 프로젝트입니다. 외부 서버를 상대로 실행한 예제는 자체 호환성 검증입니다.
