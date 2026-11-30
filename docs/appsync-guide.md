# 방명록 백엔드 가이드: DynamoDB + AppSync + IAM

3주차 과제 순서대로 정리했습니다. 위에서부터 차례로 따라 하면 됩니다.
콘솔 오른쪽 위 리전은 처음부터 끝까지 **아시아 태평양(서울) ap-northeast-2**입니다. (IAM은 글로벌이라 리전 표시가 없어도 정상)

**전체 흐름**

```
브라우저(js/guestbook.js)
   │  POST /graphql  (x-api-key 헤더)
   ▼
AppSync GraphQL API ── listMessages / createMessage 리졸버(APPSYNC_JS)
   │  IAM 역할 AppSyncGuestbookRole 로 위임 (PutItem, Query 만 허용)
   ▼
DynamoDB 테이블 Guestbook  (pk = "MSG", createdAt = 작성 시각)
```

사이트 코드는 이미 `listMessages`(조회)와 `createMessage`(작성)를 보내도록 되어 있습니다. 아래 스키마와 리졸버는 그 코드에 맞춰 두었으니 이름을 바꾸지 마세요.

**채울 값**: 아래 JSON에 나오는 `<계정 ID>`는 콘솔 오른쪽 위 계정 메뉴의 12자리 숫자(하이픈 없이)로 바꿉니다.

> ⚠️ `<계정 ID>`를 그대로 두고 붙여 넣으면 IAM이 `The specified value for assumeRolePolicyDocument is invalid. It must contain only printable ASCII characters.` 오류를 냅니다. IAM 정책 JSON에는 한글을 쓸 수 없는데, 자리 표시의 "계정"이 한글이기 때문입니다. 한 JSON 안에 두 번씩 나오니 **모두** 숫자로 바꿨는지 확인하세요.

---

## 1. DynamoDB 테이블 만들기

1. **DynamoDB** 콘솔 › 왼쪽 **테이블** › **테이블 생성**(Create table)을 누릅니다.
2. 아래처럼 입력합니다.

| 항목 | 값 |
|---|---|
| 테이블 이름 | `Guestbook` |
| 파티션 키 | `pk` / 유형 **문자열**(String) |
| 정렬 키 | `createdAt` / 유형 **문자열**(String) |
| 테이블 설정 | **기본 설정**(Default settings) |

3. **테이블 생성**을 누르고, 상태가 **활성**(Active)이 될 때까지 기다립니다.
4. 테이블을 열어 **개요** 또는 **추가 설정** 탭에서 용량 모드가 **온디맨드**(On-demand)인지 확인합니다.
   - 프로비저닝으로 되어 있으면 **편집**에서 온디맨드로 바꿉니다. 방명록처럼 요청이 적은 테이블은 온디맨드가 거의 0원입니다.

**키를 이렇게 정한 이유**
- 파티션 키를 고정값(`MSG`)으로 두면 방명록 전체가 한 파티션에 모입니다. 그래서 `Query` 한 번으로 **정렬 키(작성 시각) 역순 = 최신순**으로 20개씩 꺼낼 수 있습니다. `Scan`이 필요 없습니다.
- 작성 시각은 `2026-11-30T05:12:34.567Z` 같은 ISO 8601 문자열이라, 글자 순서가 곧 시간 순서입니다.
- 키 이름은 대소문자까지 정확히 `pk`, `createdAt`이어야 합니다. 다르면 리졸버에서 `The provided key element does not match the schema` 오류가 납니다.

> 캡처: 테이블 **개요** 화면 (파티션 키 `pk`, 정렬 키 `createdAt`, 용량 모드가 보이게)

---

## 2. IAM 역할 만들기 (최소 권한)

AppSync가 DynamoDB에 접근할 때 쓸 역할입니다. AppSync 콘솔에서 데이터 원본을 만들 때 "새 역할 만들기"를 고르면 역할이 자동으로 생기지만, 그 역할은 삭제·수정·스캔 같은 작업까지 허용합니다. 이 과제는 **최소 권한**이 요구사항이므로 역할을 직접 만듭니다.

### 2-1. 역할 만들기

1. **IAM** 콘솔 › 왼쪽 **역할**(Roles) › **역할 생성**(Create role)을 누릅니다.
2. **신뢰할 수 있는 엔터티 유형**(Trusted entity type)에서 **사용자 지정 신뢰 정책**(Custom trust policy)을 고르고, 편집기 내용을 지운 뒤 아래 JSON을 붙여 넣습니다.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowAppSyncInThisAccountOnly",
      "Effect": "Allow",
      "Principal": { "Service": "appsync.amazonaws.com" },
      "Action": "sts:AssumeRole",
      "Condition": {
        "StringEquals": { "aws:SourceAccount": "<계정 ID>" },
        "ArnLike": { "aws:SourceArn": "arn:aws:appsync:ap-northeast-2:<계정 ID>:apis/*" }
      }
    }
  ]
}
```

3. **다음**을 누르고, **권한 추가** 화면에서는 아무 정책도 고르지 않고 **다음**을 누릅니다.
4. **역할 이름**에 `AppSyncGuestbookRole`을 넣고 **역할 생성**을 누릅니다.

### 2-2. 최소 권한 정책 붙이기

1. 방금 만든 `AppSyncGuestbookRole`을 엽니다.
2. **권한 추가**(Add permissions) › **인라인 정책 생성**(Create inline policy)을 누릅니다.
3. 정책 편집기를 **JSON**으로 바꾸고 아래 내용을 붙여 넣습니다.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "GuestbookPutAndQueryOnly",
      "Effect": "Allow",
      "Action": ["dynamodb:PutItem", "dynamodb:Query"],
      "Resource": "arn:aws:dynamodb:ap-northeast-2:<계정 ID>:table/Guestbook"
    }
  ]
}
```

4. **다음** › 정책 이름 `GuestbookPutQueryOnly` › **정책 생성**을 누릅니다.

**정책 뜻 (보고서에 쓸 수 있게)**
- **신뢰 정책**: 이 역할은 AppSync 서비스만 맡을 수 있고, 그중에서도 **내 계정의 서울 리전 AppSync API**만 맡을 수 있습니다. 다른 계정의 AppSync가 이 역할을 빌려 쓰는 것(혼동된 대리자 문제)을 막습니다.
- **권한 정책**: `Guestbook` 테이블 **하나**에 대해, 글 저장(`PutItem`)과 목록 조회(`Query`) **두 가지만** 허용합니다.
  - 허용하지 않는 것: 삭제(`DeleteItem`), 수정(`UpdateItem`), 전체 읽기(`Scan`), 다른 테이블 접근, 테이블 삭제·설정 변경
  - 그래서 API 키가 노출되더라도 방명록을 지우거나 고칠 수 없습니다.

> 캡처: 역할의 **권한** 탭 (인라인 정책 JSON)과 **신뢰 관계** 탭

---

## 3. AppSync API 만들고 API 키 발급하기

1. **AppSync** 콘솔(서울 리전) › **API 생성**(Create API)을 누릅니다.
2. **GraphQL API**를 고르고, 스키마와 데이터 원본 없이 **처음부터 설계**(Design from scratch / 빈 스키마)하는 방식을 고릅니다.
   - **GraphQL 리소스 지정** 화면의 **DynamoDB 테이블 지원 GraphQL 유형 생성**에서는 **나중에 GraphQL 리소스를 생성**을 고르고 **다음**을 누릅니다. "지금 DynamoDB 테이블 지원 유형을 생성"을 고르면 테이블과 역할이 새로 만들어지는데, 둘 다 이미 직접 만들었습니다.
3. **API 이름**: `self-intro-island-guestbook` › **다음** › 검토 화면에서 **API 생성**을 누릅니다.
4. 왼쪽 **설정**(Settings)에서 확인합니다.
   - **기본 권한 부여 모드**(Default authorization mode)가 **API 키**(API key)인지 확인합니다.
   - **API 키** 표에 키가 없으면 **API 키 추가**(Add API key)를 누릅니다.
   - 키의 **만료일**을 학기가 끝난 뒤 날짜로 늘립니다. 기본 만료는 짧게 잡혀 있고, 최대 365일까지 설정할 수 있습니다. 만료되면 방명록이 `401`과 함께 멈춥니다.
   - **저장**을 누릅니다.
5. 같은 **설정** 화면에서 두 값을 복사해 둡니다.
   - **API URL**(GraphQL 엔드포인트): `https://xxxxxxxx.appsync-api.ap-northeast-2.amazonaws.com/graphql`
   - **API 키**: `da2-`로 시작하는 문자열

> 캡처: **설정** 화면 (기본 권한 부여 모드 = API 키, API 키 표와 만료일)

---

## 4. GraphQL 스키마

왼쪽 **스키마**(Schema)에서 편집기 내용을 모두 지우고 아래를 붙여 넣은 뒤 **스키마 저장**(Save Schema)을 누릅니다.

```graphql
type Message {
  id: ID!
  nickname: String!
  message: String!
  createdAt: AWSDateTime!
}

type MessageConnection {
  items: [Message!]!
  nextToken: String
}

type Query {
  # 최신순 목록. limit 기본 20, 최대 50. nextToken으로 다음 페이지
  listMessages(limit: Int, nextToken: String): MessageConnection!
  # 전체 방명록 수 (화면 명세 S09)
  countMessages: Int!
}

type Mutation {
  # 방명록 작성. id와 작성 시각은 서버에서 정함
  createMessage(nickname: String!, message: String!): Message!
}

schema {
  query: Query
  mutation: Mutation
}
```

- `id`와 `createdAt`은 방문자가 보내지 않고 서버(리졸버)가 정합니다. 그래서 작성 시각을 조작할 수 없습니다.
- `nextToken`은 DynamoDB가 준 "다음 페이지 위치"입니다. 사이트의 **더 보기** 버튼이 이 값을 그대로 다시 보냅니다.

---

## 5. 데이터 원본 연결

1. 왼쪽 **데이터 원본**(Data sources) › **데이터 원본 생성**(Create data source)을 누릅니다.
2. 아래처럼 입력합니다.

| 항목 | 값 |
|---|---|
| 데이터 원본 이름 | `GuestbookTable` |
| 데이터 원본 유형 | **Amazon DynamoDB 테이블** |
| 리전 | `AP-NORTHEAST-2` |
| 테이블 이름 | `Guestbook` |
| 역할 | **기존 역할 사용**(Use existing role) › `AppSyncGuestbookRole` |

3. **생성**을 누릅니다.

> "새 역할 생성"이 기본으로 선택되어 있을 수 있습니다. 반드시 **기존 역할**로 바꾸세요. 새 역할이 만들어지면 최소 권한이 깨집니다.

---

## 6. 리졸버 붙이기 (APPSYNC_JS)

1. 왼쪽 **스키마** 화면 오른쪽의 **리졸버**(Resolvers) 목록에서 `Query` › `listMessages` 옆 **연결**(Attach)을 누릅니다.
2. 리졸버 유형은 **유닛 리졸버**(Unit resolver), 런타임은 **APPSYNC_JS**, 데이터 원본은 `GuestbookTable`을 고릅니다.
   - 한국어 콘솔에서는 리졸버를 **해석기**라고 부릅니다. **해석기 유형** › **단위 해석기**, **추가 설정** › **해석기 런타임** › **AppSync JavaScript (APPSYNC_JS)**를 고르면 됩니다.
3. 코드 편집기 내용을 지우고 아래 코드를 붙여 넣고 **생성**(또는 저장)을 누릅니다.
4. 같은 방법으로 `Mutation` › `createMessage`와 `Query` › `countMessages`에도 붙입니다. 연결할 필드는 모두 3개입니다.

### Query.listMessages

```javascript
import { util } from '@aws-appsync/utils';

// 방명록 최신순 조회: pk = "MSG" 인 항목을 정렬 키(createdAt) 역순으로 limit개
export function request(ctx) {
  const limit = Math.min(Math.max(ctx.args.limit ?? 20, 1), 50);
  return {
    operation: 'Query',
    query: {
      expression: 'pk = :pk',
      expressionValues: util.dynamodb.toMapValues({ ':pk': 'MSG' }),
    },
    scanIndexForward: false,
    limit,
    nextToken: ctx.args.nextToken ?? null,
  };
}

export function response(ctx) {
  if (ctx.error) {
    util.error(ctx.error.message, ctx.error.type);
  }
  return {
    items: ctx.result.items ?? [],
    nextToken: ctx.result.nextToken ?? null,
  };
}
```

### Mutation.createMessage

```javascript
import { util } from '@aws-appsync/utils';

// 방명록 작성: 서버에서 한 번 더 검사하고, id와 작성 시각을 붙여 저장
export function request(ctx) {
  const nickname = (ctx.args.nickname ?? '').trim();
  const message = (ctx.args.message ?? '').trim();

  // 사이트가 글자 수(닉네임 12자, 메시지 100자)를 정확히 막고,
  // 서버는 사이트를 거치지 않은 요청을 막는 넉넉한 상한을 둡니다.
  // (APPSYNC_JS는 정규식을 지원하지 않아 이모지 같은 글자를 정확히 셀 수 없어서, 2배 길이를 상한으로 둠)
  if (nickname.length < 1 || nickname.length > 24) {
    util.error('닉네임은 1~12자로 입력해 주세요.', 'ValidationError');
  }
  if (message.length < 1 || message.length > 200) {
    util.error('메시지는 1~100자로 입력해 주세요.', 'ValidationError');
  }

  const createdAt = util.time.nowISO8601();
  return {
    operation: 'PutItem',
    key: util.dynamodb.toMapValues({ pk: 'MSG', createdAt }),
    attributeValues: util.dynamodb.toMapValues({ id: util.autoId(), nickname, message }),
    // 같은 시각(밀리초까지)에 다른 글이 있으면 덮어쓰지 않고 실패시킵니다.
    condition: { expression: 'attribute_not_exists(createdAt)' },
  };
}

export function response(ctx) {
  if (ctx.error) {
    util.error(ctx.error.message, ctx.error.type);
  }
  return ctx.result;
}
```

### Query.countMessages

```javascript
import { util } from '@aws-appsync/utils';

// 전체 방명록 수: pk = "MSG" 인 항목을 한 번 조회해서 개수를 셉니다.
// (Query 한 번은 최대 1MB까지 읽습니다. 짧은 방명록 기준 수천 개까지는 정확합니다.)
export function request(ctx) {
  return {
    operation: 'Query',
    query: {
      expression: 'pk = :pk',
      expressionValues: util.dynamodb.toMapValues({ ':pk': 'MSG' }),
    },
  };
}

export function response(ctx) {
  if (ctx.error) {
    util.error(ctx.error.message, ctx.error.type);
  }
  return (ctx.result.items ?? []).length;
}
```

- 개수 세기도 `Query`를 쓰므로 IAM 정책을 바꿀 필요가 없습니다.
- 사이트는 방명록 창을 처음 열 때만 개수를 묻고, 글을 쓰면 화면의 숫자를 1 올립니다.
- 개수 조회가 실패해도 목록은 그대로 보이고, 개수 줄만 숨겨집니다.

**리졸버 설명 (보고서에 쓸 수 있게)**
- `request`는 GraphQL 요청을 DynamoDB 요청(`Query`, `PutItem`)으로 바꾸고, `response`는 DynamoDB 결과를 GraphQL 응답 모양으로 바꿉니다.
- `scanIndexForward: false`: 정렬 키 역순 = 최신 글부터.
- `limit` 상한 50: 한 번에 너무 많이 읽어 가는 요청을 막습니다.
- `condition`: 키가 같은 기존 항목이 있으면 저장하지 않습니다. DynamoDB의 `PutItem`은 원래 같은 키면 **조용히 덮어쓰기** 때문에, 같은 밀리초에 두 글이 들어오면 앞 글이 사라질 수 있습니다. 그것을 막는 조건입니다.
- APPSYNC_JS에서는 `throw`를 쓸 수 없어서, 오류는 `util.error()`로 돌려줍니다.

---

## 7. AppSync 콘솔에서 저장·조회 테스트

왼쪽 **쿼리**(Queries)에서 아래를 차례로 실행합니다. (실행 버튼 ▶, 인증은 API 키)

**① 글 저장**
```graphql
mutation {
  createMessage(nickname: "테스트", message: "AppSync 연결 테스트입니다") {
    id
    nickname
    message
    createdAt
  }
}
```
`id`(UUID)와 `createdAt`(작성 시각)이 채워진 응답이 오면 성공입니다.

**② 목록 조회**
```graphql
query {
  listMessages(limit: 20) {
    items { id nickname message createdAt }
    nextToken
  }
}
```
방금 쓴 글이 맨 위에 있으면 성공입니다. 글을 두세 개 더 쓰고 다시 조회해서 **최신순**인지도 확인합니다.

**②-1 전체 개수**
```graphql
query {
  countMessages
}
```
DynamoDB에 저장된 글 수와 같은 숫자가 오면 성공입니다.

**③ 서버 검사 확인 (실패해야 정상)**
```graphql
mutation {
  createMessage(nickname: "   ", message: "공백 닉네임") { id }
}
```
`"errorType": "ValidationError"`, `"닉네임은 1~12자로 입력해 주세요."`가 오면 성공입니다.

**④ DynamoDB에서 확인**: DynamoDB 콘솔 › `Guestbook` › **표 항목 탐색**(Explore table items)에서 `pk = MSG`인 항목들이 보이면 됩니다.

> 캡처: ①②③ 실행 결과 화면, DynamoDB 항목 화면

테스트 글은 나중에 지워도 됩니다. DynamoDB 콘솔의 항목 탐색 화면에서 선택해 **삭제**하세요. 콘솔에서는 지울 수 있지만, AppSync 역할에는 삭제 권한이 없습니다.

---

## 8. 사이트에 연결하기

1. `js/config.js`에 3단계에서 복사한 두 값을 넣고 저장합니다.

```javascript
window.APP_CONFIG = {
  guestbook: {
    endpoint: 'https://xxxxxxxx.appsync-api.ap-northeast-2.amazonaws.com/graphql',
    apiKey: 'da2-xxxxxxxxxxxxxxxxxxxxxxxxxx',
  },
};
```

2. 값을 넣으면 방명록이 미리보기 모드에서 **AppSync 모드**로 바뀝니다. 로컬에서 먼저 확인한 뒤, S3에 `js/config.js`를 올리고 CloudFront 무효화(`/*`)를 합니다.

**API 키가 공개되는 문제**
- `config.js`는 방문자 브라우저로 내려가는 파일이라, API 키는 누구나 볼 수 있습니다. 공개 GitHub 저장소에도 올라갑니다.
- AppSync의 API 키 방식은 원래 로그인 없는 공개 웹용이라, 키를 숨기는 대신 **할 수 있는 일을 줄이는 방식**으로 지킵니다.
  - IAM 역할: 저장·조회만 가능 (삭제·수정·스캔 불가)
  - 리졸버: 길이 검사, 작성 시각과 id는 서버가 정함, 한 번에 최대 50개 조회
  - API 키 만료일: 과제 기간 뒤 자동 만료
- 더 막으려면 AWS WAF로 요청 횟수를 제한할 수 있지만, WAF는 요금이 나와서 이번 과제에서는 쓰지 않습니다.

---

## 9. 자주 나는 오류

| 증상 | 원인 | 해결 |
|---|---|---|
| `401`, `UnauthorizedException` | API 키가 틀렸거나 만료됨 | 설정의 API 키를 다시 복사, 만료일 연장 |
| `Not Authorized to access createMessage on type Mutation` | 기본 권한 부여 모드가 API 키가 아님 | 설정에서 기본 권한 부여 모드를 API 키로 |
| `AccessDeniedException ... is not authorized to perform: dynamodb:PutItem` | IAM 정책의 리전·계정 ID·테이블 이름이 틀림, 또는 데이터 원본이 다른 역할을 씀 | 정책 `Resource` ARN 확인, 데이터 원본 역할이 `AppSyncGuestbookRole`인지 확인 |
| `The provided key element does not match the schema` | 테이블 키 이름이 `pk`/`createdAt`과 다름 (대소문자 포함) | 테이블 키 이름 확인. 키는 바꿀 수 없어서 테이블을 다시 만들어야 함 |
| `Cannot return null for non-nullable type` | 리졸버가 연결되지 않았거나 `response`가 값을 돌려주지 않음 | 스키마 화면 리졸버 목록에서 두 필드에 리졸버가 붙어 있는지 확인 |
| `Validation error of type FieldUndefined` | 스키마의 필드 이름과 사이트가 보내는 이름이 다름 | 4단계 스키마를 그대로 다시 붙여 넣기 |
| 방명록 목록은 보이는데 "방명록 N개"가 안 보임 | `countMessages` 필드가 스키마에 없거나 리졸버가 연결되지 않음 | 스키마에 `countMessages: Int!` 추가 후 저장, 리졸버 연결 |
| `ConditionalCheckFailedException` | 같은 밀리초에 두 글이 저장됨 (아주 드묾) | 다시 저장하면 됨. 덮어쓰기를 막는 정상 동작 |
| 사이트에 "방명록을 불러오지 못했습니다" | 위 오류 중 하나 | 브라우저 개발자 도구(F12) › 네트워크 탭에서 `graphql` 요청의 응답을 확인 |
