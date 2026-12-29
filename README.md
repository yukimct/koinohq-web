# KoinoHQ 통합 어드민

회사 앱 KoinoHQ처럼 재무, DogPuzzle, BallLash를 한 페이지에서 보는 어드민 웹이다. 주소는 https://hq.koinoroom.com 이다.
2026-12-29에 BallLash 어드민을 통합 어드민으로 바꿨다. 사용자 지시는 「회사 앱처럼 재무, 도그퍼즐, 볼래쉬 어드민을 한번에 볼 수 있는 페이지」였다.
2026-12-28 이전의 옛 회사 자료는 맥의 `/Volumes/Dev/backup/koinohq-db-2026-12-28`에 있다.

## 메뉴와 주소

왼쪽 메뉴가 세 묶음이다. 좁은 화면에서는 아래 줄에 묶음 셋과 로그아웃, 위 줄에 고른 묶음의 칸들이 나온다.

| 묶음 | 칸 | 주소 |
|---|---|---|
| 재무 | 전체, 광고, 결제, 고정 비용 | `#fin/overview`, `#fin/ads`, `#fin/sales`, `#fin/costs` |
| DogPuzzle | DogPuzzle 어드민 | `#dp` |
| BallLash | 개요, 플레이어, 랭킹, 미션, 우편, 주간 보상, 광고, 금칙어, 수익 | `#bl/overview` 등 |

첫 화면은 재무 전체다. 옛 주소(`#players`, `#revenue` 등)는 BallLash 칸으로 바꿔 연다.

## 로그인

들어올 때는 BallLash DB 계정과 2차 인증이다. 회사 때 계정 그대로다. DB의 `is_owner()`가 owners 표와 2차 인증을 함께 보고,
못 넘으면 어드민 함수가 forbidden을 돌려준다. `config.js`의 키는 공개용 키라 그 자체로는 아무 자료도 읽지 못한다.

재무와 BallLash 수익은 DogPuzzle DB의 `fin_` 함수를 부르므로 그 화면에서 DogPuzzle 관리자 계정과 그 2차 인증으로 한 번 더 로그인한다.
`api.js`의 `dp`가 그 서버이고, 새로 받기 토큰 칸은 `hq.dp.refresh`다. `config.js`의 `DP_KEY`는 DogPuzzle 공개 키다.
DogPuzzle 앱과 공개된 DogPuzzle 어드민에 이미 들어 있다. 자료는 `is_admin()`이 막는다.

## 재무

회사 앱 재무 탭과 같은 화면, 같은 숫자다. 회사 전체 숫자라 고정 비용과 순이익이 있다.

- 전체: `fin_month(p_month)`, `fin_series(p_grain, p_n, p_today)`. 손익표(달 이동, 순이익, 수익 구성, 결제, 일별, 앱별, 이 달 고정 비용)와 일, 주, 월 막대.
- 광고: `fin_ads_detail`, 결제: `fin_sales_detail`. 앱 거르기 없이 전부.
- 고정 비용: `fin_fixed_save(p jsonb)`, `fin_fixed_delete(p_id)`. 추가, 수정, 중지, 중지 취소, 다시 시작, 삭제. Play 수수료율은 `fin_settings_save`.
- 함수 정의와 응답 모양은 DogPuzzle 저장소 `sql/migrations/158_finance.sql`에 있다.

BallLash 수익은 같은 화면 코드를 BallLash 몫으로 거른 것이다. 전체는 `fin_app_month`, `fin_app_series`(159), 광고와 결제는 앱 이름으로 거른다.
고르는 규칙은 영문자와 숫자만 남긴 소문자에 `balllash`가 들어 있는지다. 회사 앱 `FinanceApp`, 서버 `fin_app_match`와 같다.
고른 기간에 BallLash 기록이 하나도 없으면 위에 안내 한 줄이 뜬다. 0원만 보이면 고장으로 읽힌다.

## DogPuzzle

https://dogadm.koinoroom.com 을 프레임으로 띄운다. 로그인은 그 안에서 따로 한다. 「새 창으로 열기」도 있다.
`index.html` CSP의 `frame-src`가 이 주소만 연다. 프레임은 한 번만 만들고 다른 메뉴로 가는 동안 숨겨 두어 쓰던 화면이 남는다.

## 파일

- `api.js` 로그인, 2차 인증, DB 함수 호출. BallLash 서버와 DogPuzzle 서버(`dp`) 둘.
- `app.js` 화면. 틀과 메뉴, BallLash 화면, 재무 화면, DogPuzzle 프레임.
- `fin.js` 재무 계산과 표기. 금액(원 반올림, 달러 두 자리, 수익 달러 여섯 자리), 기간, 합계, 고정 비용 상태와 안내 글. 화면이 없어 node로 따로 돌려 볼 수 있다.
- `ui.js` 공통 조각, `app.css` 모양.

BallLash 화면이 부르는 DB 함수는 BallLash 저장소 `server/sql/001_init.sql`의 `adm_` 함수들이다.

빌드 과정은 없다. main에 푸시하면 GitHub Pages가 그대로 올린다.
