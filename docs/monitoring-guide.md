# 운영·모니터링 가이드: CloudWatch + 리소스 정리 (4주차)

4주차 과제 순서대로 정리했습니다. **1~5단계로 모니터링하고 캡처·수치를 모두 모은 뒤, 마지막 6단계에서 백엔드만 삭제**합니다.
S3 버킷과 CloudFront 배포(사이트)는 남깁니다.

| 단계 | 내용 | 하는 사람 |
|---|---|---|
| 1 | AppSync 로그 켜기 | 사용자 (콘솔) |
| 2 | 로그인 없이 글 등록·조회 확인 | 함께 |
| 3 | 트래픽 모으기 (실제 방문 + 테스트 트래픽) | 함께 |
| 4 | CloudWatch 대시보드 만들기 | 사용자 (콘솔) |
| 5 | 오류 로그 분석 (Logs Insights) | 사용자 (콘솔) → 결과를 보고서에 |
| 6 | 백엔드 리소스 삭제 | 사용자 (콘솔), `config.js` 되돌리기는 Claude |

**미리 알아 둘 값**
- **API ID**: AppSync 콘솔 › `self-intro-island-guestbook` › **설정**(Settings)의 **API ID**. GraphQL 주소 맨 앞의 글자(`cmv23...`)와는 **다른 값**이니 꼭 설정 화면에서 복사하세요.
- **CloudFront 배포 ID**: `E16PD1K7HHZEDO`
- **DynamoDB 테이블**: `Guestbook` (서울 리전)

---

## 1. AppSync 로그 켜기

로그를 켠 **뒤에** 들어온 요청만 기록되므로, 트래픽을 모으기 전에 먼저 켭니다.

1. AppSync 콘솔(서울) › `self-intro-island-guestbook` › 왼쪽 **설정**(Settings)을 엽니다.
2. **로깅**(Logging) 칸의 **편집**을 누르고 아래처럼 설정합니다.

| 항목 | 값 | 이유 |
|---|---|---|
| 로그 활성화(Enable Logs) | 켬 | 요청마다 상태 코드·지연 시간이 기록됨 |
| 필드 리졸버 로그 수준(Field resolver log level) | **모두**(ALL) | 리졸버별 실행 기록과 오류까지 남음. 과제 기간에만 켜 두고 6단계에서 지움 |
| 상세 콘텐츠 포함(Include verbose content) | **끔** | 요청 헤더·전체 컨텍스트까지 남기지 않음 (로그를 작게, 불필요한 정보 최소화) |
| 역할(Role) | **새 역할 생성**(New role) | AppSync가 CloudWatch Logs에 쓸 수 있는 역할을 콘솔이 만들어 줌 |

3. **저장**을 누릅니다.
4. 로그는 CloudWatch › **로그 그룹**(Log groups)의 `/aws/appsync/apis/<API ID>`에 쌓입니다. 방명록 창을 한 번 열고 1~2분 뒤 이 로그 그룹이 생겼는지 확인합니다.

**로그용 역할은 최소 권한과 별개입니다.** 이 역할은 로그 쓰기 권한만 있고, DynamoDB 접근은 여전히 3주차의 `AppSyncGuestbookRole`(PutItem·Query만)이 맡습니다.

> 캡처: AppSync 설정의 **로깅** 칸 (로그 활성화, 로그 수준 ALL)

---

## 2. 로그인 없이 글 등록·조회 확인

1. 크롬 **시크릿 창**(Ctrl + Shift + N)으로 https://d34arc2kqa1st0.cloudfront.net 을 엽니다. 시크릿 창은 로그인 정보·저장된 데이터가 없는 "처음 온 방문자" 상태입니다.
2. 마을 게시판에서 목록이 보이고, 글을 하나 남기면 맨 위에 추가되는지 확인합니다.
3. 회원가입·로그인 없이 공개 API 키만으로 동작한다는 것이 확인 포인트입니다.

> 캡처: 시크릿 창(주소창 보이게)에서 글을 남긴 직후 화면

---

## 3. 트래픽 모으기

지금은 방문이 거의 없어 그래프가 비어 보이므로, 두 가지를 함께 씁니다. 보고서에는 둘을 **구분해서** 적습니다.

**① 실제 방문 (추천)**
- 수강생 단톡방 등에 링크를 공유하고 하루 정도 방문·방명록을 받습니다.
- 공유한 시각을 메모해 두면 보고서에서 "공유 직후 요청이 몰렸다" 같은 패턴을 설명할 수 있습니다.

**② 테스트 트래픽 (Claude가 스크립트로 실행)**
- 정상 방문: 페이지 열기 → 방명록 목록·개수 조회 → 일부는 글 작성
- 의도한 오류: 틀린 API 키(401), 공백 닉네임(ValidationError), 너무 긴 메시지(ValidationError)
- 오류가 **실제로 지표와 로그에 잡히는지** 확인하는 용도입니다. 실행 시각과 요청 수를 기록해 보고서에 함께 적습니다.
- 테스트 글은 닉네임을 "테스트"로 시작하게 해서 실제 글과 구분합니다.

---

## 4. CloudWatch 대시보드 만들기

대시보드 하나에 사이트(CloudFront)·API(AppSync)·DB(DynamoDB) 지표와 오류 로그를 모읍니다.
대시보드 3개까지는 무료입니다.

1. **CloudWatch** 콘솔(서울) › 왼쪽 **대시보드** › **대시보드 생성**(Create dashboard) › 이름 `self-intro-island` › 생성.
2. 위젯 추가 창이 뜨면 닫고, 오른쪽 위 **작업**(Actions) › **소스 보기/편집**(View/edit source)을 누릅니다.
3. 편집기 내용을 모두 지우고 아래 JSON을 붙여 넣은 뒤, **`<API ID>` 일곱 곳**을 1단계에서 확인한 API ID로 바꿉니다. (메모장에서 "바꾸기"로 한 번에 바꾸면 편합니다.)
4. **업데이트**(Update) › 대시보드 화면에서 **저장**(Save)을 누릅니다.

```json
{
  "start": "-PT12H",
  "periodOverride": "auto",
  "widgets": [
    {
      "type": "metric", "x": 0, "y": 0, "width": 12, "height": 6,
      "properties": {
        "title": "Site traffic (CloudFront requests / bytes)",
        "region": "us-east-1", "view": "timeSeries", "stacked": false, "period": 300, "stat": "Sum",
        "metrics": [
          ["AWS/CloudFront", "Requests", "Region", "Global", "DistributionId", "E16PD1K7HHZEDO"],
          [".", "BytesDownloaded", ".", ".", ".", ".", { "yAxis": "right" }]
        ]
      }
    },
    {
      "type": "metric", "x": 12, "y": 0, "width": 12, "height": 6,
      "properties": {
        "title": "Site error rate % (CloudFront 4xx / 5xx)",
        "region": "us-east-1", "view": "timeSeries", "stacked": false, "period": 300, "stat": "Average",
        "metrics": [
          ["AWS/CloudFront", "4xxErrorRate", "Region", "Global", "DistributionId", "E16PD1K7HHZEDO"],
          [".", "5xxErrorRate", ".", ".", ".", "."]
        ]
      }
    },
    {
      "type": "metric", "x": 0, "y": 6, "width": 12, "height": 6,
      "properties": {
        "title": "Guestbook API requests and errors (AppSync)",
        "region": "ap-northeast-2", "view": "timeSeries", "stacked": false, "period": 300, "stat": "Sum",
        "metrics": [
          ["AWS/AppSync", "Requests", { "label": "Requests (all APIs in region)" }],
          ["AWS/AppSync", "4XXError", "GraphQLAPIId", "<API ID>"],
          ["AWS/AppSync", "5XXError", "GraphQLAPIId", "<API ID>"]
        ]
      }
    },
    {
      "type": "metric", "x": 12, "y": 6, "width": 12, "height": 6,
      "properties": {
        "title": "Guestbook API latency ms (AppSync)",
        "region": "ap-northeast-2", "view": "timeSeries", "stacked": false, "period": 300,
        "metrics": [
          ["AWS/AppSync", "Latency", "GraphQLAPIId", "<API ID>", { "stat": "Average", "label": "Average" }],
          ["AWS/AppSync", "Latency", "GraphQLAPIId", "<API ID>", { "stat": "p90", "label": "p90" }]
        ]
      }
    },
    {
      "type": "metric", "x": 0, "y": 12, "width": 12, "height": 6,
      "properties": {
        "title": "Guestbook table capacity (DynamoDB)",
        "region": "ap-northeast-2", "view": "timeSeries", "stacked": false, "period": 300, "stat": "Sum",
        "metrics": [
          ["AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", "Guestbook"],
          [".", "ConsumedWriteCapacityUnits", ".", "."]
        ]
      }
    },
    {
      "type": "metric", "x": 12, "y": 12, "width": 12, "height": 6,
      "properties": {
        "title": "Guestbook table latency ms and user errors (DynamoDB)",
        "region": "ap-northeast-2", "view": "timeSeries", "stacked": false, "period": 300,
        "metrics": [
          ["AWS/DynamoDB", "SuccessfulRequestLatency", "TableName", "Guestbook", "Operation", "Query", { "stat": "Average" }],
          ["AWS/DynamoDB", "SuccessfulRequestLatency", "TableName", "Guestbook", "Operation", "PutItem", { "stat": "Average" }],
          ["AWS/DynamoDB", "UserErrors", { "stat": "Sum", "yAxis": "right" }]
        ]
      }
    },
    {
      "type": "log", "x": 0, "y": 18, "width": 24, "height": 6,
      "properties": {
        "title": "AppSync error log (latest 50)",
        "region": "ap-northeast-2", "view": "table",
        "query": "SOURCE '/aws/appsync/apis/<API ID>' | fields @timestamp, logType, fieldName, @message | filter logType like /Error/ | sort @timestamp desc | limit 50"
      }
    },
    {
      "type": "metric", "x": 0, "y": 24, "width": 24, "height": 4,
      "properties": {
        "title": "Totals for the selected time range",
        "region": "ap-northeast-2", "view": "singleValue", "setPeriodToTimeRange": true, "stat": "Sum",
        "metrics": [
          ["AWS/CloudFront", "Requests", "Region", "Global", "DistributionId", "E16PD1K7HHZEDO", { "region": "us-east-1", "label": "Site requests" }],
          ["AWS/AppSync", "Requests", { "label": "API requests" }],
          ["AWS/AppSync", "4XXError", "GraphQLAPIId", "<API ID>", { "label": "API 4XX" }],
          ["AWS/AppSync", "5XXError", "GraphQLAPIId", "<API ID>", { "label": "API 5XX" }],
          ["AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", "Guestbook", { "label": "DB read units" }],
          ["AWS/DynamoDB", "ConsumedWriteCapacityUnits", "TableName", "Guestbook", { "label": "DB write units" }]
        ]
      }
    }
  ]
}
```

**위젯 설명 (보고서에 쓸 수 있게)**

| 위젯 | 지표 | 보는 것 |
|---|---|---|
| Site traffic | CloudFront `Requests`, `BytesDownloaded` | 사이트 방문량(파일 요청 수)과 전송량. 첫 방문 1번에 HTML·CSS·JS·글꼴 요청이 여러 개 생김 |
| Site error rate | `4xxErrorRate`, `5xxErrorRate` | 없는 파일 요청(404)이나 서버 오류 비율 |
| Guestbook API requests and errors | AppSync `Requests`, `4XXError`, `5XXError` | 방명록 API 호출 수와 오류. 틀린 API 키 같은 클라이언트 오류는 4XX. `Requests`는 API별이 아니라 **리전 전체** 합계로만 기록되는 지표라 API ID 없이 넣음 (이 계정의 AppSync API는 하나뿐이라 같은 값) |
| Guestbook API latency | AppSync `Latency` 평균·p90 | 방명록 응답 속도. p90은 "느린 쪽 10%"의 경계 |
| Guestbook table capacity | `ConsumedRead/WriteCapacityUnits` | DynamoDB가 실제로 쓴 읽기·쓰기 양 (온디맨드 요금의 기준) |
| Guestbook table latency and user errors | `SuccessfulRequestLatency`(Query, PutItem), `UserErrors` | DB 처리 속도, 잘못된 요청으로 DynamoDB가 거부한 수 |
| AppSync error log | Logs Insights 쿼리 | "Error"가 들어간 최근 로그 50개 |
| Totals for the selected time range | 위 지표들의 합계(숫자) | 고른 시간 범위 동안의 총 요청 수·오류 수·DB 사용량. 보고서 수치로 바로 씀 |

**참고**
- CloudFront 지표는 **버지니아 북부(us-east-1)** 리전에만 있어서 해당 위젯만 `"region": "us-east-1"`로 지정했습니다. 서울 대시보드에 그대로 함께 보입니다.
- 지표는 요청이 생긴 뒤 몇 분 지나야 그래프에 나타납니다. 오른쪽 위 시간 범위를 **3시간/12시간/1일**로 바꿔 가며 보세요.
- 위젯 제목은 영어로 두었습니다. 3주차 IAM 정책처럼 ASCII만 허용하는 입력란이 있을 수 있어서 안전하게 맞췄습니다.
- **AppSync 위젯만 "사용 가능한 데이터가 없습니다"이면** API ID가 틀린 경우가 대부분입니다. CloudWatch › **지표** › **모든 지표** › **AppSync** › **GraphQLAPIId** 에 실제로 기록되고 있는 API ID가 보입니다. 그 값으로 소스 편집에서 `GraphQLAPIId` 값을 바꾸세요. (GraphQL 주소 앞부분 `cmv23...`은 API ID가 아님)
- 캡처할 때는 오른쪽 위 시간대를 **현지 시간대**로, 시간 범위를 **1시간~3시간**으로 맞추면 한국 시간으로 보이고 그래프도 넓게 펴져서 보기 좋습니다.

> 캡처: 대시보드 전체 화면 (시간 범위가 보이게), 필요하면 위젯별 확대 화면

---

## 5. 오류 로그 분석 (CloudWatch Logs Insights)

CloudWatch › **Logs Insights** › 로그 그룹 `/aws/appsync/apis/<API ID>` 선택 › 시간 범위 지정 › 아래 쿼리를 하나씩 실행합니다.
결과 표를 캡처하거나 복사해서 보내 주시면 보고서의 수치로 씁니다.

실제 로그를 보니 AppSync(APPSYNC_JS 리졸버)는 `logType`이 아래처럼 나뉘어 기록됩니다. 쿼리는 이 값을 기준으로 맞췄습니다.

| logType | 뜻 |
|---|---|
| `RequestFunctionEvaluation` | 리졸버의 `request` 함수 실행 (필드마다 1번) |
| `ResponseFunctionEvaluation` | 리졸버의 `response` 함수 실행 |
| `GraphQLFieldRuntimeError` | 리졸버 실행 중 오류 (예: `util.error`로 돌려준 ValidationError) |
| `GraphQLFieldValidationError` | 요청이 스키마와 맞지 않음 (예: 없는 필드 `listMessagez`) |

**① 로그 종류별 개수** (전체 구조 파악)
```
stats count(*) as logs by logType
| sort logs desc
```

**② 작업별 호출 수** (조회·개수·작성이 각각 몇 번 실행됐나)
```
filter logType = "RequestFunctionEvaluation"
| stats count(*) as calls by fieldName
| sort calls desc
```

**③ 오류 종류별 개수**
```
filter logType like /Error/
| stats count(*) as errors by logType, fieldName
| sort errors desc
```

**④ 오류 메시지별 개수**
```
filter logType like /Error/
| parse @message /"errors":\["(?<error>[^"]*)/
| stats count(*) as errors by error
| sort errors desc
```

**⑤ 시간대별 오류 수**
```
filter logType like /Error/
| stats count(*) as errors by bin(5m)
```

**⑥ 오류 로그 예시**
```
fields @timestamp, logType, fieldName, @message
| filter logType like /Error/
| sort @timestamp desc
| limit 20
```

**참고**
- 시간은 UTC로 나옵니다. 한국 시간은 9시간을 더하면 됩니다. (예: `01:15Z` = 오전 10:15)
- 결과가 비어 있으면 왼쪽 **검색된 필드**(Discovered fields) 목록에서 실제 필드 이름을 확인하고 알려 주세요. 쿼리를 맞춰 드리겠습니다.
- **틀린 API 키(401)** 요청은 AppSync가 실행 전에 거부해서 로그에는 남지 않고, 대시보드의 `4XXError` 지표에만 잡힙니다. 반대로 ValidationError·FieldUndefined는 HTTP 200으로 응답해서 `4XXError` 지표에는 안 잡히고 로그에만 남습니다. 지표와 로그가 서로 보완하는 부분이라 보고서의 핵심 인사이트입니다.

> 캡처: ① 로그 종류별, ③ 오류 종류별(또는 ④ 오류 메시지별), ⑥ 오류 로그 예시

---

## 6. 백엔드 리소스 삭제 (마지막에)

**1~5단계의 캡처와 쿼리 결과를 모두 모은 뒤에** 진행합니다. 삭제한 리소스는 되돌릴 수 없고, 방명록 글도 모두 사라집니다.
사이트(S3, CloudFront)는 남기므로, 삭제 전에 방명록을 미리보기 모드로 되돌려 방문자가 오류를 보지 않게 합니다.

### 6-0. 사이트를 미리보기 모드로 되돌리기 (삭제 전에)
1. Claude가 `js/config.js`의 주소와 키를 비우고 커밋합니다.
2. 사용자가 S3의 `js/` 폴더에 `config.js`를 올리고 CloudFront 무효화(`/*`)를 합니다.
3. 배포 사이트의 방명록에 "미리보기 모드예요" 안내가 보이면 다음으로 넘어갑니다.

### 6-1. API 키 삭제
AppSync › `self-intro-island-guestbook` › **설정** › **API 키** 표에서 키 선택 › **삭제**.
> 캡처: API 키 표가 비어 있는 화면

### 6-2. AppSync API 삭제
AppSync › **API** 목록 › `self-intro-island-guestbook` 선택 › **삭제** › 확인 칸에 API 이름 입력 › 삭제.
스키마, 리졸버, 데이터 원본도 함께 지워집니다.
> 캡처: API 목록에 `self-intro-island-guestbook`이 없는 화면

### 6-3. DynamoDB 테이블 삭제
DynamoDB › **테이블** › `Guestbook` 선택 › **삭제**.
- **삭제 전 백업 생성**은 체크를 **해제**합니다. (백업이 남으면 보관 요금이 나옴)
- 확인 칸에 안내된 단어를 입력하고 삭제합니다. 상태가 "삭제 중"에서 목록에서 사라질 때까지 기다립니다.
> 캡처: 테이블 목록에 `Guestbook`이 없는 화면

### 6-4. IAM 역할 삭제 (2개)
IAM › **역할** › 검색창에 `AppSync` 입력 › 아래 두 역할을 선택해 **삭제**.
- `AppSyncGuestbookRole` (3주차, DynamoDB 접근용)
- 1단계에서 로그용으로 자동 생성된 역할 (이름에 `appsync`와 `logs` 또는 `CloudWatch`가 들어감. 신뢰 정책이 `appsync.amazonaws.com`이고 권한이 CloudWatch Logs인 역할)
> 캡처: 역할 검색 결과에 두 역할이 없는 화면

### 6-5. CloudWatch 정리
- **로그 그룹**: CloudWatch › 로그 그룹 › `/aws/appsync/apis/<API ID>` 선택 › **작업** › **로그 그룹 삭제**.
- **대시보드**: CloudWatch › 대시보드 › `self-intro-island` 선택 › **삭제**.
- CloudFront·AppSync·DynamoDB의 기본 지표 자체는 AWS가 자동으로 기록하는 것이라 따로 지울 것이 없습니다.
> 캡처: 로그 그룹·대시보드 목록이 비어 있는 화면

### 6-6. 삭제 확인
Claude가 확인합니다.
- 배포 사이트가 정상으로 열리고, 방명록이 미리보기 모드로 동작하는지
- 예전 AppSync 주소로 요청하면 더 이상 응답하지 않는지
- S3 직접 접근은 여전히 `403`으로 막혀 있는지

### 남는 것
| 남김 | 이유 |
|---|---|
| S3 버킷, CloudFront 배포 | 사이트를 계속 운영 (요금 거의 0원) |
| GitHub 저장소, 로컬 코드, 제출 문서 | AWS 리소스가 아님. 필요하면 가이드대로 다시 만들 수 있음 |

---

## 7. 제출용 캡처 목록

**① 트래픽 모니터링 캡처**
1. AppSync 로깅 설정 화면 (1단계)
2. 시크릿 창에서 로그인 없이 글을 남긴 화면 (2단계)
3. CloudWatch 대시보드 전체 화면 (4단계)
4. Logs Insights 결과: 상태 코드별 개수, 오류 종류별 개수, 오류 로그 예시 (5단계)

**② 서비스 인사이트 보고서**: 위 수치로 Claude가 작성 (.docx)

**③ AWS 리소스 삭제 완료 스크린샷** (6단계)
1. API 키 표가 빈 화면
2. AppSync API 목록
3. DynamoDB 테이블 목록
4. IAM 역할 검색 결과
5. CloudWatch 로그 그룹·대시보드 목록
