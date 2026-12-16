/* =====================================================================
 * COWAY VINA FAQ — js/core.js
 * Tiện ích lõi: DOM an toàn, lưu trữ, toast, copy, SHA-256, gọi máy chủ
 * Google Apps Script, nạp dữ liệu (máy chủ -> bộ nhớ đệm -> dữ liệu đóng gói),
 * dựng header/footer đồng bộ phong cách Coway E-Learning.
 * ===================================================================== */
(function (root) {
  'use strict';

  var CFG = root.FAQ_CONFIG || {};
  var C = {};

  /* ---------- 1. Chuỗi & DOM ---------- */
  C.esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  C.norm = function (s) { return root.FaqEngine ? root.FaqEngine.norm(s) : String(s || '').toLowerCase(); };
  C.$ = function (id) { return document.getElementById(id); };
  C.clip = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
  C.debounce = function (fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 150); }; };
  C.isMobile = function () { return root.matchMedia ? root.matchMedia('(max-width: 767px)').matches : root.innerWidth < 768; };
  C.fmtDate = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    function p(n) { return n < 10 ? '0' + n : n; }
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  };

  /** Định dạng nhẹ kiểu Markdown: **đậm**, gạch đầu dòng, đánh số, xuống dòng — luôn escape trước */
  C.md = function (text) {
    var lines = C.esc(text || '').split(/\n/);
    var html = '';
    var list = null;
    function close() { if (list) { html += '</' + list + '>'; list = null; } }
    lines.forEach(function (raw) {
      var line = raw.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      var ul = line.match(/^\s*(?:[-•*]|\+)\s+(.*)$/);
      var ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ul) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += '<li>' + ul[1] + '</li>'; return; }
      if (ol) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += '<li>' + ol[1] + '</li>'; return; }
      close();
      if (line.trim()) html += '<p>' + line + '</p>';
    });
    close();
    return html;
  };

  /* ---------- 2. Lưu trữ an toàn ---------- */
  C.store = {
    get: function (k, d) { try { var v = root.localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { root.localStorage.removeItem(k); } catch (e) { /* bỏ qua */ } }
  };
  C.KEYS = {
    faqCache: 'cwfaq_faq_cache_v1', kbCache: 'cwfaq_kb_cache_v1', draft: 'cwfaq_admin_draft_v1',
    code: 'cwfaq_access_code', client: 'cwfaq_client_id', chat: 'cwfaq_chat_v1', session: 'cwfaq_admin_session'
  };
  C.clientId = function () {
    var id = C.store.get(C.KEYS.client, '');
    if (!id) { id = 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); C.store.set(C.KEYS.client, id); }
    return id;
  };

  /* ---------- 3. Toast & copy ---------- */
  var toastTimer;
  C.toast = function (msg, type) {
    var el = C.$('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.className = 'toast-box show ' + (type ? 'toast-' + type : '');
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast-box'; }, 2600);
  };
  C.copy = function (text, msg) {
    text = String(text || '');
    var ok = false;
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;';
    document.body.appendChild(ta);
    try {
      if (/ipad|iphone|ipod/i.test(navigator.userAgent)) {
        var r = document.createRange(); r.selectNodeContents(ta);
        var sel = root.getSelection(); sel.removeAllRanges(); sel.addRange(r); ta.setSelectionRange(0, text.length);
      } else ta.select();
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    document.body.removeChild(ta);
    try { if (navigator.clipboard && root.isSecureContext) { navigator.clipboard.writeText(text); ok = true; } } catch (e) { /* bỏ qua */ }
    C.toast(ok ? (msg || 'Đã copy') : 'Trình duyệt chặn copy, hãy nhấn giữ để copy thủ công', ok ? 'ok' : 'warn');
    return ok;
  };

  /* ---------- 4. SHA-256 ---------- */
  C.sha256 = function (text) {
    if (root.crypto && root.crypto.subtle && root.TextEncoder) {
      return root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      });
    }
    return Promise.reject(new Error('Trình duyệt không hỗ trợ mã hóa, hãy mở bằng Chrome/Safari bản mới'));
  };

  /* ---------- 5. Gọi máy chủ Google Apps Script ---------- */
  C.hasServer = function () { return /^https:\/\/script\.google\.com\//.test(CFG.GAS_API_URL || ''); };

  /** POST text/plain để tránh CORS preflight (chuẩn giống Coway E-Learning) */
  C.api = function (action, payload, timeoutMs) {
    if (!C.hasServer()) return Promise.reject(new Error('Chưa cấu hình máy chủ Apps Script'));
    var body = Object.assign({ action: action, client_id: C.clientId(), access_code: C.store.get(C.KEYS.code, '') }, payload || {});
    var ctrl = root.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 30000) : null;
    return fetch(CFG.GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) { return r.json(); }).finally(function () { if (timer) clearTimeout(timer); });
  };

  /* ---------- 6. Nạp dữ liệu ---------- */
  /**
   * loadData() -> { faq, kb, source, aiEnabled, settings, needCode, error }
   * Thứ tự: máy chủ (theo phiên bản, có bộ nhớ đệm) -> bản nháp Admin -> dữ liệu đóng gói.
   */
  C.loadData = function (opts) {
    opts = opts || {};
    var out = { faq: null, kb: null, source: 'bundled', aiEnabled: false, settings: {}, needCode: false, error: '' };
    var draft = opts.allowDraft ? C.store.get(C.KEYS.draft, null) : null;

    function bundled() {
      if (draft && draft.faq) { out.faq = draft.faq; out.kb = draft.kb || root.COWAY_KB || null; out.source = 'draft'; return out; }
      if (CFG.USE_BUNDLED_DATA !== false && root.COWAY_FAQ) {
        out.faq = out.faq || root.COWAY_FAQ;
        out.kb = out.kb || root.COWAY_KB || { docs: [], tables: [] };
        if (out.source !== 'server') out.source = 'bundled';
      }
      if (!out.faq) {
        var cf = C.store.get(C.KEYS.faqCache, null);
        var ck = C.store.get(C.KEYS.kbCache, null);
        if (cf) { out.faq = cf; out.kb = ck || { docs: [], tables: [] }; out.source = 'cache'; }
      }
      return out;
    }

    if (!C.hasServer()) return Promise.resolve(bundled());

    return C.api('bootstrap', {}, 15000).then(function (boot) {
      if (boot && boot.need_code) { out.needCode = true; return bundled(); }
      if (!boot || !boot.ok) throw new Error((boot && boot.message) || 'Máy chủ không phản hồi');
      out.aiEnabled = !!boot.ai_enabled;
      out.settings = boot.settings || {};
      var cf = C.store.get(C.KEYS.faqCache, null);
      var ck = C.store.get(C.KEYS.kbCache, null);
      var needFaq = !cf || cf.version !== boot.faq_version;
      var needKb = !ck || ck.version !== boot.kb_version;
      return Promise.all([
        needFaq ? C.api('faq_list', {}, 45000) : Promise.resolve({ ok: true, data: cf, cached: true }),
        needKb ? C.api('kb_list', {}, 30000) : Promise.resolve({ ok: true, data: ck, cached: true })
      ]).then(function (res) {
        var f = res[0] && res[0].ok ? res[0].data : null;
        var k = res[1] && res[1].ok ? res[1].data : null;
        if (f && f.items && f.items.length) {
          out.faq = f; out.source = 'server';
          if (!res[0].cached) C.store.set(C.KEYS.faqCache, f);
        }
        if (k && ((k.docs && k.docs.length) || (k.tables && k.tables.length))) {
          // Bảng tra cứu nhanh: nếu máy chủ chưa có thì dùng bản đóng gói
          if ((!k.tables || !k.tables.length) && root.COWAY_KB) k.tables = root.COWAY_KB.tables;
          out.kb = k;
          if (!res[1].cached) C.store.set(C.KEYS.kbCache, k);
        }
        return bundled();
      });
    }).catch(function (err) {
      out.error = err && err.message ? err.message : String(err);
      return bundled();
    });
  };

  /* ---------- 7. Khung trang: header, nav, footer ---------- */
  C.mountShell = function (active) {
    var header = C.$('app-header');
    var footer = C.$('app-footer');
    var nav = [
      { id: 'lookup', label: 'Tra cứu FAQ', short: 'Tra cứu', href: 'index.html#tra-cuu', icon: '⌕' },
      { id: 'chat', label: 'Trợ lý AI', short: 'Trợ lý AI', href: 'index.html#tro-ly', icon: '✦' },
      { id: 'elearning', label: 'E-Learning ↗', short: 'Học tập', href: CFG.ELEARNING_URL, icon: '▶', external: true },
      { id: 'admin', label: 'Quản trị', short: 'Quản trị', href: 'admin.html', icon: '⚙' }
    ];
    if (header) {
      header.innerHTML =
        '<div class="header-inner">' +
        '<a class="brand-mark" href="index.html"><span class="brand-dot">CW</span><span>Coway FAQ <span class="brand-sub">&amp; Trợ lý AI</span></span></a>' +
        '<nav class="top-nav" aria-label="Điều hướng chính">' + nav.map(function (n) {
          return '<a class="nav-link' + (active === n.id ? ' active' : '') + '" data-nav="' + n.id + '" href="' + C.esc(n.href) + '"' + (n.external ? ' target="_blank" rel="noopener"' : '') + '>' + C.esc(n.label) + '</a>';
        }).join('') + '</nav>' +
        '<div class="user-pill"><a class="btn btn-outline btn-sm hotline-pill" href="tel:' + C.esc(String(CFG.HOTLINE_CSKH || '').replace(/\s/g, '')) + '">☎ ' + C.esc(CFG.HOTLINE_CSKH || '') + '</a></div>' +
        '</div>';
    }
    if (!document.querySelector('.mobile-bottom-nav')) {
      var m = document.createElement('nav');
      m.className = 'mobile-bottom-nav';
      m.setAttribute('aria-label', 'Điều hướng di động');
      m.innerHTML = nav.filter(function (n) { return n.id !== 'admin' || active === 'admin'; }).map(function (n) {
        return '<a class="m-nav-item' + (active === n.id ? ' active' : '') + '" data-nav="' + n.id + '" href="' + C.esc(n.href) + '"' + (n.external ? ' target="_blank" rel="noopener"' : '') + '><span class="m-ico">' + n.icon + '</span>' + C.esc(n.short) + '</a>';
      }).join('');
      document.body.appendChild(m);
    }
    if (footer) {
      footer.innerHTML = '<p>Coway Vina FAQ &amp; Trợ lý AI • Người tạo &amp; Quản trị: ' + C.esc(CFG.CREATOR_NAME) +
        (CFG.SUPPORT_PHONE ? ' — ĐT/Zalo: ' + C.esc(CFG.SUPPORT_PHONE) : '') +
        ' — Email: <a href="mailto:' + C.esc(CFG.CREATOR_EMAIL) + '">' + C.esc(CFG.CREATOR_EMAIL) + '</a> • <a href="' + C.esc(CFG.ELEARNING_URL) + '" target="_blank" rel="noopener">Coway E-Learning</a> • <a href="admin.html">Quản trị</a></p>';
    }
  };

  /** Đánh dấu mục đang mở trên header & thanh đáy */
  C.setActiveNav = function (id) {
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === id); });
  };

  root.FaqCore = C;
})(window);
