/* =====================================================================
 * COWAY VINA FAQ — js/app.js
 * Trang chính: PHẦN 1 Tra cứu (FAQ, bảng tra cứu nhanh, thông tin chính thức)
 *              PHẦN 2 Trợ lý AI dạng chat (AI Gemini qua máy chủ, hoặc
 *              bộ máy tìm kiếm thông minh khi chưa có máy chủ)
 * ===================================================================== */
(function (root) {
  'use strict';

  var C = root.FaqCore;
  var E = root.FaqEngine;
  var CFG = root.FAQ_CONFIG || {};
  var $ = C.$;
  var esc = C.esc;

  var S = {
    data: null,
    topicMap: {},
    mode: 'lookup',
    tab: 'faq',
    f: { q: '', topic: '', part: '', prio: '' },
    limit: 30,
    open: {},
    chat: [],
    prev: null,
    busy: false,
    ai: false
  };

  var PRIO_CLS = { 'Bắt buộc thuộc lòng': 'badge-warn', 'Quan trọng': 'badge-info', 'Tham khảo': 'badge-idle' };
  var STARTERS = [
    'Giá thuê Neo Plus bao nhiêu?',
    'Khách thuê cho bố mẹ ở quê cần giấy tờ gì?',
    'Hoa hồng BSC bán 2 máy lọc nước thuê tính thế nào?',
    'Khách chê giá thuê cao thì nói sao?',
    'Phí hủy hợp đồng thuê trước hạn tính thế nào?',
    'Phòng 50 m² nên dùng máy lọc không khí nào?'
  ];

  /* =================================================================
   * 1. KHỞI ĐỘNG
   * =============================================================== */
  function init() {
    C.mountShell('lookup');
    if (C.isMobile()) $('chatText').placeholder = 'Nhập câu hỏi cho Trợ lý…';
    bindLookup();
    bindChat();
    restoreChat();
    applyHash();
    load();
  }

  function load() {
    C.loadData({ allowDraft: true }).then(function (res) {
      if (res.needCode && !res.faq) { showCodeModal(); return; }
      if (!res.faq) {
        $('lookupBody').innerHTML = '<div class="empty-state"><b>Chưa có dữ liệu FAQ</b>' + esc(res.error || 'Hãy kiểm tra cấu hình máy chủ trong js/config.js.') + '</div>';
        return;
      }
      S.data = res;
      S.ai = !!res.aiEnabled;
      S.topicMap = {};
      (res.faq.topics || []).forEach(function (t) { S.topicMap[t.id] = t; });
      banner(res);
      // Dựng chỉ mục sau khi trang đã hiển thị
      setTimeout(function () {
        E.build(res.faq, res.kb);
        renderMetrics();
        renderTopics();
        renderLookup();
        renderSide();
        updateModePill();
        var m = (root.location.hash || '').match(/^#faq-(.+)$/);
        if (m) openFaqById(decodeURIComponent(m[1]));
      }, 20);
    });
  }

  function banner(res) {
    var b = $('demoBanner');
    var msg = '';
    if (res.source === 'draft') msg = 'Bạn đang xem BẢN NHÁP Admin trên máy này (chưa xuất bản). Mở trang Quản trị để xuất bản hoặc hủy bản nháp.';
    else if (!C.hasServer()) msg = 'Chế độ cục bộ: dữ liệu đóng gói sẵn, Trợ lý trả lời bằng tìm kiếm thông minh. Dán link Google Apps Script vào js/config.js để bật AI Gemini & cập nhật trực tuyến.';
    else if (res.error) msg = 'Không kết nối được máy chủ (' + res.error + '). Đang dùng dữ liệu dự phòng.';
    b.hidden = !msg;
    b.textContent = msg;
  }

  function renderMetrics() {
    var faq = S.data.faq;
    var kb = S.data.kb || {};
    var upd = (S.data.settings && S.data.settings.web_updated_at) || kb.webFetchedAt || kb.updatedAt;
    $('metrics').innerHTML =
      '<div><div class="metric-num">' + (faq.items || []).length.toLocaleString('vi-VN') + '</div><div class="metric-label">Câu hỏi FAQ</div></div>' +
      '<div><div class="metric-num">' + (faq.topics || []).length + '</div><div class="metric-label">Chủ đề nghiệp vụ</div></div>' +
      '<div><div class="metric-num">' + esc(C.fmtDate(upd) || '—') + '</div><div class="metric-label">Cập nhật website</div></div>';
    $('faqCount').textContent = '(' + (faq.items || []).length + ')';
  }

  /* =================================================================
   * 2. CHUYỂN CHẾ ĐỘ (TRA CỨU / TRỢ LÝ)
   * =============================================================== */
  function setMode(mode, push) {
    S.mode = mode;
    $('paneLookup').hidden = mode !== 'lookup';
    $('paneChat').hidden = mode !== 'chat';
    document.querySelectorAll('.mode-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === mode); });
    document.body.classList.toggle('mode-chat', mode === 'chat');
    C.setActiveNav(mode);
    if (push !== false) { try { root.history.replaceState(null, '', mode === 'chat' ? '#tro-ly' : '#tra-cuu'); } catch (e) { /* bỏ qua */ } }
    if (mode === 'chat') {
      scrollChat();
      if (!C.isMobile()) setTimeout(function () { $('chatText').focus(); }, 50);
    }
  }

  function applyHash() {
    var h = root.location.hash || '';
    setMode(/tro-ly|chat/.test(h) ? 'chat' : 'lookup', false);
  }

  /* =================================================================
   * 3. TRA CỨU
   * =============================================================== */
  function bindLookup() {
    document.querySelectorAll('.mode-btn').forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
    root.addEventListener('hashchange', applyHash);
    document.addEventListener('click', function (e) {
      var nav = e.target.closest('a[data-nav="lookup"], a[data-nav="chat"]');
      if (nav && /index\.html|^#/.test(nav.getAttribute('href'))) { e.preventDefault(); setMode(nav.getAttribute('data-nav')); }
    });

    $('q').addEventListener('input', C.debounce(function () { S.f.q = $('q').value.trim(); S.limit = C.isMobile() ? 20 : 30; renderLookup(); }, 160));
    $('lookupTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]');
      if (!b) return;
      S.tab = b.getAttribute('data-tab');
      document.querySelectorAll('#lookupTabs .tab-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('faqFilters').hidden = S.tab !== 'faq';
      renderLookup();
    });
    $('topicList').addEventListener('click', function (e) {
      var b = e.target.closest('[data-topic]');
      if (b) setTopic(b.getAttribute('data-topic'));
    });
    $('topicSel').addEventListener('change', function () { setTopic(this.value); });
    $('partSel').addEventListener('change', function () { S.f.part = this.value; renderLookup(); });
    $('prioSel').addEventListener('change', function () { S.f.prio = this.value; syncPrio(); renderLookup(); });
    $('prioChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-prio]');
      if (!b) return;
      S.f.prio = S.f.prio === b.getAttribute('data-prio') ? '' : b.getAttribute('data-prio');
      syncPrio();
      renderLookup();
    });
    $('lookupBody').addEventListener('click', onLookupClick);
  }

  function setTopic(id) {
    S.f.topic = id;
    S.f.part = '';
    S.limit = C.isMobile() ? 20 : 30;
    renderTopics();
    renderLookup();
  }

  function syncPrio() {
    $('prioSel').value = S.f.prio;
    document.querySelectorAll('#prioChips [data-prio]').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-prio') === S.f.prio); });
  }

  function renderTopics() {
    var faq = S.data.faq;
    var total = (faq.items || []).length;
    var html = '<button type="button" class="topic-item' + (!S.f.topic ? ' active' : '') + '" data-topic=""><span>Tất cả chủ đề</span><span class="badge badge-info">' + total + '</span></button>';
    var opts = '<option value="">Tất cả chủ đề (' + total + ')</option>';
    (faq.topics || []).forEach(function (t) {
      var n = (faq.items || []).filter(function (i) { return i.topic === t.id; }).length;
      html += '<button type="button" class="topic-item' + (S.f.topic === t.id ? ' active' : '') + '" data-topic="' + esc(t.id) + '"><span>' + t.no + '. ' + esc(t.name) + '</span><span class="badge badge-idle">' + n + '</span></button>';
      opts += '<option value="' + esc(t.id) + '"' + (S.f.topic === t.id ? ' selected' : '') + '>' + t.no + '. ' + esc(t.name) + ' (' + n + ')</option>';
    });
    $('topicList').innerHTML = html;
    $('topicSel').innerHTML = opts;
    var parts = S.f.topic && S.topicMap[S.f.topic] ? S.topicMap[S.f.topic].parts || [] : [];
    $('partSel').innerHTML = '<option value="">' + (S.f.topic ? 'Mọi nhóm của chủ đề' : 'Chọn chủ đề để lọc theo nhóm') + '</option>' +
      parts.map(function (p) { return '<option' + (S.f.part === p ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('');
    $('partSel').disabled = !parts.length;
    $('prioChips').innerHTML = ['Bắt buộc thuộc lòng', 'Quan trọng', 'Tham khảo'].map(function (p) {
      return '<button type="button" class="chip' + (S.f.prio === p ? ' active' : '') + '" data-prio="' + esc(p) + '">' + esc(p) + '</button>';
    }).join('');
  }

  function filterFn(it) {
    if (S.f.topic && it.topic !== S.f.topic) return false;
    if (S.f.part && it.part !== S.f.part) return false;
    if (S.f.prio && it.prio !== S.f.prio) return false;
    return it.active !== false;
  }

  function renderLookup() {
    if (!S.data) return;
    if (S.tab === 'tables') return renderTables();
    if (S.tab === 'kb') return renderKb();
    var list = S.f.q ? E.searchFaq(S.f.q, filterFn) : (S.data.faq.items || []).filter(filterFn);
    var shown = list.slice(0, S.limit);
    $('resultMeta').innerHTML = '<span><b>' + list.length + '</b> câu hỏi' + (S.f.q ? ' khớp “' + esc(S.f.q) + '”' : '') + '</span>' +
      (S.f.q ? '<button type="button" class="btn-ghost" data-askai="' + esc(S.f.q) + '">✦ Hỏi Trợ lý AI câu này</button>' : '<span>Bấm vào câu hỏi để xem câu trả lời</span>');
    if (!list.length) {
      $('lookupBody').innerHTML = '<div class="empty-state"><b>Không tìm thấy câu hỏi phù hợp</b>Thử từ khóa khác, bỏ bớt bộ lọc — hoặc hỏi Trợ lý AI để được phân tích sâu hơn.<div style="margin-top:0.8rem"><button type="button" class="btn btn-primary btn-sm" data-askai="' + esc(S.f.q) + '">✦ Hỏi Trợ lý AI</button></div></div>';
      return;
    }
    var words = S.f.q ? E.prep(S.f.q).split(' ').filter(function (w) { return w.length > 1; }) : [];
    $('lookupBody').innerHTML = '<div class="faq-list">' + shown.map(function (it) { return faqItemHtml(it, words); }).join('') + '</div>' +
      (list.length > shown.length ? '<div class="load-more"><button type="button" class="btn btn-outline" data-more="1">Xem thêm ' + Math.min(30, list.length - shown.length) + ' câu (còn ' + (list.length - shown.length) + ')</button></div>' : '');
  }

  function faqItemHtml(it, words) {
    var t = S.topicMap[it.topic];
    var open = !!S.open[it.id];
    var compact = C.isMobile();
    var ans = highlight(it.a, words);
    return '<article class="faq-item' + (open ? ' open' : '') + '" id="faq-' + esc(it.id) + '">' +
      '<button type="button" class="faq-q" data-toggle="' + esc(it.id) + '" aria-expanded="' + open + '">' +
      '<span class="faq-q-text">' + highlight(it.q, words) +
      '<span class="faq-q-meta"><span class="badge badge-info">' + esc(t ? t.no + '. ' + C.clip(t.name, compact ? 22 : 40) : it.topic) + '</span>' +
      (it.prio ? '<span class="badge ' + (PRIO_CLS[it.prio] || 'badge-idle') + '">' + esc(it.prio) + '</span>' : '') +
      (it.slide && !compact ? '<span class="badge badge-idle">' + esc(it.slide) + '</span>' : '') + '</span></span>' +
      '<span class="faq-chevron" aria-hidden="true">▾</span></button>' +
      (open ? '<div class="faq-a">' +
        '<div class="faq-a-body' + (compact && it.a.length > 420 ? ' clamp' : '') + '">' + ans + '</div>' +
        (compact && it.a.length > 420 ? '<button type="button" class="btn-ghost more-btn" data-unclamp="1">Xem đầy đủ ▾</button>' : '') +
        (it.tip ? '<div class="faq-tip"><b>Gợi ý cách nói:</b> ' + highlight(it.tip, words) + '</div>' : '') +
        '<div class="faq-actions">' +
        '<button type="button" class="btn btn-outline btn-sm" data-copy="' + esc(it.id) + '">Copy câu trả lời</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-askai="' + esc(it.q) + '">✦ Hỏi AI thêm</button>' +
        '<button type="button" class="btn btn-outline btn-sm desktop-only" data-link="' + esc(it.id) + '">Copy link</button>' +
        '</div></div>' : '') +
      '</article>';
  }

  /** Tô sáng từ khóa (so khớp không dấu, giữ nguyên chữ gốc có dấu) */
  function highlight(text, words) {
    text = String(text || '');
    if (!words || !words.length) return esc(text);
    var normChars = [];
    for (var i = 0; i < text.length; i++) normChars.push(E.norm(text.charAt(i)).replace(/[^a-z0-9]/g, ' ').charAt(0) || ' ');
    var ns = normChars.join('');
    var marks = [];
    words.forEach(function (w) {
      var re = new RegExp('(^|[^a-z0-9])(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?=[^a-z0-9]|$)', 'g');
      var m;
      while ((m = re.exec(ns))) { marks.push([m.index + m[1].length, m.index + m[1].length + m[2].length]); re.lastIndex = m.index + m[0].length; }
    });
    if (!marks.length) return esc(text);
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', pos = 0;
    marks.forEach(function (mk) {
      if (mk[0] < pos) return;
      out += esc(text.slice(pos, mk[0])) + '<mark>' + esc(text.slice(mk[0], mk[1])) + '</mark>';
      pos = mk[1];
    });
    return out + esc(text.slice(pos));
  }

  function findFaq(id) { return (S.data.faq.items || []).filter(function (i) { return i.id === id; })[0]; }

  function onLookupClick(e) {
    var t = e.target.closest('[data-toggle]');
    if (t) {
      var id = t.getAttribute('data-toggle');
      S.open[id] = !S.open[id];
      var it = findFaq(id);
      var art = $('faq-' + id);
      if (it && art) {
        var words = S.f.q ? E.prep(S.f.q).split(' ').filter(function (w) { return w.length > 1; }) : [];
        var tmp = document.createElement('div');
        tmp.innerHTML = faqItemHtml(it, words);
        art.replaceWith(tmp.firstChild);
      }
      return;
    }
    var more = e.target.closest('[data-more]');
    if (more) { S.limit += 30; renderLookup(); return; }
    var un = e.target.closest('[data-unclamp]');
    if (un) { var body = un.previousElementSibling; if (body) body.classList.remove('clamp'); un.remove(); return; }
    var cp = e.target.closest('[data-copy]');
    if (cp) { var f = findFaq(cp.getAttribute('data-copy')); if (f) C.copy(f.a + (f.tip ? '\n\nGợi ý cách nói: ' + f.tip : ''), 'Đã copy câu trả lời'); return; }
    var ln = e.target.closest('[data-link]');
    if (ln) { C.copy(root.location.href.split('#')[0] + '#faq-' + ln.getAttribute('data-link'), 'Đã copy link câu hỏi'); return; }
    var ask = e.target.closest('[data-askai]');
    if (ask) { askAi(ask.getAttribute('data-askai')); }
  }

  function openFaqById(id) {
    var it = findFaq(id);
    if (!it) return;
    setMode('lookup', false);
    S.tab = 'faq';
    S.f = { q: '', topic: it.topic, part: '', prio: '' };
    $('q').value = '';
    S.open[id] = true;
    renderTopics();
    var list = (S.data.faq.items || []).filter(filterFn);
    var idx = list.indexOf(it);
    S.limit = Math.max(S.limit, idx + 5);
    renderLookup();
    setTimeout(function () {
      var el = $('faq-' + id);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }, 60);
  }

  /* ---------- Bảng tra cứu nhanh ---------- */
  function renderTables() {
    var secs = (S.data.kb && S.data.kb.tables) || [];
    var words = S.f.q ? E.prep(S.f.q).split(' ').filter(function (w) { return w.length > 1; }) : [];
    var count = 0;
    var html = secs.map(function (sec) {
      var tabs = (sec.tables || []).map(function (tb) {
        var rows = tb.rows.filter(function (r) {
          if (!words.length) return true;
          var p = ' ' + E.prep(r.join(' ') + ' ' + tb.title) + ' ';
          return words.every(function (w) { return p.indexOf(w) >= 0; });
        });
        if (!rows.length) return '';
        count += rows.length;
        var table = '<div class="table-wrap has-stack"><table><thead><tr>' + tb.header.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.map(function (r) { return '<tr>' + tb.header.map(function (h, i) { return '<td>' + highlight(r[i] || '', words) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
        var cards = '<div class="stack-cards">' + rows.map(function (r) {
          var head = r.filter(function (v) { return v && !/^\d{1,2}$/.test(v); })[0] || '';
          return '<div class="kv-card"><div class="kv-head">' + highlight(head, words) + '</div>' + tb.header.map(function (h, i) {
            if (!r[i] || r[i] === head || /^stt$/i.test(h)) return '';
            return '<div class="kv-row"><span>' + esc(h) + '</span><span>' + highlight(r[i], words) + '</span></div>';
          }).join('') + '</div>';
        }).join('') + '</div>';
        return '<div class="quick-table"><h4>' + esc(tb.title) + '</h4>' + table + cards + '</div>';
      }).join('');
      return tabs ? '<section class="quick-sec"><h3>' + esc(sec.title) + '</h3>' + tabs + '</section>' : '';
    }).join('');
    $('resultMeta').innerHTML = '<span><b>' + count + '</b> dòng dữ liệu' + (S.f.q ? ' khớp “' + esc(S.f.q) + '”' : ' — bảng giá, lõi lọc, hoa hồng, CCP, tuân thủ…') + '</span>';
    $('lookupBody').innerHTML = html || '<div class="empty-state"><b>Không có dòng nào khớp</b>Thử từ khóa khác.</div>';
  }

  /* ---------- Thông tin chính thức (website + tài liệu) ---------- */
  function renderKb() {
    var docs = ((S.data.kb && S.data.kb.docs) || []).filter(function (d) { return d.active !== false; });
    var words = S.f.q ? E.prep(S.f.q).split(' ').filter(function (w) { return w.length > 1; }) : [];
    if (words.length) docs = docs.filter(function (d) { var p = ' ' + E.prep(d.title + ' ' + d.text) + ' '; return words.every(function (w) { return p.indexOf(w) >= 0; }); });
    var groups = [
      ['Website chính thức cowayvina.com.vn', docs.filter(function (d) { return d.type !== 'internal'; })],
      ['Tài liệu đào tạo & quy định nội bộ', docs.filter(function (d) { return d.type === 'internal'; })]
    ];
    $('resultMeta').innerHTML = '<span><b>' + docs.length + '</b> mục thông tin' + (S.data.kb && S.data.kb.webFetchedAt ? ' · website cập nhật ' + esc(C.fmtDate(S.data.kb.webFetchedAt)) : '') + '</span>';
    $('lookupBody').innerHTML = groups.map(function (g) {
      if (!g[1].length) return '';
      return '<div class="section-title" style="margin-top:0.4rem">' + esc(g[0]) + ' (' + g[1].length + ')</div>' + g[1].map(function (d) {
        return '<div class="kb-card"><h4>' + highlight(d.title, words) + '</h4><p>' + highlight(d.text, words) + '</p>' +
          '<div class="kb-meta"><span class="badge ' + (d.type === 'internal' ? 'badge-idle' : 'badge-pass') + '">' + esc(d.source || '') + '</span>' +
          (d.updated ? '<span>Cập nhật ' + esc(C.fmtDate(d.updated)) + '</span>' : '') +
          (d.url ? '<a href="' + esc(d.url) + '" target="_blank" rel="noopener">Mở trang gốc ↗</a>' : '') + '</div></div>';
      }).join('');
    }).join('') || '<div class="empty-state"><b>Không có thông tin khớp</b></div>';
  }

  /* =================================================================
   * 4. TRỢ LÝ AI
   * =============================================================== */
  function bindChat() {
    $('chatForm').addEventListener('submit', function (e) { e.preventDefault(); send($('chatText').value); });
    $('chatText').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !C.isMobile()) { e.preventDefault(); send($('chatText').value); }
    });
    $('chatText').addEventListener('input', function () { this.style.height = 'auto'; this.style.height = Math.min(this.scrollHeight, 140) + 'px'; });
    $('newChat').addEventListener('click', function () {
      S.chat = []; S.prev = null; saveChat(); renderChat();
      C.toast('Đã bắt đầu cuộc trò chuyện mới');
    });
    $('chatBody').addEventListener('click', onChatClick);
    $('sideSuggest').addEventListener('click', function (e) { var b = e.target.closest('[data-ask]'); if (b) send(b.getAttribute('data-ask')); });
  }

  function updateModePill() {
    var pill = $('modePill');
    pill.textContent = S.ai ? 'AI Gemini' : 'Tìm kiếm thông minh';
    pill.className = 'mode-pill ' + (S.ai ? 'mode-ai' : 'mode-local');
    pill.title = S.ai ? 'Trợ lý dùng AI Gemini phân tích câu hỏi và trả lời từ nguồn dữ liệu' : 'Trợ lý phân tích câu hỏi và trả lời bằng bộ máy tìm kiếm thông minh (chưa bật AI)';
  }

  function renderSide() {
    var groups = [
      ['Giá & gói', ['Bảng giá thuê và trả góp các dòng máy?', 'So sánh mua thẳng, trả góp và thuê?']],
      ['Hồ sơ & tuân thủ', ['Hồ sơ CCP khách doanh nghiệp cần gì?', 'Những hành vi nào bị xử lý vi phạm nghiêm trọng?']],
      ['Thu nhập HP', ['Thưởng PI tính như thế nào?', 'Khách hủy sớm thì hoa hồng bị thu hồi ra sao?']],
      ['Sản phẩm & dịch vụ', ['Chu kỳ thay lõi Neo Plus?', 'Heart Service gồm những gì?']]
    ];
    $('sideSuggest').innerHTML = groups.map(function (g) {
      return '<div class="text-muted" style="font-weight:700;font-size:0.78rem;margin-top:0.35rem">' + esc(g[0]) + '</div>' +
        g[1].map(function (q) { return '<button type="button" class="sug-chip" data-ask="' + esc(q) + '">' + esc(q) + '</button>'; }).join('');
    }).join('');
  }

  function saveChat() {
    C.store.set(C.KEYS.chat, { at: Date.now(), msgs: S.chat.slice(-30) });
  }

  function restoreChat() {
    var saved = C.store.get(C.KEYS.chat, null);
    if (saved && saved.msgs && Date.now() - saved.at < 1000 * 60 * 60 * 24 * 3) S.chat = saved.msgs;
    renderChat();
  }

  function askAi(q) {
    setMode('chat');
    if (q) send(q);
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text || S.busy) return;
    if (!E.ready()) { C.toast('Đang tải dữ liệu, thử lại sau vài giây', 'warn'); return; }
    $('chatText').value = '';
    $('chatText').style.height = 'auto';
    S.chat.push({ role: 'user', text: text });
    S.busy = true;
    renderChat(true);

    var compact = C.isMobile();
    var local = E.answerLocal(text, S.prev, { compact: compact });
    S.prev = local.analysis;

    var finish = function (msg) {
      S.chat.push(msg);
      S.busy = false;
      saveChat();
      renderChat();
      if (!compact) $('chatText').focus();
    };

    if (C.hasServer() && S.ai) {
      var history = S.chat.slice(-7, -1).map(function (m) { return { role: m.role, text: m.role === 'user' ? m.text : (m.plain || '').slice(0, 600) }; });
      C.api('chat', {
        message: text,
        history: history,
        contexts: local.contexts,
        analysis: { understanding: local.understanding, intents: local.analysis.intents.map(function (i) { return i.label; }), products: local.analysis.products.map(function (p) { return p.name + ' ' + p.code; }), customers: local.analysis.customers.map(function (c) { return c.label; }) },
        compact: compact
      }, 45000).then(function (r) {
        if (!r || !r.ok) throw new Error((r && r.message) || 'AI không phản hồi');
        var byId = {};
        local.contexts.forEach(function (c) { byId[c.id] = c; });
        var sources = (r.sources || []).map(function (id) { return byId[id]; }).filter(Boolean).map(function (c) {
          return { id: c.id, label: c.kind === 'faq' ? 'FAQ ' + c.id.replace(/^T\d+-/, '') : (c.kind === 'website' ? 'cowayvina.com.vn' : c.source), url: c.url, kind: c.kind, title: c.title };
        });
        finish({ role: 'bot', mode: 'ai', understanding: r.understanding || local.understanding, answer: r.answer || '', suggestions: (r.suggestions || []).slice(0, compact ? 3 : 4), sources: sources, plain: r.answer || '' });
      }).catch(function (err) {
        var m = localMsg(local);
        m.note = 'AI đang bận (' + C.clip(err.message, 60) + ') — trả lời bằng tìm kiếm thông minh.';
        finish(m);
      });
    } else {
      setTimeout(function () { finish(localMsg(local)); }, 280);
    }
  }

  function localMsg(local) {
    var plain = local.blocks.map(function (b) {
      if (b.type === 'facts') return b.header.map(function (h, i) { return b.row[i] ? h + ': ' + b.row[i] : ''; }).filter(Boolean).join('\n');
      if (b.type === 'qref' || b.type === 'warn') return '';
      return (b.label ? b.label + ': ' : '') + (b.more || b.text);
    }).filter(Boolean).join('\n\n') + (local.tip ? '\n\nGợi ý cách nói: ' + local.tip : '');
    return { role: 'bot', mode: 'local', understanding: local.understanding, blocks: local.blocks, tip: local.tip, suggestions: local.suggestions, sources: local.sources, clarify: local.clarify, plain: plain };
  }

  function renderChat(typing) {
    var body = $('chatBody');
    var html = '';
    if (!S.chat.length) {
      html = '<div class="welcome"><span class="bot-avatar">AI</span><h3>Xin chào! Mình là Trợ lý FAQ Coway Vina</h3>' +
        '<p>Bạn cứ nhắn tự nhiên như hỏi đồng nghiệp. Mình sẽ phân tích bạn đang cần gì, tìm trong bộ FAQ và thông tin chính thức trên cowayvina.com.vn rồi trả lời ngắn gọn kèm nguồn.</p>' +
        '<div class="sug-row">' + STARTERS.slice(0, C.isMobile() ? 4 : 6).map(function (q) { return '<button type="button" class="sug-chip" data-ask="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div></div>';
    }
    S.chat.forEach(function (m, i) {
      if (m.role === 'user') { html += '<div class="msg msg-user"><div class="msg-bubble">' + esc(m.text) + '</div></div>'; return; }
      html += '<div class="msg msg-bot"><span class="bot-avatar">AI</span><div class="msg-bubble">' + botHtml(m, i) + '</div></div>';
    });
    if (typing) {
      html += '<div class="msg msg-bot"><span class="bot-avatar">AI</span><div class="msg-bubble"><span class="typing"><span></span><span></span><span></span></span><span class="typing-label">' + (S.ai ? 'Đang phân tích câu hỏi và tra cứu…' : 'Đang tra cứu…') + '</span></div></div>';
    }
    body.innerHTML = html;
    scrollChat();
  }

  function botHtml(m, i) {
    var h = '';
    if (m.understanding) h += '<div class="understand"><span>🔎</span><span>' + esc(m.understanding) + '</span></div>';
    if (m.mode === 'ai') {
      h += C.md(m.answer);
    } else {
      (m.blocks || []).forEach(function (b) {
        if (b.type === 'qref') h += '<div class="qref">Theo: “' + esc(C.clip(b.text, 140)) + '”</div>';
        else if (b.type === 'text') {
          if (b.more) h += '<div class="short-text">' + C.md(b.text) + '</div><button type="button" class="btn-ghost more-btn" data-full="' + i + '">Xem câu trả lời đầy đủ ▾</button><div class="full-text" hidden>' + C.md(b.more) + '</div>';
          else h += C.md(b.text);
        } else if (b.type === 'note') h += '<div class="ans-note"><b>' + esc(b.label) + '</b>' + esc(b.text) + '</div>';
        else if (b.type === 'warn') h += '<div class="ans-warn">' + esc(b.text) + '</div>';
        else if (b.type === 'facts') {
          h += '<div class="facts"><div class="facts-title">' + esc(C.clip(b.title.replace(/^[A-Z]\.\s*/, ''), 80)) + '</div>' + b.header.map(function (hd, k) {
            if (!b.row[k] || /^stt$/i.test(hd)) return '';
            return '<div class="kv-row"><span>' + esc(hd) + '</span><span>' + esc(b.row[k]) + '</span></div>';
          }).join('') + '</div>';
        }
      });
      if (m.tip) h += '<div class="ans-tip"><b>Gợi ý cách nói:</b> ' + esc(m.tip) + '</div>';
    }
    if (m.note) h += '<div class="ans-warn">' + esc(m.note) + '</div>';
    if (m.sources && m.sources.length) {
      h += '<div class="src-row">' + m.sources.map(function (s) {
        if (s.url) return '<a class="src-chip" href="' + esc(s.url) + '" target="_blank" rel="noopener" title="' + esc(s.title || s.label) + '">↗ ' + esc(s.label) + '</a>';
        if (s.kind === 'faq') return '<button type="button" class="src-chip" data-openfaq="' + esc(s.id) + '" title="Mở trong Tra cứu">' + esc(s.label) + '</button>';
        return '<span class="src-chip" title="' + esc(s.title || s.label) + '">' + esc(C.clip(s.label, 48)) + '</span>';
      }).join('') + '</div>';
    }
    if (m.suggestions && m.suggestions.length) {
      h += '<div class="sug-row"><span class="sug-label">' + (m.clarify ? 'Có phải bạn muốn hỏi' : 'Câu hỏi gợi ý tiếp') + '</span>' +
        m.suggestions.map(function (q) { return '<button type="button" class="sug-chip" data-ask="' + esc(q) + '">' + esc(C.clip(q, 160)) + '</button>'; }).join('') + '</div>';
    }
    if (!m.clarify) h += '<div class="msg-actions"><button type="button" class="btn-ghost" data-copymsg="' + i + '">Copy câu trả lời</button></div>';
    return h;
  }

  function onChatClick(e) {
    var a = e.target.closest('[data-ask]');
    if (a) { send(a.getAttribute('data-ask')); return; }
    var f = e.target.closest('[data-full]');
    if (f) { var nx = f.nextElementSibling; if (nx) nx.hidden = false; var prev = f.previousElementSibling; if (prev && prev.classList.contains('short-text')) prev.remove(); f.remove(); return; }
    var c = e.target.closest('[data-copymsg]');
    if (c) { var m = S.chat[+c.getAttribute('data-copymsg')]; if (m) C.copy(stripMd(m.plain || ''), 'Đã copy câu trả lời'); return; }
    var o = e.target.closest('[data-openfaq]');
    if (o) { openFaqById(o.getAttribute('data-openfaq')); }
  }

  function stripMd(s) { return String(s).replace(/\*\*(.+?)\*\*/g, '$1'); }

  function scrollChat() {
    var body = $('chatBody');
    if (body) setTimeout(function () { body.scrollTop = body.scrollHeight; }, 20);
  }

  /* =================================================================
   * 5. MÃ TRUY CẬP
   * =============================================================== */
  function showCodeModal() {
    $('codeModal').classList.add('show');
    setTimeout(function () { $('codeInput').focus(); }, 50);
    $('codeForm').onsubmit = function (e) {
      e.preventDefault();
      C.store.set(C.KEYS.code, $('codeInput').value.trim());
      $('codeModal').classList.remove('show');
      load();
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
