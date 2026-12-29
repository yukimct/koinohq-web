# BallLash 어드민

BallLash 게임의 어드민 웹이다. 주소는 https://hq.koinoroom.com 이다.
2026-12-28에 회사 앱 KoinoHQ의 웹을 걷어내고 이 게임의 어드민으로 바꿨다. 옛 회사 자료는 맥의
`/Volumes/Dev/backup/koinohq-db-2026-12-28`에 있다.

로그인과 2차 인증은 회사 때 계정 그대로다. DB의 `is_owner()`가 owners 표와 2차 인증을 함께 보고,
그 둘을 못 넘으면 어드민 함수가 forbidden을 돌려준다. `config.js`의 키는 공개용 키라 그 자체로는 아무 자료도 읽지 못한다.

- `api.js` 로그인, 2차 인증, DB 함수 호출
- `app.js` 화면. 개요(날마다 차트), 플레이어(찾기, 숨김, 정지, 닉네임, 메모, 우편), 랭킹(주간과 전체), 미션, 우편(보내기와 보낸 목록), 주간 보상 표, 광고 켜고 끄기, 금칙어, 수익(전체, 광고, 결제)
- `ui.js` 공통 조각, `app.css` 모양. 색은 게임의 neon.dart와 같다

부르는 DB 함수는 BallLash 저장소 `server/sql/001_init.sql`의 `adm_` 함수들이다.

수익 화면만 다른 서버를 부른다. 회사 앱 KoinoHQ 재무 탭의 전체, 광고, 결제를 BallLash 몫으로 걸러 같은 구성으로 보인다(2026-12-29).
수익 자료는 BallLash DB에 없고 DogPuzzle DB의 `fin_` 함수가 계정 전체의 AdMob과 스토어 판매를 모아 둔다. 그래서 이 화면에서
DogPuzzle 관리자 계정과 그 2차 인증으로 한 번 더 로그인한다. `api.js`의 `dp`가 그 서버이고, 새로 받기 토큰 칸은 `hq.dp.refresh`다.

- 광고와 결제는 `fin_ads_detail`, `fin_sales_detail`을 받아 앱 이름으로 거른다. 지금 그대로 돈다.
- 전체는 `fin_app_month`, `fin_app_series`를 부른다. DogPuzzle `sql/migrations/159_finance_by_app.sql`을 운영에 넣어야 열린다.
- 고르는 규칙: 영문자와 숫자만 남긴 소문자에 `balllash`가 들어 있으면 BallLash다. 회사 앱 `FinanceApp`, 서버 `fin_app_match`와 같다.
- `config.js`의 `DP_KEY`는 DogPuzzle 공개 키다. DogPuzzle 앱과 공개된 DogPuzzle 어드민에 이미 들어 있다. 자료는 `is_admin()`이 막는다.

빌드 과정은 없다. main에 푸시하면 GitHub Pages가 그대로 올린다.
