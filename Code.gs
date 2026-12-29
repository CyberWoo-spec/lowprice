/**
 * 모아최저가 — 완전 무료 Google Sheets + Apps Script DB (Code.gs)
 * ============================================================
 * 사용법 (4단계)
 *  1) 새 구글 시트 만들기 → https://sheets.new
 *  2) 시트 상단 메뉴  확장 프로그램 → Apps Script  열기
 *  3) 이 코드 전체를 붙여넣고 저장(Ctrl+S). 아래 ADMIN_PIN 을 내 비밀번호로 바꾸세요.
 *     (원하면 편집기에서 setAdminPin('내비밀번호') 를 한 번 실행해 Script Properties에 저장해도 됩니다
 *      — Script Properties의 ADMIN_PIN 이 항상 우선합니다.)
 *  4) 오른쪽 위  배포 → 새 배포 → 유형: 웹 앱
 *        · 설명: moa-lowprice-db
 *        · 실행 계정: 나
 *        · 액세스 권한: 모든 사용자
 *     → 배포 → 나온 웹 앱 URL(…/exec)을 admin.html ‘DB 연결 · 설정’의 입력칸에 붙여넣기!
 *
 * 시트 탭은 처음 호출 때 자동으로 만들어집니다.
 *   · products : id, name, description, price, shipping_fee, unit, image_data, status, sort_order, updated_at
 *   · orders   : id, created_at, status, product_id, product_name, unit_price, qty, shipping_fee, total_price, buyer_name, buyer_phone, buyer_address, note
 *
 * API
 *  GET  ?action=ping                              → { ok:true, service:"moa-lowprice-db", productsCount, ordersCount }
 *  GET  ?action=products                          → 공개 제품 목록 (소비자용 · PIN 불필요)
 *  GET  ?action=orders&pin=...                    → PIN 일치 시 주문 목록
 *  GET  ?action=all&pin=...                       → PIN 일치 시 제품 + 주문
 *  POST (Content-Type: text/plain · JSON 본문)
 *       action=order_create    (공개 · 소비자 주문 접수 · 서버가 total_price 재계산 · ORD-YYYYMMDD-XXXX)
 *       action=product_save    (PIN 필수)
 *       action=product_delete  (PIN 필수)
 *       action=order_status    (PIN 필수)
 *       action=order_delete    (PIN 필수)
 */

const ADMIN_PIN = 'CHANGE_ME_2027'; // ← 판매자 비밀번호로 바꾸세요! (Script Properties의 ADMIN_PIN이 있으면 그 값이 우선)

const PRODUCTS_SHEET = 'products';
const ORDERS_SHEET = 'orders';
const PRODUCTS_HEADERS = ['id', 'name', 'description', 'price', 'shipping_fee', 'unit', 'image_data', 'status', 'sort_order', 'updated_at'];
const ORDERS_HEADERS = ['id', 'created_at', 'status', 'product_id', 'product_name', 'unit_price', 'qty', 'shipping_fee', 'total_price', 'buyer_name', 'buyer_phone', 'buyer_address', 'note'];
const PRODUCT_STATUSES = ['판매중', '품절'];
const ORDER_STATUSES = ['접수', '발송완료', '취소'];
const MAX_IMAGE_CHARS = 50000; // 구글 시트 셀 최대 50,000자 (관리자 화면은 35,000자 이하로 자동 압축해 보냅니다)

// ------------------------------------------------------------
//  PIN · 유틸
// ------------------------------------------------------------
function getAdminPin_() {
  try {
    var p = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
    if (p && String(p).trim() !== '') return String(p).trim();
  } catch (err) {}
  return String(ADMIN_PIN);
}

/** Script Properties에 ADMIN_PIN을 저장하고 싶을 때 편집기에서 한 번 실행: setAdminPin('내비밀번호') */
function setAdminPin(pin) {
  if (!pin) throw new Error('pin is required');
  PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', String(pin).trim());
}

function pinOk_(pin) {
  var given = String(pin == null ? '' : pin).trim();
  var expect = getAdminPin_();
  return given !== '' && given === expect;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  var lastRow = sh.getLastRow();
  if (lastRow === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    var first = sh.getRange(1, 1, 1, headers.length).getValues()[0];
    var empty = true;
    for (var i = 0; i < first.length; i++) {
      if (String(first[i] == null ? '' : first[i]).trim() !== '') { empty = false; break; }
    }
    if (empty) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

function productsSheet_() { return sheet_(PRODUCTS_SHEET, PRODUCTS_HEADERS); }
function ordersSheet_() { return sheet_(ORDERS_SHEET, ORDERS_HEADERS); }

/** 편집기에서 한 번 실행해 두면 두 시트를 미리 만들어 둡니다. */
function initSheets() {
  productsSheet_();
  ordersSheet_();
  return 'products / orders 시트 준비 완료';
}

function objectsFromSheet_(sh, headers) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, headers.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    var o = {};
    var blank = true;
    for (var c = 0; c < headers.length; c++) {
      var v = row[c];
      if (v instanceof Date) v = v.toISOString();
      if (typeof v === 'string') v = v.trim();
      if (v !== '' && v !== null && v !== undefined) blank = false;
      o[headers[c]] = v;
    }
    if (blank) continue;
    o.__row = r + 2;
    out.push(o);
  }
  return out;
}

function productOut_(p) {
  return {
    id: String(p.id == null ? '' : p.id),
    name: String(p.name == null ? '' : p.name),
    description: String(p.description == null ? '' : p.description),
    price: Number(p.price) || 0,
    shipping_fee: Number(p.shipping_fee) || 0,
    unit: String(p.unit == null ? '' : p.unit),
    image_data: String(p.image_data == null ? '' : p.image_data),
    status: PRODUCT_STATUSES.indexOf(String(p.status)) >= 0 ? String(p.status) : '판매중',
    sort_order: Number(p.sort_order) || 0,
    updated_at: String(p.updated_at == null ? '' : p.updated_at)
  };
}

function orderOut_(o) {
  return {
    id: String(o.id == null ? '' : o.id),
    created_at: String(o.created_at == null ? '' : o.created_at),
    status: ORDER_STATUSES.indexOf(String(o.status)) >= 0 ? String(o.status) : '접수',
    product_id: String(o.product_id == null ? '' : o.product_id),
    product_name: String(o.product_name == null ? '' : o.product_name),
    unit_price: Number(o.unit_price) || 0,
    qty: Number(o.qty) || 0,
    shipping_fee: Number(o.shipping_fee) || 0,
    total_price: Number(o.total_price) || 0,
    buyer_name: String(o.buyer_name == null ? '' : o.buyer_name),
    buyer_phone: String(o.buyer_phone == null ? '' : o.buyer_phone),
    buyer_address: String(o.buyer_address == null ? '' : o.buyer_address),
    note: String(o.note == null ? '' : o.note)
  };
}

function sortProducts_(list) {
  return list.sort(function (a, b) {
    if (a.status !== b.status) return a.status === '판매중' ? -1 : 1;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return (Number(a.id) || 0) - (Number(b.id) || 0);
  });
}

function readProducts_() {
  return sortProducts_(objectsFromSheet_(productsSheet_(), PRODUCTS_HEADERS).map(productOut_));
}

function readOrders_() {
  return objectsFromSheet_(ordersSheet_(), ORDERS_HEADERS).map(orderOut_).sort(function (a, b) {
    return String(b.created_at).localeCompare(String(a.created_at));
  });
}

// ------------------------------------------------------------
//  GET
// ------------------------------------------------------------
function doGet(e) {
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var action = String(p.action || '').trim();

    if (action === 'ping') {
      var ps = productsSheet_();
      var os = ordersSheet_();
      return json_({
        ok: true,
        service: 'moa-lowprice-db',
        productsCount: Math.max(0, ps.getLastRow() - 1),
        ordersCount: Math.max(0, os.getLastRow() - 1),
        time: new Date().toISOString()
      });
    }

    if (action === 'products') {
      return json_({ ok: true, products: readProducts_() });
    }

    if (action === 'orders' || action === 'all') {
      if (!pinOk_(p.pin)) return json_({ ok: false, error: 'unauthorized' });
      var orders = readOrders_();
      if (action === 'orders') return json_({ ok: true, orders: orders });
      return json_({ ok: true, products: readProducts_(), orders: orders });
    }

    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: 'server_error', message: String((err && err.message) || err) });
  }
}

// ------------------------------------------------------------
//  POST
// ------------------------------------------------------------
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    locked = lock.tryLock(10000);
    if (!locked) return json_({ ok: false, error: 'busy' });

    var body = {};
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      return json_({ ok: false, error: 'bad_json' });
    }
    if (!body || typeof body !== 'object') return json_({ ok: false, error: 'bad_json' });

    var action = String(body.action || '').trim();

    // 공개: 소비자 주문 접수 (PIN 불필요 · 서버가 금액을 다시 계산)
    if (action === 'order_create') return json_(handleOrderCreate_(body));

    // 관리자 전용: PIN 필수
    if (action === 'product_save' || action === 'product_delete' || action === 'order_status' || action === 'order_delete') {
      if (!pinOk_(body.pin)) return json_({ ok: false, error: 'unauthorized' });
      if (action === 'product_save') return json_(handleProductSave_(body));
      if (action === 'product_delete') return json_(handleProductDelete_(body));
      if (action === 'order_status') return json_(handleOrderStatus_(body));
      if (action === 'order_delete') return json_(handleOrderDelete_(body));
    }

    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: 'server_error', message: String((err && err.message) || err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (err) {} }
  }
}

// ------------------------------------------------------------
//  주문 접수 (공개)
// ------------------------------------------------------------
function nextOrderId_(d) {
  var tz = Session.getScriptTimeZone();
  var stamp = Utilities.formatDate(d, tz, 'yyyyMMdd');
  var prefix = 'ORD-' + stamp + '-';
  var max = 0;
  var orders = objectsFromSheet_(ordersSheet_(), ORDERS_HEADERS);
  for (var i = 0; i < orders.length; i++) {
    var oid = String(orders[i].id == null ? '' : orders[i].id);
    if (oid.indexOf(prefix) === 0) {
      var n = parseInt(oid.slice(prefix.length), 10);
      if (isFinite(n) && n > max) max = n;
    }
  }
  return prefix + ('0000' + (max + 1)).slice(-4);
}

function handleOrderCreate_(body) {
  var pid = String(body.product_id == null ? '' : body.product_id).trim();
  var products = objectsFromSheet_(productsSheet_(), PRODUCTS_HEADERS).map(productOut_);
  var product = null;
  for (var i = 0; i < products.length; i++) {
    if (String(products[i].id) === pid) { product = products[i]; break; }
  }
  if (!product) return { ok: false, error: 'product_not_found' };
  if (product.status !== '판매중') return { ok: false, error: 'sold_out' };

  var qty = Math.floor(Number(body.qty));
  if (!isFinite(qty) || qty < 1) return { ok: false, error: 'invalid_qty' };
  if (qty > 999) qty = 999;

  var buyer_name = String(body.buyer_name == null ? '' : body.buyer_name).replace(/\s+/g, ' ').trim().slice(0, 40);
  var buyer_phone = String(body.buyer_phone == null ? '' : body.buyer_phone).trim().slice(0, 30);
  var buyer_address = String(body.buyer_address == null ? '' : body.buyer_address).replace(/\s+/g, ' ').trim().slice(0, 200);
  var note = String(body.note == null ? '' : body.note).trim().slice(0, 200);

  var digits = buyer_phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return { ok: false, error: 'invalid_phone' };
  if (!buyer_address) return { ok: false, error: 'invalid_address' };

  // 금액은 클라이언트 값을 쓰지 않고 제품 시트의 단가·배송비로 서버가 다시 계산합니다.
  var unit_price = Number(product.price) || 0;
  var shipping_fee = Number(product.shipping_fee) || 0;
  var total_price = unit_price * qty + shipping_fee;

  var now = new Date();
  var rec = {
    id: nextOrderId_(now),
    created_at: now.toISOString(),
    status: '접수',
    product_id: product.id,
    product_name: product.name,
    unit_price: unit_price,
    qty: qty,
    shipping_fee: shipping_fee,
    total_price: total_price,
    buyer_name: buyer_name,
    buyer_phone: buyer_phone,
    buyer_address: buyer_address,
    note: note
  };

  ordersSheet_().appendRow(ORDERS_HEADERS.map(function (h) {
    return rec[h] == null ? '' : rec[h];
  }));

  return { ok: true, order: orderOut_(rec) };
}

// ------------------------------------------------------------
//  제품 저장 / 삭제 (PIN 필수)
// ------------------------------------------------------------
function handleProductSave_(body) {
  var p = body.product || {};
  var sh = productsSheet_();
  var rows = objectsFromSheet_(sh, PRODUCTS_HEADERS);
  var id = (p.id == null) ? '' : String(p.id).trim();

  var existing = null;
  var existingRow = -1;
  if (id !== '') {
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === id) { existing = productOut_(rows[i]); existingRow = rows[i].__row; break; }
    }
  }

  var name = String(p.name == null ? (existing ? existing.name : '') : p.name).replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) return { ok: false, error: 'invalid_name' };

  var price = Math.round(Number(p.price == null ? (existing ? existing.price : 0) : p.price));
  if (!isFinite(price) || price <= 0) return { ok: false, error: 'invalid_price' };

  var shipRaw = Number(p.shipping_fee == null ? (existing ? existing.shipping_fee : 0) : p.shipping_fee);
  var shipping_fee = (isFinite(shipRaw) && shipRaw > 0) ? Math.round(shipRaw) : 0;

  var description = String(p.description == null ? (existing ? existing.description : '') : p.description).trim().slice(0, 300);
  var unit = String(p.unit == null ? (existing ? existing.unit : '') : p.unit).trim().slice(0, 20);
  var image_data = String(p.image_data == null ? (existing ? existing.image_data : '') : p.image_data).trim();
  var status = String(p.status == null ? (existing ? existing.status : '판매중') : p.status).trim();
  if (PRODUCT_STATUSES.indexOf(status) < 0) status = '판매중';
  var sortRaw = Number(p.sort_order == null ? (existing ? existing.sort_order : 0) : p.sort_order);
  var sort_order = isFinite(sortRaw) ? Math.round(sortRaw) : 0;

  if (image_data.length > MAX_IMAGE_CHARS) return { ok: false, error: 'image_too_large', max: MAX_IMAGE_CHARS };
  if (image_data !== '' && !/^data:image\//i.test(image_data) && !/^https?:\/\//i.test(image_data)) {
    return { ok: false, error: 'invalid_image' };
  }

  var updated_at = new Date().toISOString();
  var rec;

  if (existing) {
    rec = {
      id: existing.id, name: name, description: description, price: price, shipping_fee: shipping_fee,
      unit: unit, image_data: image_data, status: status, sort_order: sort_order, updated_at: updated_at
    };
    sh.getRange(existingRow, 1, 1, PRODUCTS_HEADERS.length).setValues([PRODUCTS_HEADERS.map(function (h) { return rec[h]; })]);
  } else {
    var maxId = 0;
    for (var j = 0; j < rows.length; j++) {
      var n = parseInt(String(rows[j].id), 10);
      if (isFinite(n) && n > maxId) maxId = n;
    }
    rec = {
      id: String(maxId + 1), name: name, description: description, price: price, shipping_fee: shipping_fee,
      unit: unit, image_data: image_data, status: status, sort_order: sort_order, updated_at: updated_at
    };
    sh.appendRow(PRODUCTS_HEADERS.map(function (h) { return rec[h]; }));
  }

  return { ok: true, product: rec };
}

function handleProductDelete_(body) {
  var id = String(body.id == null ? '' : body.id).trim();
  if (id === '') return { ok: false, error: 'missing_id' };
  var sh = productsSheet_();
  var rows = objectsFromSheet_(sh, PRODUCTS_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === id) {
      sh.deleteRow(rows[i].__row);
      return { ok: true, id: id };
    }
  }
  return { ok: false, error: 'not_found' };
}

// ------------------------------------------------------------
//  주문 상태 변경 / 삭제 (PIN 필수)
// ------------------------------------------------------------
function handleOrderStatus_(body) {
  var id = String(body.id == null ? '' : body.id).trim();
  var status = String(body.status == null ? '' : body.status).trim();
  if (ORDER_STATUSES.indexOf(status) < 0) return { ok: false, error: 'invalid_status' };
  var sh = ordersSheet_();
  var rows = objectsFromSheet_(sh, ORDERS_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === id) {
      var statusCol = ORDERS_HEADERS.indexOf('status') + 1;
      sh.getRange(rows[i].__row, statusCol, 1, 1).setValue(status);
      var updated = orderOut_(rows[i]);
      updated.status = status;
      return { ok: true, order: updated };
    }
  }
  return { ok: false, error: 'not_found' };
}

function handleOrderDelete_(body) {
  var id = String(body.id == null ? '' : body.id).trim();
  if (id === '') return { ok: false, error: 'missing_id' };
  var sh = ordersSheet_();
  var rows = objectsFromSheet_(sh, ORDERS_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === id) {
      sh.deleteRow(rows[i].__row);
      return { ok: true, id: id };
    }
  }
  return { ok: false, error: 'not_found' };
}
