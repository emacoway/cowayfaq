/* =====================================================================
 * COWAY VINA FAQ — js/admin.js
 * Trang Quản trị:
 *  - CHẾ ĐỘ MÁY CHỦ (có Google Apps Script): đăng nhập kiểm tra trên máy chủ,
 *    mọi thay đổi lưu thẳng vào Google Sheet và có hiệu lực ngay cho HP.
 *  - CHẾ ĐỘ CỤC BỘ (chưa có Apps Script): đăng nhập bằng mã băm trong
 *    js/config.js, chỉnh sửa trên bản nháp và tải file data/*.js để đưa lên GitHub.
 * ===================================================================== */
(function (root) {
  'use strict';

  var C = root.FaqCore;
  var E = root.FaqEngine;
  var CFG = root.FAQ_CONFIG || {};
  var $ = C.$;
  var esc = C.esc;
  var SERVER = C.hasServer();

  var A = {
    token: '',
    user: '',
    tab: 'overview',
    faq: null,
    kb: null,
    q: '',
    topic: '',
    limit: 60,
    pending: null,
    logs: null,
    settings: null
  };

  var XLSX_CDN = ['https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'];

  /* =================================================================
   * 1. ĐĂNG NHẬP
   * =============================================================== */
  function init() {
    C.mountShell('admin');
    $('loginHint').textContent = SERVER
      ? 'Đang kết nối máy chủ Google Apps Script. Tài khoản lần đầu: admin / Coway@2026 (đổi ngay sau khi vào).'
      : 'Chế độ cục bộ (chưa có Apps Script). Tài khoản mặc định: admin / Coway@2026 — đổi trong js/config.js.';
    var sess = null;
    try { sess = JSON.parse(root.sessionStorage.getItem(C.KEYS.session) || 'null'); } catch (e) { sess = null; }
    if (sess && sess.user) { A.token = sess.token || ''; A.user = sess.user; enter(); }
    $('loginForm').addEventListener('submit', onLogin);
    $('logoutBtn').addEventListener('click', function () {
      if (SERVER && A.token) C.api('admin_logout', { token: A.token }).catch(function () {});
      root.sessionStorage.removeItem(C.KEYS.session);
      location.reload();
    });
    document.addEventListener('click', function (e) { if (e.target.closest('[data-close-modal]')) closeModal(); });
  }

  function onLogin(e) {
    e.preventDefault();
    var user = $('lgUser').value.trim().toLowerCase();
    var pass = $('lgPass').value;
    var btn = $('lgBtn');
    btn.disabled = true; btn.textContent = 'Đang xác thực…';
    var done = function () { btn.disabled = false; btn.textContent = 'Đăng nhập'; };
    if (SERVER) {
      C.api('admin_login', { user: user, pass: pass }).then(function (r) {
        done();
        if (!r || !r.ok) { C.toast((r && r.message) || 'Đăng nhập thất bại', 'err'); return; }
        A.token = r.token; A.user = r.user;
        root.sessionStorage.setItem(C.KEYS.session, JSON.stringify({ token: r.token, user: r.user }));
        enter();
      }).catch(function (err) { done(); C.toast('Lỗi kết nối máy chủ: ' + err.message, 'err'); });
    } else {
      C.sha256(user + '::' + pass).then(function (h) {
        done();
        if (user === String(CFG.LOCAL_ADMIN_USER || 'admin').toLowerCase() && h === CFG.LOCAL_ADMIN_HASH) {
          A.user = user;
          root.sessionStorage.setItem(C.KEYS.session, JSON.stringify({ user: user }));
          enter();
        } else C.toast('Sai tài khoản hoặc mật khẩu', 'err');
      }).catch(function (err) { done(); C.toast(err.message, 'err'); });
    }
  }

  function adminApi(action, payload, timeout) {
    return C.api(action, Object.assign({ token: A.token }, payload || {}), timeout || 60000).then(function (r) {
      if (r && r.auth === false) { root.sessionStorage.removeItem(C.KEYS.session); C.toast(r.message, 'warn'); setTimeout(function () { location.reload(); }, 1200); throw new Error(r.message); }
      if (!r || !r.ok) throw new Error((r && r.message) || 'Máy chủ báo lỗi');
      return r;
    });
  }

  /* =================================================================
   * 2. NẠP DỮ LIỆU & KHUNG
   * =============================================================== */
  function enter() {
    $('loginView').hidden = true;
    $('adminView').hidden = false;
    $('modeLabel').textContent = (SERVER ? 'Chế độ máy chủ (Google Sheet) — thay đổi có hiệu lực ngay' : 'Chế độ cục bộ — chỉnh trên bản nháp rồi tải file lên GitHub') + ' · Tài khoản: ' + A.user;
    reload();
  }

  function reload() {
    $('adminBody').innerHTML = '<div class="card"><div class="empty-state"><b>Đang tải dữ liệu…</b></div></div>';
    if (SERVER) {
      C.store.del(C.KEYS.faqCache); C.store.del(C.KEYS.kbCache);
      Promise.all([
        C.api('faq_list', {}, 60000).catch(function () { return null; }),
        C.api('kb_list', {}, 60000).catch(function () { return null; }),
        adminApi('admin_stats').catch(function (e) { return { error: e.message }; })
      ]).then(function (res) {
        A.faq = res[0] && res[0].ok ? res[0].data : { topics: [], items: [] };
        A.kb = res[1] && res[1].ok ? res[1].data : { docs: [], tables: [] };
        A.stats = res[2];
        render();
      });
    } else {
      var d = C.store.get(C.KEYS.draft, null);
      A.faq = d && d.faq ? d.faq : JSON.parse(JSON.stringify(root.COWAY_FAQ || { topics: [], items: [] }));
      A.kb = d && d.kb ? d.kb : JSON.parse(JSON.stringify(root.COWAY_KB || { docs: [], tables: [] }));
      A.isDraft = !!d;
      render();
    }
  }

  function saveDraft(msg) {
    var stamp = new Date().toISOString();
    A.faq.updatedAt = stamp; A.kb.updatedAt = stamp;
    A.faq.topics = rebuildTopics(A.faq.items, A.faq.topics);
    var ok = C.store.set(C.KEYS.draft, { savedAt: stamp, faq: A.faq, kb: A.kb });
    A.isDraft = true;
    if (!ok) C.toast('Trình duyệt không lưu được bản nháp (bộ nhớ đầy). Hãy tải file ngay.', 'warn');
    else if (msg) C.toast(msg, 'ok');
    render();
  }

  var TABS = [
    ['overview', 'Tổng quan'],
    ['faq', 'Câu hỏi FAQ'],
    ['import', 'Nhập Excel'],
    ['kb', 'Thông tin website'],
    ['ai', 'Cài đặt AI', true],
    ['logs', 'Câu hỏi của HP', true],
    ['account', 'Tài khoản']
  ];

  function render() {
    $('adminTabs').innerHTML = TABS.filter(function (t) { return !t[2] || SERVER; }).map(function (t) {
      return '<button type="button" class="tab-btn' + (A.tab === t[0] ? ' active' : '') + '" data-tab="' + t[0] + '">' + esc(t[1]) + '</button>';
    }).join('');
    $('adminTabs').onclick = function (e) { var b = e.target.closest('[data-tab]'); if (b) { A.tab = b.getAttribute('data-tab'); render(); } };
    var banner = $('demoBanner');
    banner.hidden = SERVER || !A.isDraft;
    banner.textContent = 'Bạn có bản nháp chưa xuất bản trên máy này. Vào Tổng quan để tải file data/faq-data.js và data/kb-data.js rồi đưa lên GitHub.';
    ({ overview: renderOverview, faq: renderFaq, import: renderImport, kb: renderKb, ai: renderAi, logs: renderLogs, account: renderAccount })[A.tab]();
  }

  function rebuildTopics(items, old) {
    var map = {};
    (old || []).forEach(function (t) { map[t.id] = { id: t.id, no: t.no, name: t.name, parts: [] }; });
    items.forEach(function (it) {
      if (!map[it.topic]) map[it.topic] = { id: it.topic, no: Number(String(it.topic).replace(/\D/g, '')) || 99, name: it.topicName || it.topic, parts: [] };
      if (it.part && map[it.topic].parts.indexOf(it.part) < 0) map[it.topic].parts.push(it.part);
    });
    return Object.keys(map).map(function (k) { var t = map[k]; t.count = items.filter(function (i) { return i.topic === t.id; }).length; return t; })
      .filter(function (t) { return t.count; }).sort(function (a, b) { return a.no - b.no; });
  }

  function topicName(id) { var t = (A.faq.topics || []).filter(function (x) { return x.id === id; })[0]; return t ? t.no + '. ' + t.name : id; }

  /* =================================================================
   * 3. TỔNG QUAN
   * =============================================================== */
  function renderOverview() {
    var s = A.stats || {};
    var items = A.faq.items || [];
    var docs = A.kb.docs || [];
    var web = docs.filter(function (d) { return d.type !== 'internal'; }).length;
    var html = '<div class="stat-grid">' +
      stat(items.length, 'Câu hỏi FAQ') + stat((A.faq.topics || []).length, 'Chủ đề') +
      stat(docs.length, 'Mục tri thức (website ' + web + ')') +
      stat(SERVER ? (s.chats_today != null ? s.chats_today : '—') : '—', SERVER ? 'Lượt hỏi AI hôm nay' : 'Lượt hỏi AI (cần máy chủ)') + '</div>';

    html += '<div class="admin-grid">';
    if (SERVER) {
      var empty = !items.length;
      html += '<div class="card"><h3 class="card-title">Trạng thái máy chủ</h3>' +
        '<p class="text-muted"><span class="status-dot ' + (s.ai_ready && s.ai_enabled ? 'dot-on' : 'dot-off') + '"></span>AI Gemini: ' + (s.ai_ready ? (s.ai_enabled ? 'đang bật' : 'đã có khóa, đang tắt') : 'chưa có khóa API (vào tab Cài đặt AI)') + '</p>' +
        '<p class="text-muted">Website cập nhật lần cuối: <b>' + esc(C.fmtDate(s.web_updated_at) || 'chưa cập nhật') + '</b></p>' +
        (s.sheet_url ? '<p class="text-muted"><a href="' + esc(s.sheet_url) + '" target="_blank" rel="noopener">Mở Google Sheet dữ liệu ↗</a></p>' : '') +
        (s.error ? '<p class="badge badge-danger">' + esc(s.error) + '</p>' : '') +
        '<div class="faq-actions" style="margin-top:0.9rem">' +
        '<button class="btn btn-primary btn-sm" type="button" id="crawlBtn">⟳ Cập nhật thông tin từ cowayvina.com.vn</button>' +
        '</div><div class="log-box" id="crawlLog"></div></div>';
      html += '<div class="card"><h3 class="card-title">Khởi tạo dữ liệu lên Google Sheet</h3>' +
        '<p class="text-muted">' + (empty ? '<b>Google Sheet đang trống.</b> ' : '') + 'Đưa toàn bộ dữ liệu đóng gói sẵn trên website (' + ((root.COWAY_FAQ && root.COWAY_FAQ.items.length) || 0) + ' câu FAQ, ' + ((root.COWAY_KB && root.COWAY_KB.docs.length) || 0) + ' mục tri thức, bảng tra cứu nhanh) lên Google Sheet. Dùng 1 lần khi mới cài đặt — thao tác này <b>thay thế</b> FAQ hiện có trên Sheet.</p>' +
        '<div class="faq-actions"><button class="btn ' + (empty ? 'btn-primary' : 'btn-outline') + ' btn-sm" type="button" id="seedBtn">Khởi tạo từ dữ liệu đóng gói</button></div><div class="log-box" id="seedLog"></div></div>';
    } else {
      html += '<div class="card"><h3 class="card-title">Xuất bản bản cập nhật</h3>' +
        '<p class="text-muted">Chế độ cục bộ lưu thay đổi trên trình duyệt máy này. Để mọi HP thấy, tải 2 file dưới đây và kéo thả đè vào thư mục <code>data/</code> trên GitHub.</p>' +
        '<div class="faq-actions"><button class="btn btn-primary btn-sm" type="button" id="dlFaq">Tải data/faq-data.js</button><button class="btn btn-outline btn-sm" type="button" id="dlKb">Tải data/kb-data.js</button>' +
        (A.isDraft ? '<button class="btn btn-danger btn-sm" type="button" id="discardDraft">Hủy bản nháp</button>' : '') + '</div></div>';
      html += '<div class="card"><h3 class="card-title">Bật AI &amp; cập nhật website tự động</h3>' +
        '<p class="text-muted">Trình duyệt không thể tự đọc cowayvina.com.vn (bị chặn bảo mật) và không nên chứa khóa AI. Hãy cài máy chủ Google Apps Script theo <b>backend/HUONG-DAN-CAI-DAT.md</b> (khoảng 10 phút), dán link vào <code>js/config.js</code> → nút “Cập nhật từ website”, AI Gemini và cập nhật FAQ tức thì sẽ hoạt động.</p></div>';
    }
    html += '<div class="card"><h3 class="card-title">Mẫu file Excel nhập câu hỏi</h3><p class="text-muted">Dùng file <b>templates/mau-nhap-faq.xlsx</b> hoặc chính file “Bộ câu hỏi QA - FAQ” hiện tại (cùng tên cột). Vào tab <b>Nhập Excel</b> để tải lên.</p>' +
      '<div class="faq-actions"><a class="btn btn-outline btn-sm" href="templates/mau-nhap-faq.xlsx" download>Tải mẫu Excel</a><button class="btn btn-outline btn-sm" type="button" data-goto="import">Đến tab Nhập Excel</button></div></div>';
    html += '<div class="card"><h3 class="card-title">Liên kết hệ sinh thái</h3><p class="text-muted">Website FAQ dùng chung giao diện với <a href="' + esc(CFG.ELEARNING_URL) + '" target="_blank" rel="noopener">Coway E-Learning</a>. Thêm liên kết <code>https://ducluong1990.github.io/cowayfaq/</code> vào menu E-Learning để HP chuyển qua lại.</p></div>';
    html += '</div>';
    $('adminBody').innerHTML = html;
    bindOverview();
  }

  function stat(n, label) { return '<div class="stat-box"><b>' + esc(n) + '</b><span>' + esc(label) + '</span></div>'; }

  function logTo(boxId, msg, type) {
    var box = $(boxId);
    if (!box) return;
    var d = document.createElement('div');
    d.className = 'log-line ' + (type ? 'log-' + type : '');
    d.textContent = msg;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }

  function bindOverview() {
    document.querySelectorAll('[data-goto]').forEach(function (b) { b.onclick = function () { A.tab = b.getAttribute('data-goto'); render(); }; });
    if ($('crawlBtn')) $('crawlBtn').onclick = function () {
      var b = this; b.disabled = true; b.textContent = 'Đang đọc website (1–3 phút)…';
      logTo('crawlLog', 'Đang tải các trang cowayvina.com.vn từ máy chủ Google…');
      adminApi('admin_crawl', {}, 330000).then(function (r) {
        logTo('crawlLog', '✓ Đã đọc ' + r.pages + ' trang, tạo ' + r.chunks + ' mục tri thức mới cho Trợ lý AI.', 'ok');
        C.toast('Đã cập nhật thông tin từ website', 'ok');
        setTimeout(reload, 1500);
      }).catch(function (err) { logTo('crawlLog', '✗ ' + err.message, 'err'); b.disabled = false; b.textContent = '⟳ Cập nhật thông tin từ cowayvina.com.vn'; });
    };
    if ($('seedBtn')) $('seedBtn').onclick = function () {
      if ((A.faq.items || []).length && !confirm('Thay thế toàn bộ ' + A.faq.items.length + ' câu FAQ trên Google Sheet bằng dữ liệu đóng gói?')) return;
      var b = this; b.disabled = true;
      var faq = root.COWAY_FAQ, kb = root.COWAY_KB;
      if (!faq) { C.toast('Không tìm thấy data/faq-data.js', 'err'); return; }
      var tmap = {}; faq.topics.forEach(function (t) { tmap[t.id] = t; });
      var items = faq.items.map(function (it) { return Object.assign({}, it, { topic_no: tmap[it.topic] ? tmap[it.topic].no : '', topic_name: tmap[it.topic] ? tmap[it.topic].name : '' }); });
      logTo('seedLog', 'Đang gửi ' + items.length + ' câu hỏi…');
      adminApi('admin_faq_import', { items: items, mode: 'replace' }, 300000).then(function (r) {
        logTo('seedLog', '✓ FAQ: ' + r.added + ' câu', 'ok');
        return adminApi('admin_kb_import', { docs: kb.docs, web_updated_at: kb.webFetchedAt }, 120000);
      }).then(function (r) {
        logTo('seedLog', '✓ Tri thức: ' + r.count + ' mục', 'ok');
        return adminApi('admin_tables_save', { tables: kb.tables }, 120000);
      }).then(function (r) {
        logTo('seedLog', '✓ Bảng tra cứu: ' + r.count + ' phần', 'ok');
        C.toast('Khởi tạo dữ liệu thành công', 'ok');
        setTimeout(reload, 1200);
      }).catch(function (err) { logTo('seedLog', '✗ ' + err.message, 'err'); b.disabled = false; });
    };
    if ($('dlFaq')) $('dlFaq').onclick = function () { download('faq-data.js', fileText('Bộ câu hỏi FAQ', 'COWAY_FAQ', A.faq)); };
    if ($('dlKb')) $('dlKb').onclick = function () { download('kb-data.js', fileText('Tri thức website & tài liệu', 'COWAY_KB', A.kb)); };
    if ($('discardDraft')) $('discardDraft').onclick = function () { if (confirm('Hủy toàn bộ thay đổi chưa xuất bản trên máy này?')) { C.store.del(C.KEYS.draft); reload(); } };
  }

  function fileText(label, varName, obj) {
    var v = new Date();
    function p(n) { return n < 10 ? '0' + n : n; }
    obj.version = v.getFullYear() + '.' + p(v.getMonth() + 1) + '.' + p(v.getDate()) + '-' + p(v.getHours()) + p(v.getMinutes());
    return '/* Coway Vina FAQ — ' + label + '. Xuất từ trang Quản trị. Phiên bản ' + obj.version + ' */\nwindow.' + varName + ' = ' + JSON.stringify(obj) + ';\n';
  }

  function download(name, text) {
    var blob = new Blob([text], { type: 'application/javascript;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    C.toast('Đã tải ' + name, 'ok');
  }

  /* =================================================================
   * 4. QUẢN LÝ CÂU HỎI FAQ
   * =============================================================== */
  function renderFaq() {
    var items = A.faq.items || [];
    var q = E.prep(A.q);
    var list = items.filter(function (it) {
      if (A.topic && it.topic !== A.topic) return false;
      if (q && (' ' + E.prep(it.id + ' ' + it.q + ' ' + it.a) + ' ').indexOf(q) < 0) return false;
      return true;
    });
    $('adminBody').innerHTML = '<div class="card">' +
      '<div class="filter-row" style="margin-top:0">' +
      '<input class="form-control" id="aq" placeholder="Tìm theo mã, câu hỏi, nội dung…" value="' + esc(A.q) + '" style="flex:1;min-width:200px">' +
      '<select class="form-control" id="atopic"><option value="">Tất cả chủ đề</option>' + (A.faq.topics || []).map(function (t) { return '<option value="' + esc(t.id) + '"' + (A.topic === t.id ? ' selected' : '') + '>' + t.no + '. ' + esc(t.name) + '</option>'; }).join('') + '</select>' +
      '<button class="btn btn-primary btn-sm" type="button" id="addFaq">＋ Thêm câu hỏi</button></div>' +
      '<div class="result-meta"><span><b>' + list.length + '</b> / ' + items.length + ' câu hỏi</span></div>' +
      list.slice(0, A.limit).map(function (it) {
        return '<div class="admin-row"><span class="code-id">' + esc(it.code || it.id) + '</span><div><div class="q">' + esc(it.q) + '</div><small>' + esc(topicName(it.topic)) + (it.prio ? ' · ' + esc(it.prio) : '') + '</small></div>' +
          '<div style="display:flex;gap:0.3rem"><button class="btn btn-outline btn-sm" type="button" data-edit="' + esc(it.id) + '">Sửa</button><button class="btn btn-danger btn-sm" type="button" data-del="' + esc(it.id) + '">Xóa</button></div></div>';
      }).join('') +
      (list.length > A.limit ? '<div class="load-more"><button class="btn btn-outline btn-sm" type="button" id="moreRows">Xem thêm</button></div>' : '') +
      '</div>';
    $('aq').oninput = C.debounce(function () { A.q = $('aq').value; A.limit = 60; renderFaq(); var el = $('aq'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }, 250);
    $('atopic').onchange = function () { A.topic = this.value; A.limit = 60; renderFaq(); };
    $('addFaq').onclick = function () { editFaq(null); };
    if ($('moreRows')) $('moreRows').onclick = function () { A.limit += 100; renderFaq(); };
    $('adminBody').onclick = function (e) {
      var ed = e.target.closest('[data-edit]');
      if (ed) { editFaq(items.filter(function (i) { return i.id === ed.getAttribute('data-edit'); })[0]); return; }
      var dl = e.target.closest('[data-del]');
      if (dl) deleteFaq(dl.getAttribute('data-del'));
    };
  }

  function field(label, html, wide) { return '<div class="form-group' + (wide ? ' wide' : '') + '"><label class="form-label">' + esc(label) + '</label>' + html + '</div>'; }

  function editFaq(it) {
    var isNew = !it;
    it = it || { id: '', code: '', topic: A.topic || ((A.faq.topics || [])[0] || {}).id || 'T01', part: '', slide: '', q: '', a: '', tip: '', prio: 'Quan trọng' };
    $('editTitle').textContent = isNew ? 'Thêm câu hỏi mới' : 'Sửa câu hỏi ' + (it.code || it.id);
    $('editForm').innerHTML = '<div class="form-grid">' +
      field('Chủ đề', '<select class="form-control" name="topic">' + (A.faq.topics || []).map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === it.topic ? ' selected' : '') + '>' + t.no + '. ' + esc(t.name) + '</option>'; }).join('') + '<option value="__new">＋ Chủ đề mới…</option></select>') +
      field('Tên chủ đề mới (nếu chọn “Chủ đề mới”)', '<input class="form-control" name="newTopic" placeholder="VD: 11. Nắp bồn cầu thông minh">') +
      field('Mã FAQ', '<input class="form-control" name="code" value="' + esc(it.code) + '" placeholder="VD: FAQ-51">') +
      field('Mức độ ưu tiên', '<select class="form-control" name="prio">' + ['Bắt buộc thuộc lòng', 'Quan trọng', 'Tham khảo'].map(function (p) { return '<option' + (p === it.prio ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select>') +
      field('Nhóm chủ đề (Phần)', '<input class="form-control" name="part" value="' + esc(it.part) + '">') +
      field('Nguồn slide', '<input class="form-control" name="slide" value="' + esc(it.slide) + '">') +
      field('Câu hỏi', '<textarea class="form-control" name="q" rows="2" required>' + esc(it.q) + '</textarea>', true) +
      field('Câu trả lời / Giải pháp chuẩn', '<textarea class="form-control" name="a" rows="6" required>' + esc(it.a) + '</textarea>', true) +
      field('Gợi ý cách nói / Mẹo thực chiến', '<textarea class="form-control" name="tip" rows="3">' + esc(it.tip) + '</textarea>', true) +
      '</div><button class="btn btn-primary" type="submit">' + (isNew ? 'Thêm câu hỏi' : 'Lưu thay đổi') + '</button>';
    openModal();
    $('editForm').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target;
      var topic = f.topic.value;
      var tname = '';
      var tno = '';
      if (topic === '__new') {
        var m = f.newTopic.value.trim().match(/^\s*(\d+)?[.)]?\s*(.+)$/);
        if (!m) { C.toast('Nhập tên chủ đề mới', 'warn'); return; }
        tno = m[1] ? Number(m[1]) : (Math.max.apply(null, (A.faq.topics || []).map(function (t) { return t.no; }).concat([0])) + 1);
        topic = 'T' + (tno < 10 ? '0' + tno : tno);
        tname = m[2].trim();
        if (!(A.faq.topics || []).some(function (t) { return t.id === topic; })) A.faq.topics.push({ id: topic, no: tno, name: tname, parts: [] });
      } else {
        var t = (A.faq.topics || []).filter(function (x) { return x.id === topic; })[0];
        tno = t ? t.no : ''; tname = t ? t.name : '';
      }
      var code = f.code.value.trim() || ('FAQ-N' + Date.now().toString(36).toUpperCase().slice(-4));
      var rec = { id: isNew ? topic + '-' + code : it.id, code: code, topic: topic, topic_no: tno, topic_name: tname, part: f.part.value.trim(), slide: f.slide.value.trim(), q: f.q.value.trim(), a: f.a.value.trim(), tip: f.tip.value.trim(), prio: f.prio.value };
      if (isNew && (A.faq.items || []).some(function (x) { return x.id === rec.id; })) rec.id += '-' + Date.now().toString(36).slice(-3).toUpperCase();
      if (SERVER) {
        adminApi('admin_faq_save', { item: rec }).then(function () { closeModal(); C.toast('Đã lưu — HP thấy ngay', 'ok'); reload(); }).catch(function (err) { C.toast(err.message, 'err'); });
      } else {
        var idx = A.faq.items.findIndex(function (x) { return x.id === rec.id; });
        delete rec.topic_no; delete rec.topic_name;
        if (idx >= 0) A.faq.items[idx] = rec; else A.faq.items.push(rec);
        closeModal(); saveDraft('Đã lưu vào bản nháp');
      }
    };
  }

  function deleteFaq(id) {
    if (!confirm('Xóa câu hỏi ' + id + '? Thao tác này không hoàn tác được trên máy chủ.')) return;
    if (SERVER) adminApi('admin_faq_delete', { id: id }).then(function () { C.toast('Đã xóa', 'ok'); reload(); }).catch(function (err) { C.toast(err.message, 'err'); });
    else { A.faq.items = A.faq.items.filter(function (x) { return x.id !== id; }); saveDraft('Đã xóa khỏi bản nháp'); }
  }

  function openModal() { $('editModal').classList.add('show'); document.body.classList.add('no-scroll'); }
  function closeModal() { $('editModal').classList.remove('show'); document.body.classList.remove('no-scroll'); }

  /* =================================================================
   * 5. NHẬP EXCEL
   * =============================================================== */
  function renderImport() {
    $('adminBody').innerHTML = '<div class="admin-grid">' +
      '<div class="card"><h3 class="card-title">Bước 1 — Chọn file Excel</h3>' +
      '<p class="text-muted">Nhận file theo mẫu <b>mau-nhap-faq.xlsx</b> hoặc file “Bộ câu hỏi QA - FAQ” (sheet có cột <i>Câu Hỏi</i>, <i>Câu Trả Lời</i>). Nếu file có sheet “Tra Cứu &amp; Playbook”, bảng tra cứu nhanh cũng được cập nhật.</p>' +
      '<label class="dropzone" id="dz"><input type="file" id="xlsFile" accept=".xlsx,.xls,.csv"><b>Bấm để chọn file Excel</b><span>hoặc kéo thả vào đây</span></label>' +
      '<div class="log-box" id="impLog"></div></div>' +
      '<div class="card" id="impPreview"><h3 class="card-title">Bước 2 — Xem trước &amp; áp dụng</h3><div class="empty-state">Chưa có file nào.</div></div></div>';
    var input = $('xlsFile'), dz = $('dz');
    input.onchange = function () { if (input.files[0]) readExcel(input.files[0]); };
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); }); });
    dz.addEventListener('drop', function (e) { if (e.dataTransfer.files[0]) readExcel(e.dataTransfer.files[0]); });
    if (A.pending) renderPreview();
  }

  function loadScript(urls) {
    if (root.XLSX) return Promise.resolve();
    var list = urls.slice();
    return new Promise(function (resolve, reject) {
      (function next() {
        var u = list.shift();
        if (!u) return reject(new Error('Không tải được thư viện đọc Excel (kiểm tra mạng)'));
        var s = document.createElement('script');
        s.src = u; s.onload = function () { resolve(); }; s.onerror = function () { s.remove(); next(); };
        document.head.appendChild(s);
      })();
    });
  }

  function readExcel(file) {
    logTo('impLog', 'Đang đọc ' + file.name + '…');
    loadScript(XLSX_CDN).then(function () {
      return file.arrayBuffer();
    }).then(function (buf) {
      var wb = root.XLSX.read(buf, { type: 'array' });
      var res = parseWorkbook(wb);
      if (!res.items.length && !res.tables) { logTo('impLog', '✗ Không tìm thấy sheet có cột "Câu Hỏi" và "Câu Trả Lời"', 'err'); return; }
      logTo('impLog', '✓ Đọc được ' + res.items.length + ' câu hỏi' + (res.tables ? ', ' + res.tables.length + ' phần bảng tra cứu' : ''), 'ok');
      var cur = {};
      (A.faq.items || []).forEach(function (i) { cur[i.id] = i; });
      res.added = res.items.filter(function (i) { return !cur[i.id]; }).length;
      res.updated = res.items.filter(function (i) { return cur[i.id] && (cur[i.id].q !== i.q || cur[i.id].a !== i.a || cur[i.id].tip !== i.tip || cur[i.id].prio !== i.prio); }).length;
      res.file = file.name;
      A.pending = res;
      renderPreview();
    }).catch(function (err) { logTo('impLog', '✗ ' + err.message, 'err'); });
  }

  function hasAll(n, arr) { return arr.every(function (k) { return n.indexOf(k) >= 0; }); }

  function parseWorkbook(wb) {
    var items = [];
    var tables = null;
    var topicByName = {};
    (A.faq.topics || []).forEach(function (t) { topicByName[E.norm(t.name)] = t; });
    var maxNo = Math.max.apply(null, (A.faq.topics || []).map(function (t) { return t.no; }).concat([0]));
    wb.SheetNames.forEach(function (name) {
      var rows = root.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false });
      var hi = -1;
      for (var i = 0; i < Math.min(rows.length, 20); i++) {
        var n = E.norm(rows[i].join(' | '));
        if (hasAll(n, ['cau hoi', 'tra loi'])) { hi = i; break; }
      }
      if (hi >= 0) {
        var head = rows[hi].map(function (h) { return E.norm(h); });
        var col = function (re, not) { for (var c = 0; c < head.length; c++) { if (re.test(head[c]) && !(not && not.test(head[c]))) return c; } return -1; };
        var cTopic = col(/chu de lon|^chu de$|topic|sheet nguon/), cCode = col(/ma faq|ma cau hoi|^ma\b/), cPart = col(/nhom chu de|phan/), cSlide = col(/nguon slide|^nguon/);
        var cQ = col(/cau hoi/, /^ma|ma cau hoi/), cA = col(/tra loi|giai phap/), cTip = col(/goi y|meo|cach noi/), cPrio = col(/uu tien|muc do/);
        var seen = {};
        var cl = function (v) { return String(v == null ? '' : v).replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim(); };
        rows = rows.map(function (r) { return r.map(cl); });
        rows.slice(hi + 1).forEach(function (r, k) {
          var q = String(r[cQ] || '').trim(), a = String(r[cA] || '').trim();
          if (!q || !a) return;
          var traw = cTopic >= 0 ? String(r[cTopic] || '').trim() : '';
          var m = traw.match(/^\s*(\d+)\s*[.)]?\s*(.*?)\s*(\(\d+\s*câu\))?\s*$/i);
          var tno, tname;
          if (m && m[1]) { tno = Number(m[1]); tname = m[2] || ('Chủ đề ' + tno); }
          else if (traw && topicByName[E.norm(traw)]) { tno = topicByName[E.norm(traw)].no; tname = topicByName[E.norm(traw)].name; }
          else if (traw) { tno = ++maxNo; tname = traw; topicByName[E.norm(traw)] = { no: tno, name: traw }; }
          else { tno = 99; tname = 'Khác'; }
          if (/^tinh dung/.test(E.norm(tname))) tname = 'Tín dụng khách hàng';
          var tid = 'T' + (tno < 10 ? '0' + tno : tno);
          var code = String(cCode >= 0 ? r[cCode] : '').trim() || ('FAQ-R' + (hi + k + 2));
          var id = tid + '-' + code;
          if (seen[id]) { var x = 2; while (seen[id + '-' + x]) x++; id = id + '-' + x; }
          seen[id] = 1;
          items.push({ id: id, code: code, topic: tid, topic_no: tno, topic_name: tname, part: String(cPart >= 0 ? r[cPart] : '').trim(), slide: String(cSlide >= 0 ? r[cSlide] : '').trim(), q: q, a: a, tip: String(cTip >= 0 ? r[cTip] : '').trim(), prio: String(cPrio >= 0 ? r[cPrio] : '').trim() });
        });
      } else if (/tra cuu|playbook|bang gia/.test(E.norm(name))) {
        tables = parseTables(rows);
      }
    });
    return { items: items, tables: tables };
  }

  /** Đọc sheet "Tra Cứu & Playbook": dòng 1 ô = tiêu đề phần/bảng, dòng sau tiêu đề bảng = tiêu đề cột */
  function parseTables(rows) {
    var secs = [], sec = null, tab = null, expectHead = false;
    rows.forEach(function (r) {
      var vals = r.map(function (v) { return String(v == null ? '' : v).replace(/\r/g, '').trim(); });
      if (vals.some(function (v) { return /^=/.test(v); })) return;
      var nz = vals.filter(Boolean);
      if (!nz.length) return;
      if (nz.length === 1) {
        var t = nz[0];
        if (/^PHẦN\s*\d+/i.test(t)) { sec = { id: 'P' + ('0' + t.match(/\d+/)[0]).slice(-2), title: t, tables: [] }; secs.push(sec); tab = null; return; }
        if (!sec) return;
        if (/^[A-Z]\.\s|^\d+\.\s/.test(t)) { tab = { title: t, header: [], rows: [] }; sec.tables.push(tab); expectHead = true; return; }
        return;
      }
      if (!sec) return;
      if (!tab) { tab = { title: sec.title, header: [], rows: [] }; sec.tables.push(tab); expectHead = true; }
      var last = 0; vals.forEach(function (v, i) { if (v) last = i; });
      var row = vals.slice(0, last + 1).map(function (v) { return /^\d{6,}$/.test(v) ? Number(v).toLocaleString('vi-VN') + 'đ' : v; });
      if (expectHead) { tab.header = row; expectHead = false; } else tab.rows.push(row);
    });
    return secs.filter(function (s) { return !/PHẦN\s*4\b/i.test(s.title); }).map(function (s) { s.tables = s.tables.filter(function (t) { return t.rows.length; }); return s; }).filter(function (s) { return s.tables.length; });
  }

  function renderPreview() {
    var p = A.pending;
    var box = $('impPreview');
    if (!box || !p) return;
    box.innerHTML = '<h3 class="card-title">Bước 2 — Xem trước &amp; áp dụng</h3>' +
      '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">' + stat(p.items.length, 'Câu trong file') + stat(p.added, 'Câu mới') + stat(p.updated, 'Câu thay đổi') + '</div>' +
      (p.tables ? '<p class="text-muted">Kèm ' + p.tables.length + ' phần bảng tra cứu nhanh — sẽ thay bảng hiện có.</p>' : '') +
      '<div class="form-group"><label class="form-label">Cách áp dụng</label><select class="form-control" id="impMode"><option value="merge">Gộp: thêm câu mới + cập nhật câu trùng mã (giữ câu cũ)</option><option value="replace">Thay thế toàn bộ FAQ bằng file này</option></select></div>' +
      '<div class="faq-actions"><button class="btn btn-primary" type="button" id="applyImp">Áp dụng ' + (SERVER ? 'lên Google Sheet' : 'vào bản nháp') + '</button><button class="btn btn-outline" type="button" id="cancelImp">Hủy</button></div>' +
      '<p class="text-muted" style="margin-top:0.6rem">Mẫu 3 câu đầu: ' + p.items.slice(0, 3).map(function (i) { return '<br>• <b>' + esc(i.code) + '</b> ' + esc(C.clip(i.q, 90)); }).join('') + '</p>';
    $('cancelImp').onclick = function () { A.pending = null; renderImport(); };
    $('applyImp').onclick = function () {
      var mode = $('impMode').value;
      var b = this; b.disabled = true;
      if (SERVER) {
        logTo('impLog', 'Đang gửi lên máy chủ…');
        adminApi('admin_faq_import', { items: p.items, mode: mode }, 300000).then(function (r) {
          logTo('impLog', '✓ Thêm ' + r.added + ', cập nhật ' + r.updated + ' câu', 'ok');
          return p.tables ? adminApi('admin_tables_save', { tables: p.tables }, 120000) : null;
        }).then(function () { A.pending = null; C.toast('Đã cập nhật — HP thấy ngay', 'ok'); reload(); })
          .catch(function (err) { logTo('impLog', '✗ ' + err.message, 'err'); b.disabled = false; });
      } else {
        var clean = p.items.map(function (i) { var o = Object.assign({}, i); delete o.topic_no; delete o.topic_name; return o; });
        p.items.forEach(function (i) { if (!(A.faq.topics || []).some(function (t) { return t.id === i.topic; })) A.faq.topics.push({ id: i.topic, no: i.topic_no, name: i.topic_name, parts: [] }); });
        if (mode === 'replace') A.faq.items = clean;
        else {
          var pos = {}; A.faq.items.forEach(function (x, k) { pos[x.id] = k; });
          clean.forEach(function (x) { if (pos[x.id] != null) A.faq.items[pos[x.id]] = x; else A.faq.items.push(x); });
        }
        if (p.tables) A.kb.tables = p.tables;
        A.pending = null;
        saveDraft('Đã áp dụng vào bản nháp. Vào Tổng quan để tải file xuất bản.');
      }
    };
  }

  /* =================================================================
   * 6. THÔNG TIN WEBSITE / TRI THỨC
   * =============================================================== */
  function renderKb() {
    var docs = A.kb.docs || [];
    var label = { web: 'Website (biên soạn)', webcrawl: 'Website (tự cập nhật)', internal: 'Tài liệu nội bộ' };
    $('adminBody').innerHTML = '<div class="card">' +
      '<div class="filter-row" style="margin-top:0"><span class="text-muted" style="flex:1">Các mục tri thức Trợ lý AI dùng để trả lời. Website cập nhật: <b>' + esc(C.fmtDate((A.stats && A.stats.web_updated_at) || A.kb.webFetchedAt) || '—') + '</b></span>' +
      (SERVER ? '<button class="btn btn-outline btn-sm" type="button" id="crawl2">⟳ Cập nhật từ cowayvina.com.vn</button>' : '') +
      '<button class="btn btn-primary btn-sm" type="button" id="addKb">＋ Thêm mục</button></div>' +
      docs.map(function (d) {
        return '<div class="admin-row"><span class="code-id">' + esc(d.id) + '</span><div><div class="q">' + esc(d.title) + '</div><small>' + esc(label[d.type] || d.type) + (d.url ? ' · ' + esc(C.clip(d.url, 60)) : '') + (d.updated ? ' · ' + esc(C.fmtDate(d.updated)) : '') + '</small></div>' +
          '<div style="display:flex;gap:0.3rem"><button class="btn btn-outline btn-sm" type="button" data-kedit="' + esc(d.id) + '">Sửa</button><button class="btn btn-danger btn-sm" type="button" data-kdel="' + esc(d.id) + '">Xóa</button></div></div>';
      }).join('') + '</div>';
    $('addKb').onclick = function () { editKb(null); };
    if ($('crawl2')) $('crawl2').onclick = function () { A.tab = 'overview'; render(); setTimeout(function () { $('crawlBtn').click(); }, 50); };
    $('adminBody').onclick = function (e) {
      var ed = e.target.closest('[data-kedit]');
      if (ed) { editKb(docs.filter(function (d) { return d.id === ed.getAttribute('data-kedit'); })[0]); return; }
      var dl = e.target.closest('[data-kdel]');
      if (dl && confirm('Xóa mục ' + dl.getAttribute('data-kdel') + '?')) {
        var id = dl.getAttribute('data-kdel');
        if (SERVER) adminApi('admin_kb_delete', { id: id }).then(function () { C.toast('Đã xóa', 'ok'); reload(); }).catch(function (err) { C.toast(err.message, 'err'); });
        else { A.kb.docs = A.kb.docs.filter(function (d) { return d.id !== id; }); saveDraft('Đã xóa khỏi bản nháp'); }
      }
    };
  }

  function editKb(d) {
    var isNew = !d;
    d = d || { id: '', type: 'web', source: 'cowayvina.com.vn', title: '', url: 'https://cowayvina.com.vn/', text: '' };
    $('editTitle').textContent = isNew ? 'Thêm mục tri thức' : 'Sửa ' + d.id;
    $('editForm').innerHTML = '<div class="form-grid">' +
      field('Loại', '<select class="form-control" name="type"><option value="web"' + (d.type === 'web' ? ' selected' : '') + '>Website chính thức</option><option value="internal"' + (d.type === 'internal' ? ' selected' : '') + '>Tài liệu nội bộ</option><option value="webcrawl"' + (d.type === 'webcrawl' ? ' selected' : '') + '>Website (tự cập nhật)</option></select>') +
      field('Nguồn', '<input class="form-control" name="source" value="' + esc(d.source) + '">') +
      field('Tiêu đề (nên chứa từ khóa HP hay hỏi)', '<input class="form-control" name="title" required value="' + esc(d.title) + '">', true) +
      field('Đường dẫn trang gốc', '<input class="form-control" name="url" value="' + esc(d.url) + '">', true) +
      field('Nội dung (giữ nguyên con số, mỗi ý một câu)', '<textarea class="form-control" name="text" rows="9" required>' + esc(d.text) + '</textarea>', true) +
      '</div><button class="btn btn-primary" type="submit">' + (isNew ? 'Thêm' : 'Lưu') + '</button>';
    openModal();
    $('editForm').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target;
      var rec = { id: d.id || ('KB-' + Date.now().toString(36).toUpperCase()), type: f.type.value, source: f.source.value.trim(), title: f.title.value.trim(), url: f.url.value.trim(), text: f.text.value.trim(), updated: new Date().toISOString() };
      if (SERVER) adminApi('admin_kb_save', { doc: rec }).then(function () { closeModal(); C.toast('Đã lưu — Trợ lý dùng ngay', 'ok'); reload(); }).catch(function (err) { C.toast(err.message, 'err'); });
      else {
        var idx = A.kb.docs.findIndex(function (x) { return x.id === rec.id; });
        if (idx >= 0) A.kb.docs[idx] = rec; else A.kb.docs.push(rec);
        closeModal(); saveDraft('Đã lưu vào bản nháp');
      }
    };
  }

  /* =================================================================
   * 7. CÀI ĐẶT AI (máy chủ)
   * =============================================================== */
  function renderAi() {
    $('adminBody').innerHTML = '<div class="card"><div class="empty-state"><b>Đang tải cài đặt…</b></div></div>';
    adminApi('admin_settings_get').then(function (r) {
      var s = r.settings || {};
      $('adminBody').innerHTML = '<form class="card" id="aiForm"><div class="form-grid">' +
        field('Trợ lý AI', '<select class="form-control" name="ai_enabled"><option value="true"' + (s.ai_enabled === 'true' ? ' selected' : '') + '>Bật AI Gemini</option><option value="false"' + (s.ai_enabled !== 'true' ? ' selected' : '') + '>Tắt (chỉ tìm kiếm thông minh)</option></select>') +
        field('Model Gemini', '<div style="display:flex;gap:0.4rem"><input class="form-control" name="gemini_model" list="modelList" value="' + esc(s.gemini_model || 'gemini-flash-latest') + '"><button class="btn btn-outline btn-sm" type="button" id="listModels">Lấy danh sách</button></div><datalist id="modelList"></datalist>') +
        field('Gemini API Key ' + (r.has_key ? '(đã có — để trống nếu giữ nguyên)' : '(chưa có)'), '<input class="form-control" name="gemini_key" type="password" autocomplete="off" placeholder="AIza…">', true) +
        field('Giới hạn lượt AI mỗi ngày (toàn hệ thống)', '<input class="form-control" name="daily_chat_limit" type="number" min="10" value="' + esc(s.daily_chat_limit || 1500) + '">') +
        field('Giới hạn mỗi HP mỗi giờ', '<input class="form-control" name="client_hourly_limit" type="number" min="5" value="' + esc(s.client_hourly_limit || 40) + '">') +
        field('Mã truy cập cho HP (để trống = không cần mã)', '<input class="form-control" name="access_code" value="' + esc(s.access_code || '') + '">', true) +
        field('Danh sách trang cowayvina.com.vn cần đọc (mỗi dòng 1 link)', '<textarea class="form-control" name="site_urls" rows="8">' + esc(s.site_urls || '') + '</textarea>', true) +
        field('Tự tìm thêm trang qua sitemap.xml', '<select class="form-control" name="crawl_sitemap"><option value="true"' + (s.crawl_sitemap === 'true' ? ' selected' : '') + '>Có</option><option value="false"' + (s.crawl_sitemap !== 'true' ? ' selected' : '') + '>Không</option></select>') +
        field('Số trang tối đa mỗi lần cập nhật', '<input class="form-control" name="crawl_max_pages" type="number" min="5" max="120" value="' + esc(s.crawl_max_pages || 60) + '">') +
        '</div><div class="faq-actions"><button class="btn btn-primary" type="submit">Lưu cài đặt</button><button class="btn btn-outline" type="button" id="testAi">Kiểm tra AI</button>' + (r.has_key ? '<button class="btn btn-danger" type="button" id="clearKey">Xóa khóa API</button>' : '') + '</div>' +
        '<div class="log-box" id="aiLog"></div>' +
        '<p class="text-muted" style="margin-top:0.75rem">Khóa API được lưu trong <b>Script Properties</b> của Apps Script (không nằm trong Google Sheet hay mã nguồn website). Lấy khóa miễn phí tại Google AI Studio.</p></form>';
      $('aiForm').onsubmit = function (e) {
        e.preventDefault();
        var f = e.target;
        var settings = {};
        ['ai_enabled', 'gemini_model', 'daily_chat_limit', 'client_hourly_limit', 'access_code', 'site_urls', 'crawl_sitemap', 'crawl_max_pages'].forEach(function (k) { settings[k] = f[k].value.trim(); });
        adminApi('admin_settings_save', { settings: settings, gemini_key: f.gemini_key.value.trim() }).then(function () { C.toast('Đã lưu cài đặt', 'ok'); renderAi(); }).catch(function (err) { C.toast(err.message, 'err'); });
      };
      $('listModels').onclick = function () {
        logTo('aiLog', 'Đang lấy danh sách model của khóa API…');
        adminApi('admin_models', {}, 60000).then(function (r2) {
          $('modelList').innerHTML = (r2.models || []).map(function (m) { return '<option value="' + esc(m) + '">'; }).join('');
          logTo('aiLog', '✓ ' + (r2.models || []).length + ' model khả dụng. Gợi ý: ' + (r2.suggested || '—') + ' (bấm vào ô Model để chọn)', 'ok');
          if (r2.suggested && !$('aiForm').gemini_model.value) $('aiForm').gemini_model.value = r2.suggested;
        }).catch(function (err) { logTo('aiLog', '✗ ' + err.message, 'err'); });
      };
      $('testAi').onclick = function () {
        logTo('aiLog', 'Đang gọi thử Gemini…');
        adminApi('admin_test_ai', {}, 60000).then(function (r2) { logTo('aiLog', '✓ AI hoạt động: ' + JSON.stringify(r2.sample).slice(0, 300), 'ok'); }).catch(function (err) { logTo('aiLog', '✗ ' + err.message, 'err'); });
      };
      if ($('clearKey')) $('clearKey').onclick = function () { if (confirm('Xóa khóa Gemini API? Trợ lý sẽ chuyển sang tìm kiếm thông minh.')) adminApi('admin_settings_save', { settings: {}, clear_key: true }).then(function () { C.toast('Đã xóa khóa', 'ok'); renderAi(); }); };
    }).catch(function (err) { $('adminBody').innerHTML = '<div class="card"><div class="empty-state"><b>Không tải được cài đặt</b>' + esc(err.message) + '</div></div>'; });
  }

  /* =================================================================
   * 8. NHẬT KÝ CÂU HỎI CỦA HP (máy chủ)
   * =============================================================== */
  function renderLogs() {
    $('adminBody').innerHTML = '<div class="card"><div class="empty-state"><b>Đang tải nhật ký…</b></div></div>';
    adminApi('admin_logs', { limit: 300 }).then(function (r) {
      var logs = (r.logs || []).filter(function (l) { return l.mode !== 'feedback'; });
      $('adminBody').innerHTML = '<div class="card"><p class="text-muted" style="margin-bottom:0.75rem">300 câu hỏi gần nhất HP gửi cho Trợ lý AI. Câu nào AI trả lời “chưa có trong dữ liệu” hoặc không có nguồn → nên bổ sung FAQ (bấm “Tạo FAQ”).</p>' +
        (logs.length ? '<div class="table-wrap"><table><thead><tr><th>Thời gian</th><th>Câu hỏi</th><th>AI hiểu là</th><th>Nguồn</th><th></th></tr></thead><tbody>' + logs.map(function (l, i) {
          return '<tr><td>' + esc(C.fmtDate(l.time)) + '</td><td>' + esc(l.question) + '</td><td>' + esc(C.clip(l.understanding, 120)) + '</td><td>' + (l.sources ? '<span class="badge badge-pass">' + esc(String(l.sources).split(',').length) + ' nguồn</span>' : '<span class="badge badge-warn">Không nguồn</span>') + '</td>' +
            '<td><button class="btn btn-outline btn-sm" type="button" data-mkfaq="' + i + '">Tạo FAQ</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty-state"><b>Chưa có câu hỏi nào</b></div>') + '</div>';
      $('adminBody').onclick = function (e) {
        var b = e.target.closest('[data-mkfaq]');
        if (!b) return;
        var l = logs[+b.getAttribute('data-mkfaq')];
        editFaq(null);
        setTimeout(function () { $('editForm').q.value = l.question; }, 30);
      };
    }).catch(function (err) { $('adminBody').innerHTML = '<div class="card"><div class="empty-state"><b>Không tải được nhật ký</b>' + esc(err.message) + '</div></div>'; });
  }

  /* =================================================================
   * 9. TÀI KHOẢN
   * =============================================================== */
  function renderAccount() {
    if (SERVER) {
      $('adminBody').innerHTML = '<form class="card" id="pwForm" style="max-width:520px"><h3 class="card-title">Đổi mật khẩu Admin</h3><p class="text-muted" style="margin-bottom:0.8rem">Mật khẩu được băm SHA-256 và lưu ở sheet ADMINS. Thêm Admin khác: thêm dòng vào sheet ADMINS (cột hash = SHA-256 của “tàikhoản::mậtkhẩu”).</p>' +
        field('Mật khẩu hiện tại', '<input class="form-control" name="old" type="password" autocomplete="current-password" required>') +
        field('Mật khẩu mới (≥ 8 ký tự)', '<input class="form-control" name="pass" type="password" minlength="8" autocomplete="new-password" required>') +
        field('Nhập lại mật khẩu mới', '<input class="form-control" name="pass2" type="password" minlength="8" autocomplete="new-password" required>') +
        '<button class="btn btn-primary" type="submit">Đổi mật khẩu</button></form>';
      $('pwForm').onsubmit = function (e) {
        e.preventDefault();
        var f = e.target;
        if (f.pass.value !== f.pass2.value) { C.toast('Hai lần nhập không khớp', 'warn'); return; }
        adminApi('admin_password', { old_pass: f.old.value, new_pass: f.pass.value }).then(function () { C.toast('Đã đổi mật khẩu', 'ok'); f.reset(); }).catch(function (err) { C.toast(err.message, 'err'); });
      };
    } else {
      $('adminBody').innerHTML = '<form class="card" id="hashForm" style="max-width:560px"><h3 class="card-title">Đổi mật khẩu Admin (chế độ cục bộ)</h3>' +
        '<p class="text-muted" style="margin-bottom:0.8rem">Nhập tài khoản &amp; mật khẩu mới để tạo mã băm, rồi dán vào <code>LOCAL_ADMIN_USER</code> và <code>LOCAL_ADMIN_HASH</code> trong <code>js/config.js</code> trên GitHub.</p>' +
        field('Tài khoản', '<input class="form-control" name="user" value="admin" required>') +
        field('Mật khẩu mới (≥ 8 ký tự)', '<input class="form-control" name="pass" type="password" minlength="8" required>') +
        '<button class="btn btn-primary" type="submit">Tạo mã băm</button><div class="log-box" id="hashOut"></div></form>';
      $('hashForm').onsubmit = function (e) {
        e.preventDefault();
        var f = e.target;
        var u = f.user.value.trim().toLowerCase();
        C.sha256(u + '::' + f.pass.value).then(function (h) {
          logTo('hashOut', "LOCAL_ADMIN_USER: '" + u + "',", 'ok');
          logTo('hashOut', "LOCAL_ADMIN_HASH: '" + h + "'", 'ok');
        });
      };
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
