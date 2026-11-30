# 디버깅 기록 (3주차 MVP)

디버깅 이력서(.docx)를 만들기 위한 원본 기록입니다. 오류가 생길 때마다 아래 형식으로 추가합니다.

---

## 1. IAM 역할 생성 실패: 신뢰 정책에 한글 자리 표시가 남음

- **날짜**: 2026-11-30
- **단계**: IAM 역할 `AppSyncGuestbookRole` 생성 (가이드 2-1, 사용자 지정 신뢰 정책)
- **증상**: 마지막 단계에서 **역할 생성**을 누르자 아래 오류가 나고 역할이 만들어지지 않음.
  ```
  역할 AppSyncGuestbookRole을(를) 생성하지 못했습니다.
  The specified value for assumeRolePolicyDocument is invalid. It must contain only printable ASCII characters.
  ```
- **원인 분석**
  - `assumeRolePolicyDocument`는 역할의 **신뢰 정책**을 가리킴 → 권한 정책이 아니라 1단계에 붙여 넣은 신뢰 정책 JSON이 문제.
  - "printable ASCII characters만 가능" → JSON 안에 영문·숫자·기호가 아닌 글자가 있다는 뜻.
  - 가이드의 신뢰 정책에는 `aws:SourceAccount`와 `aws:SourceArn` 두 곳에 `<계정 ID>` 자리 표시가 있었고, 이 "계정"이 한글이라 그대로 붙여 넣으면 ASCII 검사에 걸림.
- **해결**
  - 두 곳의 `<계정 ID>`를 12자리 계정 ID로 바꾼 JSON으로 1단계 신뢰 정책을 다시 붙여 넣고 역할을 생성.
  - 같은 실수를 막기 위해 가이드(`docs/appsync-guide.md`) 맨 위에 이 오류 문구와 원인을 경고로 추가.
- **배운 점**: IAM 정책 문서는 ASCII만 허용한다. 오류 메시지의 필드 이름(`assumeRolePolicyDocument`)을 보면 어느 JSON이 문제인지 바로 좁힐 수 있다.
- **결과**: 수정한 신뢰 정책으로 역할 생성 성공. 이후 AppSync 데이터 소스에서 이 역할을 사용.

---

## 2. 첫 저장 테스트 실패: 테이블 정렬 키 이름 오타 (`createAt`)

- **날짜**: 2026-11-30
- **단계**: AppSync 콘솔 › 쿼리에서 `createMessage` 첫 실행 (가이드 7단계 ①)
- **증상**: `data`가 `null`이고 아래 오류가 돌아옴.
  ```
  "errorType": "DynamoDB:DynamoDbException",
  "message": "One or more parameter values were invalid: Missing the key createAt in the item (Service: DynamoDb, Status Code: 400 ...)"
  ```
- **원인 분석**
  - `errorType`이 `DynamoDB:...` → AppSync 스키마·API 키 문제가 아니라, 요청이 DynamoDB까지 가서 DynamoDB가 거부한 것.
  - 같은 이유로 IAM 역할도 정상이라는 것을 알 수 있음. 권한 문제였다면 `AccessDeniedException`이 먼저 났을 것.
  - "Missing the key **createAt**" → DynamoDB가 기대하는 키 이름이 `createAt`. 리졸버는 키를 `{ pk, createdAt }`로 보내므로, 테이블의 정렬 키가 `createdAt`이 아니라 **`createAt`(d 빠짐)으로 만들어져 있었음**.
  - DynamoDB는 키 이름을 대소문자·철자까지 정확히 비교하고, 만든 뒤에는 키를 바꿀 수 없음.
- **해결 방안 비교**
  - (가) 리졸버를 `createAt`에 맞추기: 저장되는 속성 이름(`createAt`)과 GraphQL 필드(`createdAt`)가 달라져서 응답에서 이름을 바꿔 줘야 하고, 기획서·가이드와도 어긋남.
  - (나) 테이블을 지우고 정렬 키 `createdAt`으로 다시 만들기: 아직 저장된 글이 없어 잃을 데이터가 없음. 테이블 이름이 같으면 IAM 정책(테이블 ARN)과 AppSync 데이터 소스(테이블 이름으로 연결)는 그대로 씀.
  - → (나)를 선택.
- **해결**: `Guestbook` 테이블을 삭제하고 파티션 키 `pk`, 정렬 키 `createdAt`으로 다시 생성. IAM 역할·데이터 소스·리졸버는 손대지 않음. 다시 실행한 `createMessage`가 성공하고, `listMessages`로 조회됨.
- **배운 점**: 오류의 `errorType` 앞부분(`DynamoDB:`)으로 어느 계층에서 실패했는지 먼저 좁힌다. 오류 메시지에 나온 이름은 내가 쓴 이름과 한 글자씩 비교한다.

---

## 3. 기획서와 구현 불일치: AppSync 모드에서 "전체 방명록 수"가 안 보임

- **날짜**: 2026-11-30
- **단계**: 사이트(로컬)에서 AppSync 모드로 방명록 창 확인
- **증상**: 목록과 작성은 정상인데, 기획서 화면 명세 S09에 있는 "전체 방명록 수"가 표시되지 않음. 미리보기 모드에서는 "방명록 N개"가 보였음.
- **원인 분석**
  - `js/guestbook.js`의 `list()`는 미리보기 모드에서는 브라우저에 저장된 전체 개수를 `total`로 돌려주지만, AppSync 모드에서는 `total: null`을 돌려줌.
  - `js/ui.js`는 `total`이 `null`이면 개수 줄을 숨기도록 되어 있어서, 오류 없이 조용히 빠져 있었음.
  - 스키마에도 개수를 돌려주는 필드가 없음. `listMessages`는 20개씩 나눠 가져오므로 목록 길이로는 전체 개수를 알 수 없음.
- **해결**
  - 스키마 `Query`에 `countMessages: Int!` 필드를 추가하고, `pk = "MSG"`를 조회해 개수를 돌려주는 리졸버를 연결. 조회(`Query`) 권한만 쓰므로 IAM 정책은 그대로.
  - `js/guestbook.js`: 방명록 창을 처음 열 때 목록 요청과 **따로** 개수를 요청. 개수 요청이 실패해도 목록은 보이도록 실패를 `null`로 처리.
    - 한 요청에 두 필드를 함께 넣으면, 스키마에 `countMessages`가 없을 때 GraphQL 검증 단계에서 **요청 전체가 실패**해 목록까지 사라짐. 실제로 필드를 추가하기 전에 개수만 따로 호출해 보니 `Validation error of type FieldUndefined: Field 'countMessages' in type 'Query' is undefined`가 났고, 분리한 덕분에 목록은 정상으로 보였음.
  - 구현 중 추가로 찾은 버그: `js/ui.js`가 **더 보기**를 누를 때마다 `total = page.total`로 덮어썼음. AppSync 모드는 첫 페이지에서만 개수를 주므로 더 보기를 누르면 개수 줄이 사라졌을 것. 값이 있을 때만 바꾸도록 수정.
  - 결과: 리졸버 연결 후 방명록 창에 "방명록 3개"가 표시됨. 글을 하나 쓰자 바로 "방명록 4개"로 올라갔고, 창을 닫았다 다시 열어도 서버에서 4개로 받아옴.
  - 참고: 스키마를 저장한 직후 첫 `countMessages` 요청은 여전히 `FieldUndefined`였고, 몇 초 뒤 같은 요청을 다시 보내자 정상(`3`)으로 돌아옴. 코드를 바꾸지 않았으므로 스키마 변경이 반영되기까지의 짧은 지연으로 판단. 스키마를 바꾼 직후 오류가 나면 몇 초 기다렸다가 다시 시험해 볼 것.
- **배운 점**: 오류가 나지 않는 "빠진 기능"은 테스트에서 놓치기 쉽다. 기획서 화면 명세의 항목을 하나씩 대조하며 확인해야 한다. 부가 기능(개수)의 실패가 핵심 기능(목록)을 막지 않도록 요청을 나누는 것이 안전하다.

---

## MVP 테스트 결과 (2026-11-30, 로컬 사이트 → AppSync)

| 항목 | 방법 | 결과 |
|---|---|---|
| 조회 | 방명록 창 열기 | ✅ AppSync 콘솔에서 쓴 글 2개가 최신순으로 표시 |
| 작성 | 닉네임·메시지 입력 후 **방명록 남기기** | ✅ "방명록을 남겼습니다." 표시, 목록 맨 위에 추가, 입력 칸 비워짐 |
| 저장 유지 | 새로 고침 후 다시 조회 | ✅ DynamoDB에 저장되어 그대로 보임 |
| HTML 차단 | 메시지에 `<b>굵게</b>` 입력 | ✅ 태그가 글자로만 표시 (굵게 적용 안 됨) |
| 이모지 | 메시지에 😀 입력 | ✅ 그대로 저장·표시 |
| 서버 검사 (공백 닉네임) | 사이트를 거치지 않고 API 직접 호출 | ✅ `ValidationError: 닉네임은 1~12자로 입력해 주세요.` |
| 서버 검사 (30자 닉네임) | API 직접 호출 | ✅ 같은 ValidationError |
| 페이지 나누기 | `limit: 2`로 조회 후 `nextToken`으로 다음 페이지 | ✅ 1쪽 2개, 2쪽 1개, 겹침 없음 |
| 조회 개수 상한 | `limit: 500` 요청 | ✅ 오류 없이 처리 (상한 50, 현재 글 3개라 3개 반환) |
| 잘못된 API 키 | 틀린 키로 호출 | ✅ `401`로 거부 |
| 개수 필드가 없을 때 | 스키마에 `countMessages` 추가 전 방명록 창 열기 | ✅ 목록 3개는 정상 표시, 개수 줄만 숨김 |
| 전체 방명록 수 | 리졸버 연결 후 방명록 창 열기 | ✅ "방명록 3개" |
| 작성 후 개수 | 글 하나 작성 | ✅ 바로 "방명록 4개", 다시 열어도 4개 |
