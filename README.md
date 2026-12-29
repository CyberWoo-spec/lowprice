# 모아최저가 — 소비자 사이트 · 판매자 관리(무료 구글 시트 DB)

소비자는 **최저가 찾기 + 판매자 추천 제품 주문**, 판매자는 **제품 등록·주문 관리**를 하는 두 화면으로 분리된 정적 웹사이트입니다.
외부 CDN·폰트·스크립트 없이 동작하며, 백엔드는 **완전 무료인 Google Sheets + Google Apps Script 웹 앱**이 담당합니다.

| 화면 | 주소 | 파일 |
|---|---|---|
| 소비자 전용 | https://cyberwoo-spec.github.io/lowprice/ | `index.html` |
| 판매자 관리 | https://cyberwoo-spec.github.io/lowprice/admin.html | `admin.html` |
| 기본 DB 설정 | — | `config.js` |
| 무료 DB 백엔드 | Apps Script에 붙여넣기 | `Code.gs` |

## 파일 구성

- `index.html` — 소비자 전용 (관리자 기능 0개)
  - **위쪽 절반 · 최저가 찾기**: Web Speech API(`ko-KR`) 음성 검색(미지원·권한 거부 시 키보드 마이크 안내), 빠른 칩 5종, 6개 쇼핑몰 바로가기(네이버 쇼핑·쿠팡·다나와 낮은가격순, 에누리·11번가·G마켓 검색), 단가 계산기(최대 5개 후보 → ‘최저가 1위’ 강조)
  - **아래쪽 절반 · 판매자 추천 제품 · 바로 주문**: 구글 시트 DB(`GET ?action=products`)에서 실시간 제품 로드 → 카드(사진·제품명·설명·단가/단위/배송비·`주문하기`, 품절 표시) → 주문 시트(수량 +/−, 이름·주소·연락처·메모, 자동 총액) → `주문 접수하기`
    - DB 연결 시: `POST text/plain` JSON(`action=order_create`)으로 구글 시트 `orders` 탭에 실제 행 추가 (`ORD-YYYYMMDD-XXXX`)
    - DB 미연결 시: `localStorage`(`moa_db_orders`)에 임시 저장 + `주문 확인 완료 (DB 미연결 · 문자/구글폼으로 전송 가능)` 안내
    - 주문 완료 후: 주문 요약 복사 · `문자로 보내기(sms:)` · (설정 시) `구글 폼 열기`
  - 맨 아래 푸터 `<a href="admin.html">판매자 관리</a>`, 카카오톡 인앱 브라우저 탈출 배너
- `admin.html` — 판매자 전용 대시보드 (모바일 1열 · PC 2열, 라이트/다크, 44px 터치, `alert/confirm/prompt` 0건)
  - 상단 바: **모아최저가 · 판매자 관리** + `소비자 화면 보기(index.html)` + DB 상태 배지(`🟢 구글 시트 DB 연결됨` / `🟡 로컬 임시 모드`)
  - **탭 1 제품 관리**: 새 제품 등록 / 수정 / 삭제, 판매상태(판매중/품절) 토글, 사진 업로드(Canvas 최대 400px JPEG 품질 조정 → **35,000자 이하 base64 dataURL** 자동 압축) 또는 외부 이미지 URL(`https://…`). DB 연결 시 `POST product_save / product_delete`(PIN 필수), 미연결 시 `localStorage`(`moa_db_products`) 저장 — 같은 브라우저의 `index.html`과 즉시 연동
  - **탭 2 주문 관리 & 엑셀**: 주문 목록(주문번호·일시·상태·상품·수량·총액·구매자·연락처·주소·메모), 상태 변경(`접수`/`발송완료`/`취소`), 주문 복사, `전화 걸기(tel:)`, `문자 보내기(sms:)`, 삭제, `새로고침`, **진짜 `.xlsx` 다운로드**(순수 JS OpenXML/ZIP) + **CSV 다운로드**(UTF-8 BOM)
  - **탭 3 DB 연결 · 설정**: Apps Script 웹 앱 URL(`apiUrl`) 저장·`연결 테스트`, 판매자 비밀번호(`admin_pin`), 문자 받을 번호(`orderPhone`), 구글 폼 URL·응답 시트 URL(선택), `Code.gs 코드 복사` 버튼 + 4단계 무료 연결 가이드, **연결된 소비자 공유 링크**(`…/lowprice/?db=<encoded_apiUrl>`) 복사
- `config.js` — 기본값 `window.MOA_DB_CONFIG = { apiUrl, googleFormUrl, googleSheetUrl, orderPhone }` (모두 빈 값 = 로컬 임시 모드)
- `Code.gs` — Google Apps Script 백엔드 (아래 참고)

## 무료 DB 연결 (4단계)

1. 새 구글 시트 만들기 — https://sheets.new
2. 시트 상단 `확장 프로그램 → Apps Script`
3. `admin.html`의 **Code.gs 코드 복사**를 눌러 편집기의 기본 코드를 지우고 붙여넣은 뒤 저장(Ctrl+S). 코드 맨 위 `ADMIN_PIN = 'CHANGE_ME_2027'`을 내 비밀번호로 수정(또는 편집기에서 `setAdminPin('내비밀번호')` 한 번 실행 → Script Properties의 `ADMIN_PIN`이 항상 우선)
4. `배포 → 새 배포 → 유형: 웹 앱`, 실행 계정: 나, **액세스 권한: 모든 사용자** → 배포 → 나온 `…/exec` URL을 `admin.html`의 **DB 연결 · 설정**에 붙여넣고 `연결 테스트` → `설정 저장`

연결하면 첫 호출 때 `products`, `orders` 시트가 자동으로 만들어집니다.

### Code.gs API · 보안

- `GET ?action=ping` → `{ ok:true, service:"moa-lowprice-db", productsCount, ordersCount }`
- `GET ?action=products` → 공개 제품 목록 (소비자용 · PIN 불필요, 판매중 우선 정렬)
- `GET ?action=orders&pin=…` / `?action=all&pin=…` → **PIN 일치 시에만** 주문(또는 제품+주문) 반환
- `POST` (본문 JSON, `Content-Type: text/plain`으로 CORS preflight 회피)
  - `order_create` — 공개(소비자 주문). 서버가 제품 시트의 단가·배송비를 다시 읽어 `total_price = unit_price × qty + shipping_fee` 재계산, 상태 `접수`, 고유 `ORD-YYYYMMDD-XXXX` 번호 부여
  - `product_save` / `product_delete` / `order_status` / `order_delete` — **`ADMIN_PIN` 필수**(틀리면 `{ ok:false, error:"unauthorized" }`)
- `LockService.getScriptLock()`으로 동시 주문 충돌 방지, 이미지 `data:image/…`·`http(s)://`만 허용(셀 한도 50,000자 검증)
- 판매자 비밀번호는 공개 파일(`config.js`)에 넣지 마세요 — `admin.html` 설정 화면에서 이 브라우저(localStorage)에만 저장됩니다.

## 기본 방문자에게 한 줄로 연결하기 (`config.js`)

Apps Script URL을 받으면 `config.js`의 `apiUrl`만 채워 커밋·푸시하면 `https://cyberwoo-spec.github.io/lowprice/` 를 여는 모든 소비자가 같은 구글 시트 DB를 봅니다.

```js
window.MOA_DB_CONFIG = {
  apiUrl: "https://script.google.com/macros/s/AKfycb..../exec",
  googleFormUrl: "",
  googleSheetUrl: "",
  orderPhone: "010-0000-0000"
};
```

소비자 화면의 DB 주소 우선순위: `?db=<url>` 공유 링크 → 이 브라우저 `localStorage`(`moa_db_settings`) → `config.js` 기본값.

## localStorage 키 (같은 브라우저에서 소비자·판매자 화면이 공유)

| 키 | 내용 |
|---|---|
| `moa_db_settings` | `{ apiUrl, adminPin, orderPhone, googleFormUrl, googleSheetUrl }` |
| `moa_db_products` | 로컬 임시 모드 제품 목록 (DB 미연결 시) |
| `moa_db_orders` | 로컬 임시 모드 주문 목록 (DB 미연결 시) |
| `moa.gh.calc.v1` | 단가 계산기 후보(최대 5개) |

## 한계

- GitHub Pages에는 서버가 없어, **DB를 연결하지 않으면** 제품·주문이 그 브라우저(localStorage)에만 저장됩니다.
- 이 앱은 쇼핑몰 가격을 긁어오지 않으며 임의의 가격을 표시하지 않습니다(쇼핑몰 검색 페이지로 바로 연결).
- `문자로 보내기(sms:)`·`전화 걸기(tel:)`는 기기의 문자·전화 앱만 열고 자동으로 발송하지 않습니다.
