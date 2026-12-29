// 모아최저가 — 기본 DB 설정 (누구나 보는 공개 파일입니다. 비밀번호는 여기에 넣지 마세요!)
//
// 지금은 모두 비어 있습니다(로컬 임시 모드).
// 나중에 판매자가 admin.html → ‘DB 연결 · 설정’에서 만든 Google Apps Script 웹 앱을
// 모든 방문자의 기본값으로 연결하고 싶으면, 아래 apiUrl 한 줄에 주소를 넣고 커밋·푸시하면
// https://cyberwoo-spec.github.io/lowprice/ 를 여는 모든 소비자가 같은 구글 시트 DB를 봅니다.
//
// 예)
// window.MOA_DB_CONFIG = {
//   apiUrl: "https://script.google.com/macros/s/AKfycb..../exec",
//   googleFormUrl: "",
//   googleSheetUrl: "",
//   orderPhone: "010-0000-0000"
// };
//
// ※ 판매자 비밀번호(ADMIN_PIN)는 이 파일에 절대 적지 마세요. 관리자 화면(admin.html)의
//    ‘DB 연결 · 설정’에서 이 브라우저에만 저장되며, 실제 검증은 Code.gs(Apps Script)가 합니다.
window.MOA_DB_CONFIG = {
  apiUrl: "",
  googleFormUrl: "",
  googleSheetUrl: "",
  orderPhone: ""
};
