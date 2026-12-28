# BallLash 어드민

BallLash 게임의 어드민 웹이다. 주소는 https://hq.koinoroom.com 이다.
2026-12-28에 회사 앱 KoinoHQ의 웹을 걷어내고 이 게임의 어드민으로 바꿨다. 옛 회사 자료는 맥의
`/Volumes/Dev/backup/koinohq-db-2026-12-28`에 있다.

로그인과 2차 인증은 회사 때 계정 그대로다. DB의 `is_owner()`가 owners 표와 2차 인증을 함께 보고,
그 둘을 못 넘으면 어드민 함수가 forbidden을 돌려준다. `config.js`의 키는 공개용 키라 그 자체로는 아무 자료도 읽지 못한다.

- `api.js` 로그인, 2차 인증, DB 함수 호출
- `app.js` 화면. 개요(날마다 차트), 플레이어(찾기, 숨김, 정지, 닉네임, 메모, 우편), 랭킹(주간과 전체), 미션, 우편(보내기와 보낸 목록), 주간 보상 표
- `ui.js` 공통 조각, `app.css` 모양. 색은 게임의 neon.dart와 같다

부르는 DB 함수는 BallLash 저장소 `server/sql/001_init.sql`의 `adm_` 함수들이다.

빌드 과정은 없다. main에 푸시하면 GitHub Pages가 그대로 올린다.
