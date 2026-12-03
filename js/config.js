/*
 * 방명록 연결 설정
 * 비워 두면 "미리보기 모드"로 동작합니다. (방명록이 지금 보고 있는 브라우저에만 저장됨)
 * AppSync API를 만든 뒤 GraphQL 주소와 API 키를 넣으면 모든 방문자가 같은 방명록을 보게 됩니다.
 *
 * 4주차 실습을 마치고 AppSync API·DynamoDB 테이블을 삭제했으므로 다시 비워 두었습니다.
 * 다시 연결하려면 docs/appsync-guide.md 순서대로 만든 뒤 아래 두 값을 넣으세요.
 */
window.APP_CONFIG = {
  guestbook: {
    endpoint: '', // 예: https://xxxxxxxx.appsync-api.ap-northeast-2.amazonaws.com/graphql
    apiKey: '', // 예: da2-xxxxxxxxxxxxxxxxxxxxxxxxxx
  },
};
