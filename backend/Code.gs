/**
 * =====================================================================
 * COWAY VINA FAQ & TRỢ LÝ AI — MÁY CHỦ GOOGLE APPS SCRIPT (Code.gs)
 * ---------------------------------------------------------------------
 * - Lưu FAQ, tri thức website, bảng tra cứu trên Google Sheet
 * - Đăng nhập Admin kiểm tra phía máy chủ (SHA-256 + token phiên)
 * - Trợ lý AI: gọi Gemini API, khóa API giấu trong Script Properties
 * - Cập nhật tri thức từ cowayvina.com.vn (nút trong Admin + lịch hằng tuần)
 * - Giới hạn lượt hỏi, mã truy cập tùy chọn, nhật ký câu hỏi
 * Cài đặt: xem backend/HUONG-DAN-CAI-DAT.md
 * =====================================================================
 */

var SHEET = { FAQ: 'FAQ', KB: 'KB', TABLES: 'TABLES', SETTINGS: 'SETTINGS', ADMINS: 'ADMINS', LOG: 'CHAT_LOG' };
var FAQ_COLS = ['id', 'code', 'topic_id', 'topic_no', 'topic_name', 'part', 'slide', 'question', 'answer', 'tip', 'priority', 'active', 'updated_at'];
var KB_COLS = ['id', 'type', 'source', 'title', 'url', 'text', 'active', 'updated_at'];
var TABLE_COLS = ['id', 'title', 'json', 'updated_at'];
var LOG_COLS = ['time', 'client', 'question', 'understanding', 'sources', 'mode', 'ms', 'feedback'];

var DEFAULT_SETTINGS = {
  faq_version: '1',
  kb_version: '1',
  web_updated_at: '',
  ai_enabled: 'true',
  gemini_model: 'gemini-flash-latest',
  daily_chat_limit: '1500',
  client_hourly_limit: '40',
  access_code: '',
  crawl_sitemap: 'true',
  crawl_max_pages: '60',
  site_urls: [
    'https://cowayvina.com.vn/',
    'https://cowayvina.com.vn/introduction.html',
    'https://cowayvina.com.vn/water-care.html',
    'https://cowayvina.com.vn/air-care.html',
    'https://cowayvina.com.vn/rental.html',
    'https://cowayvina.com.vn/service.html',
    'https://cowayvina.com.vn/membership-package.html',
    'https://cowayvina.com.vn/cody.html',
    'https://cowayvina.com.vn/solutions-for-businesses.html',
    'https://cowayvina.com.vn/trang-tra-cuu-thanh-toan.html',
    'https://cowayvina.com.vn/shopping-guide.html',
    'https://cowayvina.com.vn/chinh-sach-giao-hang-va-doi-tra.html',
    'https://cowayvina.com.vn/chinh-sach-bao-hanh.html',
    'https://cowayvina.com.vn/faq.html',
    'https://cowayvina.com.vn/khuyen-mai.html',
    'https://cowayvina.com.vn/goi-tra-gop-cho-may-loc-coway.html',
    'https://cowayvina.com.vn/may-loc-nuoc-neo-plus.html',
    'https://cowayvina.com.vn/may-loc-nuoc-core.html',
    'https://cowayvina.com.vn/may-loc-nuoc-lam-da-ais.html',
    'https://cowayvina.com.vn/may-loc-nuoc-villaem-3.html',
    'https://cowayvina.com.vn/may-loc-nuoc-villaem-2.html',
    'https://cowayvina.com.vn/may-loc-nuoc-ombak.html',
    'https://cowayvina.com.vn/may-loc-nuoc-harry.html',
    'https://cowayvina.com.vn/may-loc-nuoc-cinnamon.html',
    'https://cowayvina.com.vn/may-loc-khong-khi-classic.html',
    'https://cowayvina.com.vn/may-loc-khong-khi-storm.html',
    'https://cowayvina.com.vn/may-loc-khong-khi-tornado.html',
    'https://cowayvina.com.vn/may-loc-khong-khi-platform-600.html',
    'https://cowayvina.com.vn/may-loc-khong-khi-giant.html'
  ].join('\n')
};

/* =====================================================================
 * 1. CÀI ĐẶT BAN ĐẦU — chạy hàm setup() MỘT LẦN trong trình soạn Apps Script
 * =================================================================== */
function setup() {
  var ss = SpreadsheetApp.getActive();
  ensureSheet_(SHEET.FAQ, FAQ_COLS);
  ensureSheet_(SHEET.KB, KB_COLS);
  ensureSheet_(SHEET.TABLES, TABLE_COLS);
  ensureSheet_(SHEET.SETTINGS, ['key', 'value']);
  ensureSheet_(SHEET.ADMINS, ['username', 'hash', 'role', 'updated_at']);
  ensureSheet_(SHEET.LOG, LOG_COLS);
  var cur = readSettings_();
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { if (cur[k] === undefined) writeSetting_(k, DEFAULT_SETTINGS[k]); });
  var admins = readRows_(SHEET.ADMINS);
  if (!admins.length) {
    appendRows_(SHEET.ADMINS, [['admin', sha256_('admin::Coway@2026'), 'owner', new Date().toISOString()]]);
  }
  Logger.log('Đã khởi tạo xong. Tài khoản Admin mặc định: admin / Coway@2026 — hãy đổi ngay trong trang Quản trị.');
  return ss.getUrl();
}

/** Tạo lịch tự động cập nhật website mỗi sáng thứ Hai (chạy 1 lần nếu muốn) */
function installWeeklyCrawl() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'scheduledCrawl') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('scheduledCrawl').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(6).create();
  Logger.log('Đã cài lịch cập nhật website hằng tuần (thứ Hai, 6h sáng).');
}
function scheduledCrawl() { crawlWebsite_(); }

/** Đặt khóa Gemini trực tiếp trong trình soạn (thay cho nhập ở trang Admin) */
function setGeminiKeyManually() {
  PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', 'DAN_KHOA_GEMINI_VAO_DAY');
}

/* =====================================================================
 * 2. ĐIỂM VÀO HTTP
 * =================================================================== */
function doGet() {
  return json_({ ok: true, service: 'Coway Vina FAQ API', time: new Date().toISOString() });
}

function doPost(e) {
  var req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, message: 'Dữ liệu gửi lên không hợp lệ' }); }
  var fn = ROUTES[req.action];
  if (!fn) return json_({ ok: false, message: 'Hành động không hợp lệ: ' + req.action });
  try { return json_(fn(req)); }
  catch (err) { return json_({ ok: false, message: String((err && err.message) || err) }); }
}

var ROUTES = {
  bootstrap: apiBootstrap_,
  faq_list: function (r) { requireCode_(r); return { ok: true, data: buildFaqPayload_() }; },
  kb_list: function (r) { requireCode_(r); return { ok: true, data: buildKbPayload_() }; },
  chat: apiChat_,
  feedback: apiFeedback_,
  admin_login: apiLogin_,
  admin_logout: function (r) { CacheService.getScriptCache().remove('tok_' + r.token); return { ok: true }; },
  admin_stats: withAdmin_(apiStats_),
  admin_faq_save: withAdmin_(apiFaqSave_),
  admin_faq_delete: withAdmin_(apiFaqDelete_),
  admin_faq_import: withAdmin_(apiFaqImport_),
  admin_tables_save: withAdmin_(apiTablesSave_),
  admin_kb_save: withAdmin_(apiKbSave_),
  admin_kb_delete: withAdmin_(apiKbDelete_),
  admin_kb_import: withAdmin_(apiKbImport_),
  admin_crawl: withAdmin_(function () { return crawlWebsite_(); }),
  admin_settings_get: withAdmin_(apiSettingsGet_),
  admin_settings_save: withAdmin_(apiSettingsSave_),
  admin_password: withAdmin_(apiPassword_),
  admin_logs: withAdmin_(apiLogs_),
  admin_test_ai: withAdmin_(apiTestAi_),
  admin_models: withAdmin_(function () { var n = listModels_(); return { ok: true, models: n, suggested: pickModel_(n) }; })
};

/* =====================================================================
 * 3. API CÔNG KHAI
 * =================================================================== */
function apiBootstrap_(r) {
  var st = readSettings_();
  if (st.access_code && String(r.access_code || '') !== String(st.access_code)) return { ok: false, need_code: true, message: 'Cần mã truy cập' };
  return {
    ok: true,
    faq_version: st.faq_version || '1',
    kb_version: st.kb_version || '1',
    ai_enabled: st.ai_enabled === 'true' && !!getKey_(),
    settings: { web_updated_at: st.web_updated_at || '' }
  };
}

function requireCode_(r) {
  var code = readSettings_().access_code;
  if (code && String(r.access_code || '') !== String(code)) throw new Error('Sai hoặc thiếu mã truy cập');
}

function buildFaqPayload_() {
  var st = readSettings_();
  var rows = readRows_(SHEET.FAQ);
  var topics = {};
  var items = [];
  rows.forEach(function (r) {
    if (!r.id || String(r.active).toUpperCase() === 'FALSE') return;
    var tid = String(r.topic_id || 'T99');
    if (!topics[tid]) topics[tid] = { id: tid, no: Number(r.topic_no) || Number(tid.replace(/\D/g, '')) || 99, name: String(r.topic_name || tid), parts: [] };
    if (r.part && topics[tid].parts.indexOf(String(r.part)) < 0) topics[tid].parts.push(String(r.part));
    items.push({ id: String(r.id), code: String(r.code || ''), topic: tid, part: String(r.part || ''), slide: String(r.slide || ''),
      q: String(r.question || ''), a: String(r.answer || ''), tip: String(r.tip || ''), prio: String(r.priority || '') });
  });
  var list = Object.keys(topics).map(function (k) { return topics[k]; }).sort(function (a, b) { return a.no - b.no; });
  list.forEach(function (t) { t.count = items.filter(function (i) { return i.topic === t.id; }).length; });
  return { version: st.faq_version || '1', updatedAt: new Date().toISOString(), topics: list, items: items };
}

function buildKbPayload_() {
  var st = readSettings_();
  var docs = readRows_(SHEET.KB).filter(function (r) { return r.id && String(r.active).toUpperCase() !== 'FALSE'; }).map(function (r) {
    return { id: String(r.id), type: String(r.type || 'web'), source: String(r.source || ''), title: String(r.title || ''), url: String(r.url || ''), text: String(r.text || ''), updated: String(r.updated_at || '') };
  });
  var tables = readRows_(SHEET.TABLES).map(function (r) { try { return JSON.parse(r.json); } catch (e) { return null; } }).filter(Boolean);
  return { version: st.kb_version || '1', updatedAt: new Date().toISOString(), webFetchedAt: st.web_updated_at || '', docs: docs, tables: tables };
}

/* ---------- Trợ lý AI ---------- */
var SYSTEM_PROMPT = [
  'Bạn là "Trợ lý FAQ Coway Vina" — chuyên gia hỗ trợ nghiệp vụ cho Health Planner (HP), cộng tác viên tư vấn bán máy lọc nước, máy lọc không khí Coway tại Việt Nam.',
  'QUY TRÌNH BẮT BUỘC:',
  '1) PHÂN TÍCH SÂU câu nói của HP: HP đang ở tình huống nào (đang tư vấn khách, làm hồ sơ, tính thu nhập, xử lý khiếu nại...), thực sự cần thông tin gì, cần con số, quy trình hay câu nói mẫu. Ghi ngắn gọn vào "understanding" (1 câu, bắt đầu bằng "Bạn đang...").',
  '2) CHỈ dùng thông tin trong phần NGUỒN được cung cấp. Không bịa con số, không suy đoán chính sách. Nếu nguồn không đủ, nói rõ "Chưa có trong dữ liệu" và gợi ý hỏi HM / Call Center 1800 556 892.',
  '3) Ưu tiên nguồn: website chính thức cowayvina.com.vn cho giá niêm yết, bảo hành, giao lắp, thông số; tài liệu nội bộ / FAQ cho hoa hồng, CCP, tuân thủ, kỹ năng. Nếu hai nguồn mâu thuẫn, nêu cả hai kèm nguồn và khuyên xác nhận với HM / Call Center.',
  '4) Trả lời NGẮN GỌN Ở MỨC VỪA ĐỦ: đi thẳng vào ý chính, giữ nguyên chính xác con số, đơn vị, mã máy. Dùng gạch đầu dòng "- " khi liệt kê, in đậm **từ khóa** quan trọng. Nếu hợp, thêm 1 câu "Gợi ý nói với khách:".',
  '5) Nếu câu hỏi mơ hồ: đưa câu trả lời khả dĩ nhất rồi hỏi lại 1 câu làm rõ ở cuối; đặt need_clarify = true.',
  '6) "suggestions": 3 câu hỏi tiếp theo HP rất có thể cần, dựa trên chính từ ngữ HP dùng (dòng máy, loại khách, hình thức thuê/mua...), viết như HP tự hỏi, mỗi câu dưới 15 từ.',
  '7) "sources": danh sách mã nguồn [ID] đã dùng thực sự.',
  '8) Xưng "mình", gọi HP là "bạn". Tuyệt đối không hướng dẫn hành vi vi phạm quy chế tuân thủ (đơn ảo, đứng tên hộ, tặng tháng ngoài chính sách...); nếu HP hỏi, cảnh báo rõ hậu quả theo quy chế.',
  'Trả về đúng JSON theo schema.'
].join('\n');

function apiChat_(r) {
  requireCode_(r);
  var st = readSettings_();
  if (st.ai_enabled !== 'true' || !getKey_()) throw new Error('AI chưa được bật');
  var question = String(r.message || '').slice(0, 800).trim();
  if (!question) throw new Error('Câu hỏi trống');
  rateLimit_(r.client_id, st);

  var contexts = (r.contexts || []).slice(0, 10).map(function (c) {
    return { id: String(c.id || '').slice(0, 40), kind: String(c.kind || ''), source: String(c.source || '').slice(0, 120), title: String(c.title || '').slice(0, 300), url: String(c.url || '').slice(0, 300), text: String(c.text || '').slice(0, 1200) };
  });
  var history = (r.history || []).slice(-6).map(function (h) { return (h.role === 'user' ? 'HP: ' : 'Trợ lý: ') + String(h.text || '').slice(0, 600); }).join('\n');
  var a = r.analysis || {};
  var userText = [
    history ? 'LỊCH SỬ HỘI THOẠI GẦN NHẤT:\n' + history + '\n' : '',
    'PHÂN TÍCH SƠ BỘ TỪ BỘ MÁY TÌM KIẾM: ' + String(a.understanding || '') +
      (a.products && a.products.length ? ' | Dòng máy: ' + a.products.join(', ') : '') +
      (a.customers && a.customers.length ? ' | Loại khách: ' + a.customers.join(', ') : ''),
    '',
    'NGUỒN:',
    contexts.map(function (c) { return '[' + c.id + '] (' + c.kind + ' | ' + c.source + (c.url ? ' | ' + c.url : '') + ') ' + c.title + '\n' + c.text; }).join('\n\n') || '(không có nguồn phù hợp)',
    '',
    'ĐỘ DÀI: ' + (r.compact ? 'HP đang dùng điện thoại — tối đa khoảng 80 từ, tối đa 4 gạch đầu dòng.' : 'Tối đa khoảng 140 từ.'),
    'CÂU HỎI MỚI CỦA HP: ' + question
  ].join('\n');

  var t0 = Date.now();
  var out = callGemini_(SYSTEM_PROMPT, userText, st.gemini_model || 'gemini-flash-latest');
  var ids = contexts.map(function (c) { return c.id; });
  var sources = (out.sources || []).map(String).filter(function (s) { return ids.indexOf(s) >= 0; });
  logChat_(r.client_id, question, out.understanding, sources.join(','), 'ai', Date.now() - t0);
  return {
    ok: true,
    understanding: String(out.understanding || ''),
    answer: String(out.answer || ''),
    suggestions: (out.suggestions || []).map(String).slice(0, 4),
    sources: sources,
    need_clarify: !!out.need_clarify
  };
}

function apiFeedback_(r) {
  logChat_(r.client_id, String(r.message || '').slice(0, 300), '', '', 'feedback', 0, String(r.value || ''));
  return { ok: true };
}

function callGemini_(system, user, model) {
  var key = getKey_();
  if (!key) throw new Error('Chưa cấu hình Gemini API Key');
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  var schema = {
    type: 'OBJECT',
    properties: {
      understanding: { type: 'STRING' },
      answer: { type: 'STRING' },
      suggestions: { type: 'ARRAY', items: { type: 'STRING' } },
      sources: { type: 'ARRAY', items: { type: 'STRING' } },
      need_clarify: { type: 'BOOLEAN' }
    },
    required: ['understanding', 'answer', 'suggestions', 'sources']
  };
  function attempt(withThinking) {
    var gen = { temperature: 0.3, maxOutputTokens: 2048, responseMimeType: 'application/json', responseSchema: schema };
    if (withThinking) gen.thinkingConfig = { thinkingBudget: 512 };
    var res = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen })
    });
    return { code: res.getResponseCode(), body: res.getContentText() };
  }
  var r = attempt(true);
  if (r.code === 400 && /thinking/i.test(r.body)) r = attempt(false);
  // Model đã ngừng / sai tên -> tự chọn model Flash khả dụng mới nhất và lưu lại
  if (r.code === 404 || (r.code === 400 && /not found|not supported|unknown model/i.test(r.body))) {
    var pick = pickModel_(listModels_());
    if (pick && pick !== model) {
      writeSetting_('gemini_model', pick);
      model = pick;
      url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
      r = attempt(true);
      if (r.code === 400 && /thinking/i.test(r.body)) r = attempt(false);
    }
  }
  if (r.code !== 200) {
    var msg = r.body;
    try { msg = JSON.parse(r.body).error.message; } catch (e) { /* giữ nguyên */ }
    throw new Error('Gemini lỗi ' + r.code + ': ' + String(msg).slice(0, 200));
  }
  var j = JSON.parse(r.body);
  var parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  var text = parts.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').trim();
  if (!text) throw new Error('Gemini không trả về nội dung');
  try { return JSON.parse(text); }
  catch (e) { return { understanding: '', answer: text.replace(/^```json|```$/g, ''), suggestions: [], sources: [] }; }
}

/** Danh sách model hỗ trợ generateContent của khóa API hiện tại */
function listModels_() {
  var key = getKey_();
  if (!key) return [];
  var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
  if (res.getResponseCode() !== 200) return [];
  return (JSON.parse(res.getContentText()).models || []).filter(function (m) {
    return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0;
  }).map(function (m) { return String(m.name).replace(/^models\//, ''); });
}

/** Chọn model Flash ổn định mới nhất (bỏ lite / image / audio / tts / live / embedding) */
function pickModel_(names) {
  var flash = names.filter(function (n) { return /flash/i.test(n) && !/lite|image|audio|tts|live|embed|thinking-exp/i.test(n); });
  if (flash.indexOf('gemini-flash-latest') >= 0) return 'gemini-flash-latest';
  function ver(n) { var m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; }
  flash.sort(function (a, b) { return (ver(b) - ver(a)) || (/preview|exp/.test(a) ? 1 : 0) - (/preview|exp/.test(b) ? 1 : 0); });
  return flash[0] || '';
}

function rateLimit_(client, st) {
  var cache = CacheService.getScriptCache();
  var hourKey = 'rl_' + String(client || 'anon').slice(0, 40) + '_' + Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMddHH');
  var n = Number(cache.get(hourKey) || 0) + 1;
  if (n > Number(st.client_hourly_limit || 40)) throw new Error('Bạn hỏi hơi nhiều trong 1 giờ, vui lòng thử lại sau ít phút');
  cache.put(hourKey, String(n), 3700);
  var props = PropertiesService.getScriptProperties();
  var dayKey = 'chat_' + Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMdd');
  var d = Number(props.getProperty(dayKey) || 0) + 1;
  if (d > Number(st.daily_chat_limit || 1500)) throw new Error('Đã hết lượt AI trong ngày, Trợ lý chuyển sang tìm kiếm thông minh');
  props.setProperty(dayKey, String(d));
}

function logChat_(client, q, understanding, sources, mode, ms, feedback) {
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.LOG);
    if (!sh) return;
    sh.appendRow([new Date(), String(client || ''), q, understanding || '', sources || '', mode, ms || 0, feedback || '']);
    if (sh.getLastRow() > 6000) sh.deleteRows(2, 1000);
  } catch (e) { /* bỏ qua lỗi ghi log */ }
}

/* =====================================================================
 * 4. ADMIN
 * =================================================================== */
function apiLogin_(r) {
  var user = String(r.user || '').trim().toLowerCase();
  var hash = sha256_(user + '::' + String(r.pass || ''));
  var cache = CacheService.getScriptCache();
  var failKey = 'fail_' + user;
  if (Number(cache.get(failKey) || 0) >= 5) throw new Error('Sai quá 5 lần, vui lòng thử lại sau 15 phút');
  var ok = readRows_(SHEET.ADMINS).some(function (a) { return String(a.username).toLowerCase() === user && String(a.hash) === hash; });
  if (!ok) { cache.put(failKey, String(Number(cache.get(failKey) || 0) + 1), 900); throw new Error('Sai tài khoản hoặc mật khẩu'); }
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('tok_' + token, user, 21600);
  return { ok: true, token: token, user: user };
}

function withAdmin_(fn) {
  return function (r) {
    var user = CacheService.getScriptCache().get('tok_' + String(r.token || ''));
    if (!user) return { ok: false, auth: false, message: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại' };
    CacheService.getScriptCache().put('tok_' + r.token, user, 21600);
    r._user = user;
    return fn(r);
  };
}

function apiStats_() {
  var st = readSettings_();
  var faq = readRows_(SHEET.FAQ);
  var kb = readRows_(SHEET.KB);
  var props = PropertiesService.getScriptProperties();
  var today = Number(props.getProperty('chat_' + Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMdd')) || 0);
  return {
    ok: true,
    faq_count: faq.filter(function (r) { return r.id && String(r.active).toUpperCase() !== 'FALSE'; }).length,
    kb_count: kb.length,
    webcrawl_count: kb.filter(function (r) { return r.type === 'webcrawl'; }).length,
    tables_count: readRows_(SHEET.TABLES).length,
    chats_today: today,
    faq_version: st.faq_version, kb_version: st.kb_version, web_updated_at: st.web_updated_at,
    ai_ready: !!getKey_(), ai_enabled: st.ai_enabled === 'true', sheet_url: SpreadsheetApp.getActive().getUrl()
  };
}

function faqRow_(it) {
  return [it.id, it.code || '', it.topic || it.topic_id || '', it.topic_no || '', it.topic_name || '', it.part || '', it.slide || '', it.q || '', it.a || '', it.tip || '', it.prio || '', it.active === false ? 'FALSE' : 'TRUE', new Date().toISOString()];
}

function apiFaqSave_(r) {
  var it = r.item || {};
  if (!it.q || !it.a) throw new Error('Thiếu câu hỏi hoặc câu trả lời');
  if (!it.id) it.id = (it.topic || 'T99') + '-NEW-' + Date.now().toString(36).toUpperCase();
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.FAQ);
    var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (x) { return String(x[0]); }) : [];
    var idx = ids.indexOf(String(it.id));
    var row = faqRow_(it);
    if (idx >= 0) sh.getRange(idx + 2, 1, 1, FAQ_COLS.length).setValues([row]);
    else sh.appendRow(row);
    bump_('faq_version');
  } finally { lock.releaseLock(); }
  return { ok: true, id: it.id };
}

function apiFaqDelete_(r) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.FAQ);
    var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (x) { return String(x[0]); }) : [];
    var idx = ids.indexOf(String(r.id));
    if (idx < 0) throw new Error('Không tìm thấy câu hỏi ' + r.id);
    sh.deleteRow(idx + 2);
    bump_('faq_version');
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/** Nhập nhiều câu hỏi: mode = 'merge' (thêm mới + cập nhật theo id) hoặc 'replace' (thay toàn bộ) */
function apiFaqImport_(r) {
  var items = r.items || [];
  if (!items.length) throw new Error('Không có câu hỏi nào để nhập');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.FAQ);
    var added = 0, updated = 0;
    if (r.mode === 'replace') {
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, FAQ_COLS.length).clearContent();
      sh.getRange(2, 1, items.length, FAQ_COLS.length).setValues(items.map(faqRow_));
      added = items.length;
    } else {
      var data = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, FAQ_COLS.length).getValues() : [];
      var pos = {};
      data.forEach(function (row, i) { pos[String(row[0])] = i; });
      items.forEach(function (it) {
        var row = faqRow_(it);
        if (pos[it.id] !== undefined) { data[pos[it.id]] = row; updated++; }
        else { pos[it.id] = data.length; data.push(row); added++; }
      });
      if (data.length) sh.getRange(2, 1, data.length, FAQ_COLS.length).setValues(data);
    }
    bump_('faq_version');
    return { ok: true, added: added, updated: updated };
  } finally { lock.releaseLock(); }
}

function apiTablesSave_(r) {
  var tables = r.tables || [];
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.TABLES);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, TABLE_COLS.length).clearContent();
  if (tables.length) sh.getRange(2, 1, tables.length, TABLE_COLS.length).setValues(tables.map(function (t, i) { return [t.id || ('P' + (i + 1)), t.title || '', JSON.stringify(t), new Date().toISOString()]; }));
  bump_('kb_version');
  return { ok: true, count: tables.length };
}

function kbRow_(d) {
  return [d.id, d.type || 'web', d.source || '', d.title || '', d.url || '', String(d.text || '').slice(0, 45000), d.active === false ? 'FALSE' : 'TRUE', d.updated || new Date().toISOString()];
}

function apiKbSave_(r) {
  var d = r.doc || {};
  if (!d.title || !d.text) throw new Error('Thiếu tiêu đề hoặc nội dung');
  if (!d.id) d.id = 'KB-' + Date.now().toString(36).toUpperCase();
  d.updated = new Date().toISOString();
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.KB);
  var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (x) { return String(x[0]); }) : [];
  var idx = ids.indexOf(String(d.id));
  if (idx >= 0) sh.getRange(idx + 2, 1, 1, KB_COLS.length).setValues([kbRow_(d)]);
  else sh.appendRow(kbRow_(d));
  bump_('kb_version');
  return { ok: true, id: d.id };
}

function apiKbDelete_(r) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.KB);
  var ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (x) { return String(x[0]); }) : [];
  var idx = ids.indexOf(String(r.id));
  if (idx < 0) throw new Error('Không tìm thấy mục ' + r.id);
  sh.deleteRow(idx + 2);
  bump_('kb_version');
  return { ok: true };
}

/** Nhập nhiều mục tri thức (dùng khi khởi tạo từ dữ liệu đóng gói) */
function apiKbImport_(r) {
  var docs = (r.docs || []).filter(function (d) { return d.id && d.text; });
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.KB);
  var keep = readRows_(SHEET.KB).filter(function (row) { return row.type === 'webcrawl'; }).map(function (row) {
    return { id: row.id, type: row.type, source: row.source, title: row.title, url: row.url, text: row.text, updated: row.updated_at };
  });
  var all = docs.concat(keep);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, KB_COLS.length).clearContent();
  if (all.length) sh.getRange(2, 1, all.length, KB_COLS.length).setValues(all.map(kbRow_));
  if (r.web_updated_at) writeSetting_('web_updated_at', r.web_updated_at);
  bump_('kb_version');
  return { ok: true, count: docs.length };
}

function apiSettingsGet_() {
  var st = readSettings_();
  return { ok: true, settings: {
    ai_enabled: st.ai_enabled, gemini_model: st.gemini_model, daily_chat_limit: st.daily_chat_limit, client_hourly_limit: st.client_hourly_limit,
    access_code: st.access_code, site_urls: st.site_urls, crawl_sitemap: st.crawl_sitemap, crawl_max_pages: st.crawl_max_pages
  }, has_key: !!getKey_() };
}

function apiSettingsSave_(r) {
  var s = r.settings || {};
  ['ai_enabled', 'gemini_model', 'daily_chat_limit', 'client_hourly_limit', 'access_code', 'site_urls', 'crawl_sitemap', 'crawl_max_pages'].forEach(function (k) {
    if (s[k] !== undefined) writeSetting_(k, String(s[k]));
  });
  if (r.gemini_key) PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', String(r.gemini_key).trim());
  if (r.clear_key) PropertiesService.getScriptProperties().deleteProperty('GEMINI_API_KEY');
  return { ok: true, has_key: !!getKey_() };
}

function apiPassword_(r) {
  var user = String(r._user);
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.ADMINS);
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toLowerCase() === user) {
      if (String(rows[i][1]) !== sha256_(user + '::' + String(r.old_pass || ''))) throw new Error('Mật khẩu hiện tại không đúng');
      if (String(r.new_pass || '').length < 8) throw new Error('Mật khẩu mới tối thiểu 8 ký tự');
      sh.getRange(i + 1, 2, 1, 3).setValues([[sha256_(user + '::' + r.new_pass), rows[i][2] || 'owner', new Date().toISOString()]]);
      return { ok: true };
    }
  }
  throw new Error('Không tìm thấy tài khoản');
}

function apiLogs_(r) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.LOG);
  var n = Math.min(Number(r.limit || 200), 1000);
  var last = sh.getLastRow();
  if (last < 2) return { ok: true, logs: [] };
  var start = Math.max(2, last - n + 1);
  var vals = sh.getRange(start, 1, last - start + 1, LOG_COLS.length).getValues().reverse();
  return { ok: true, logs: vals.map(function (v) { return { time: v[0], client: v[1], question: v[2], understanding: v[3], sources: v[4], mode: v[5], ms: v[6], feedback: v[7] }; }) };
}

function apiTestAi_() {
  var st = readSettings_();
  var out = callGemini_(SYSTEM_PROMPT, 'NGUỒN:\n[TEST] (website) Hotline CSKH Coway Vina: 1800 556 892.\n\nCÂU HỎI MỚI CỦA HP: hotline là số nào?', st.gemini_model || 'gemini-flash-latest');
  return { ok: true, sample: out };
}

/* =====================================================================
 * 5. CẬP NHẬT TRI THỨC TỪ COWAYVINA.COM.VN
 * =================================================================== */
function crawlWebsite_() {
  var st = readSettings_();
  var urls = String(st.site_urls || DEFAULT_SETTINGS.site_urls).split(/\s+/).filter(function (u) { return /^https:\/\/(www\.)?cowayvina\.com\.vn\//.test(u); });
  var maxPages = Number(st.crawl_max_pages || 60);
  if (st.crawl_sitemap === 'true') {
    try {
      var sm = UrlFetchApp.fetch('https://cowayvina.com.vn/sitemap.xml', { muteHttpExceptions: true });
      if (sm.getResponseCode() === 200) {
        var locs = sm.getContentText().match(/<loc>([^<]+)<\/loc>/g) || [];
        locs.map(function (l) { return l.replace(/<\/?loc>/g, '').trim(); })
          .filter(function (u) { return /cowayvina\.com\.vn\/[a-z0-9\-]+\.html$/i.test(u) && !/tuyen-dung|blog|tag|search|cart|account/i.test(u); })
          .forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); });
      }
    } catch (e) { /* bỏ qua nếu không có sitemap */ }
  }
  urls = urls.slice(0, maxPages);

  var pages = [];
  for (var i = 0; i < urls.length; i += 10) {
    var batch = urls.slice(i, i + 10);
    var res = UrlFetchApp.fetchAll(batch.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (CowayVinaFAQ-Bot; +https://ducluong1990.github.io/)' } }; }));
    res.forEach(function (r, k) {
      if (r.getResponseCode() !== 200) return;
      var html = r.getContentText('UTF-8');
      var title = ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || batch[k]).replace(/\s+/g, ' ').trim();
      pages.push({ url: batch[k], title: decode_(title), lines: htmlToLines_(html) });
    });
  }
  if (!pages.length) throw new Error('Không tải được trang nào từ cowayvina.com.vn');

  // Bỏ các dòng lặp lại trên nhiều trang (menu, chân trang, banner)
  var freq = {};
  pages.forEach(function (p) { var seen = {}; p.lines.forEach(function (l) { if (!seen[l]) { seen[l] = 1; freq[l] = (freq[l] || 0) + 1; } }); });
  var limit = Math.max(3, Math.ceil(pages.length * 0.35));
  var now = new Date().toISOString();
  var docs = [];
  pages.forEach(function (p) {
    var lines = p.lines.filter(function (l) { return freq[l] < limit || /^#/.test(l); });
    var chunk = '', heading = p.title, part = 0;
    function flush() {
      var t = chunk.replace(/\s+/g, ' ').trim();
      if (t.length > 80) {
        part++;
        docs.push({ id: 'WC-' + shortHash_(p.url) + '-' + part, type: 'webcrawl', source: 'cowayvina.com.vn (tự cập nhật)', title: (p.title + (heading && heading !== p.title ? ' — ' + heading : '')).slice(0, 250), url: p.url, text: t.slice(0, 1600), updated: now });
      }
      chunk = '';
    }
    lines.forEach(function (l) {
      if (/^#/.test(l)) { if (chunk.length > 500) flush(); heading = l.replace(/^#+\s*/, ''); chunk += ' ' + heading + ': '; return; }
      if ((chunk + ' ' + l).length > 1500) flush();
      chunk += ' ' + l;
    });
    flush();
  });

  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.KB);
  var keep = readRows_(SHEET.KB).filter(function (r) { return r.type !== 'webcrawl'; }).map(function (r) {
    return { id: r.id, type: r.type, source: r.source, title: r.title, url: r.url, text: r.text, active: String(r.active).toUpperCase() !== 'FALSE', updated: r.updated_at };
  });
  var all = keep.concat(docs);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, KB_COLS.length).clearContent();
  if (all.length) sh.getRange(2, 1, all.length, KB_COLS.length).setValues(all.map(kbRow_));
  writeSetting_('web_updated_at', now);
  bump_('kb_version');
  return { ok: true, pages: pages.length, chunks: docs.length, updated_at: now };
}

function htmlToLines_(html) {
  var body = (html.match(/<main[\s\S]*?<\/main>/i) || html.match(/<body[\s\S]*<\/body>/i) || [html])[0];
  body = body
    .replace(/<(script|style|noscript|svg|iframe|form|select)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(header|footer|nav)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi, function (m, t) { return '\n# ' + t.replace(/<[^>]+>/g, ' ') + '\n'; })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|li|tr|section|article|ul|ol|table|h5|h6)>/gi, '\n')
    .replace(/<t[dh][^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  return decode_(body).split('\n').map(function (l) { return l.replace(/\s+/g, ' ').replace(/^\|\s*/, '').trim(); })
    .filter(function (l) { return l.length > 2 && !/^[-|•\s]+$/.test(l); });
}

function decode_(s) {
  return String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(Number(n)); })
    .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); });
}

/* =====================================================================
 * 6. TIỆN ÍCH SHEET
 * =================================================================== */
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function ensureSheet_(name, cols) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}

function readRows_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getDataRange().getValues();
  var head = vals.shift().map(String);
  return vals.filter(function (r) { return r.some(function (v) { return v !== ''; }); }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) { o[h] = r[i] instanceof Date ? r[i].toISOString() : r[i]; });
    return o;
  });
}

function appendRows_(name, rows) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

var SETTINGS_CACHE_ = null;
function readSettings_() {
  if (SETTINGS_CACHE_) return SETTINGS_CACHE_;
  var o = {};
  readRows_(SHEET.SETTINGS).forEach(function (r) { o[String(r.key)] = String(r.value); });
  SETTINGS_CACHE_ = o;
  return o;
}

function writeSetting_(key, value) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET.SETTINGS);
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) === key) { sh.getRange(i + 1, 2).setValue(value); SETTINGS_CACHE_ = null; return; }
  }
  sh.appendRow([key, value]);
  SETTINGS_CACHE_ = null;
}

function bump_(key) { writeSetting_(key, Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyyMMddHHmmss')); }
function getKey_() { return PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY') || ''; }

function sha256_(text) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return raw.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}

function shortHash_(s) { return sha256_(s).slice(0, 8).toUpperCase(); }
