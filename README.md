# KoinoHQ 웹

회사 앱 KoinoHQ의 웹 화면이다. 주소는 https://hq.koinoroom.com 이다.

여기에는 화면 코드와 그림만 있다. 회사 자료는 DB에 있고, 주인 계정으로 로그인해 2차 인증까지 마쳐야 DB가 내준다.
`config.js`의 키는 공개용 키라 그 자체로는 아무 자료도 읽지 못한다.

- `api.js` 로그인, 2차 인증, DB 호출
- `store.js` 회사 상태를 주기적으로 받는다
- `office.js` 사무실 그림과 직원 움직임
- `app.js`, `finance.js` 화면
- `ui.js` 공통 조각, `app.css` 모양

빌드 과정은 없다. main에 푸시하면 GitHub Pages가 그대로 올린다.
