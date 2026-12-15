/* =====================================================================
 * COWAY VINA FAQ — js/engine.js
 * Bộ máy hiểu câu hỏi & tìm kiếm tiếng Việt (chạy ngay trên trình duyệt)
 *  1. Chuẩn hóa tiếng Việt (bỏ dấu, gộp mã máy CHP-264L -> chp264l)
 *  2. Phân tích câu hỏi: ý định (giá, thuê, hoa hồng, CCP...), dòng máy,
 *     loại khách hàng, dạng câu hỏi; nhớ ngữ cảnh câu trước
 *  3. Mở rộng từ đồng nghĩa (thuê ~ rental, trả góp ~ OUTP...)
 *  4. Xếp hạng BM25 trên FAQ + tri thức website/tài liệu + bảng tra cứu
 *  5. Soạn câu trả lời ngắn gọn + câu hỏi gợi ý (khi không dùng AI)
 *  6. Đóng gói ngữ cảnh gửi cho AI Gemini (khi có máy chủ)
 * ===================================================================== */
(function (root) {
  'use strict';

  var E = {};

  /* ---------------------------------------------------------------
   * 1. CHUẨN HÓA
   * ------------------------------------------------------------- */
  E.norm = function (s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'd')
      .toLowerCase();
  };

  /** Chuẩn hóa để so khớp: bỏ dấu, gộp mã máy, bỏ ký tự đặc biệt */
  E.prep = function (s) {
    return E.norm(s)
      .replace(/\b([a-z]{1,4})\s*-\s*(\d{2,5}[a-z]{0,2})\b/g, '$1$2')
      .replace(/(\d)[.,](\d{3})\b/g, '$1$2')
      .replace(/m²|m2\b/g, ' m2 ')
      .replace(/[^a-z0-9%]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  var STOP = {};
  ('a ah a1 ai anh ba ban bi bo cac cai can cho chi chu co con cua cung da dang day de den deu di do duoc em gi gium giup ha hay he het hoi hon hu khi la lam len luc ma minh mot muon nao ne neu nhe nhi nhieu nhu nhung noi o oi ong qua ra rang rat roi sao se si ta tai thanh the thi thoi thu toi tren trong tu vay va vao ve vi voi xin xem nay kia nua dau dung biet hoi nen phai can cho phep bao nhieu').split(' ').forEach(function (w) { STOP[w] = 1; });
  // Giữ lại các từ có nghĩa nghiệp vụ dù ngắn
  ['ro', 'ap', 'wp', 'pi', 'gia', 'thue', 'phi', 'loi', 'the', 'huy'].forEach(function (w) { delete STOP[w]; });

  function syllables(text) { return text ? text.split(' ') : []; }

  /** Tách từ khóa: âm tiết (bỏ từ dừng) + cặp âm tiết liền kề */
  E.terms = function (prepped) {
    var syl = syllables(prepped);
    var out = [];
    for (var i = 0; i < syl.length; i++) {
      var w = syl[i];
      if (!w) continue;
      if (!STOP[w] && (w.length > 1 || /\d/.test(w))) out.push(w);
      if (i + 1 < syl.length) {
        var w2 = syl[i + 1];
        if (!(STOP[w] && STOP[w2])) out.push(w + '_' + w2);
      }
    }
    return out;
  };

  /* ---------------------------------------------------------------
   * 2. TỪ ĐIỂN NGHIỆP VỤ
   * ------------------------------------------------------------- */
  E.PRODUCTS = [
    { key: 'neoplus', name: 'Neo Plus', code: 'CHP-264L', type: 'water', alias: ['neo plus', 'neoplus', 'chp264l', '264l'] },
    { key: 'core', name: 'Core', code: 'CHP-671R', type: 'water', alias: ['core', 'chp671r', '671r'] },
    { key: 'ais', name: 'AIS (làm đá)', code: 'CHPI-7520L', type: 'water', alias: ['ais', 'chpi7520l', '7520l', 'may lam da', 'lam da'] },
    { key: 'villaem3', name: 'Villaem 3', code: 'CHP-7320L', type: 'water', alias: ['villaem 3', 'villaem3', 'chp7320l', '7320l'] },
    { key: 'villaem2', name: 'Villaem 2', code: 'CHP-18AR', type: 'water', alias: ['villaem 2', 'villaem2', 'chp18ar', '18ar'] },
    { key: 'ombak', name: 'Ombak', code: 'CHP-7310R', type: 'water', alias: ['ombak', 'chp7310r', '7310r'] },
    { key: 'harry', name: 'Harry', code: 'CHP-590R', type: 'water', alias: ['harry', 'chp590r', '590r'] },
    { key: 'cinnamon', name: 'Cinnamon', code: 'P-6320R', type: 'water', alias: ['cinnamon', 'p6320r', '6320r'] },
    { key: 'classic', name: 'Classic', code: 'AP-1018F', type: 'air', alias: ['classic', 'ap1018f', '1018f'] },
    { key: 'storm', name: 'Storm', code: 'AP-1516D', type: 'air', alias: ['storm', 'ap1516d', '1516d'] },
    { key: 'tornado', name: 'Tornado', code: 'AP-1520C', type: 'air', alias: ['tornado', 'ap1520c', '1520c'] },
    { key: 'platform', name: 'Platform 600', code: 'AP-2318D', type: 'air', alias: ['platform 600', 'platform', 'ap2318d', '2318d'] },
    { key: 'giant', name: 'Giant', code: 'AP-3018B', type: 'air', alias: ['giant', 'ap3018b', '3018b'] }
  ];

  /** Nhóm đồng nghĩa: gặp 1 cụm sẽ bổ sung các cụm còn lại (trọng số thấp) */
  var SYN = [
    ['thue', 'rental', 'cho thue', 'hop dong thue'],
    ['tra gop', 'outp', 'tra gop 5 nam'],
    ['mua thang', 'outright', 'mua dut', 'tra thang'],
    ['hoa hong', 'bsc', 'cmf', 'thu nhap', 'thuong pi'],
    ['ccp', 'ho so', 'tin dung', 'phe duyet'],
    ['huy', 'cham dut', 'thanh ly', 'tra may', 'huy hop dong'],
    ['heart service', 'cody', 'bao duong', 've sinh', 'dinh ky'],
    ['loi loc', 'mang loc', 'thay loi', 'filter'],
    ['may loc nuoc', 'wp', 'loc nuoc'],
    ['may loc khong khi', 'loc khong khi', 'air purifier'],
    ['gia', 'chi phi', 'bang gia', 'bao nhieu tien'],
    ['bao hanh', 'sua chua', 'loi may'],
    ['showroom', 'cua hang', 'diem trai nghiem'],
    ['hotline', 'tong dai', '1800556892', 'lien he'],
    ['ctv', 'cong tac vien', 'tuyen dung', 'doi nhom'],
    ['quang cao', 'ads', 'facebook ads', 'chay quang cao'],
    ['tu choi', 'phan doi', 'xu ly tu choi'],
    ['tuan thu', 'vi pham', 'ky luat'],
    ['membership', 'mbs', 'goi dich vu'],
    ['the tin dung', 'credit', 'epay'],
    ['bao lau', 'thoi han', 'thoi gian', 'may thang', 'chu ky']
  ].map(function (g) { return g.map(E.prep); });

  /** Ý định câu hỏi: nhãn, mẫu nhận diện, chủ đề FAQ liên quan, câu hỏi gợi ý */
  E.INTENTS = [
    { key: 'price', label: 'giá & chi phí', re: /\bgia\b|bao nhieu tien|chi phi|\bphi\b|bang gia|re hon|dat qua|het bao nhieu|moi thang/, topics: ['T06'], kinds: ['row', 'doc'], tableRe: /bang gia/,
      suggest: ['Giá bán và giá thuê {p} là bao nhiêu?', 'Trả góp {p} mỗi tháng bao nhiêu?', 'Gói Membership của {p} giá bao nhiêu?'] },
    { key: 'rental', label: 'thuê máy (Rental)', re: /\bthue\b|rental/, topics: ['T06'],
      suggest: ['Điều kiện để khách thuê máy là gì?', 'Thuê tối thiểu bao nhiêu tháng, hết hạn có được tặng máy không?', 'Phí hủy hợp đồng thuê trước hạn tính thế nào?'] },
    { key: 'installment', label: 'trả góp (OUTP)', re: /tra gop|\boutp\b/, topics: ['T06'],
      suggest: ['Trả góp OUTP 5 năm khác thuê thế nào?', 'Khách trả góp có được tất toán sớm không?', 'Chậm thanh toán trả góp thì sao?'] },
    { key: 'outright', label: 'mua thẳng & Membership', re: /mua thang|mua dut|outright|tra thang|mua luon|membership|\bmbs\b/, topics: ['T06'],
      suggest: ['Mua thẳng có được Heart Service không?', 'Gói Membership MBS giá bao nhiêu?', 'So sánh mua thẳng, trả góp và thuê?'] },
    { key: 'commission', label: 'hoa hồng & thu nhập HP', re: /hoa hong|\bbsc\b|\bcmf\b|\bpi\b|thuong|thu nhap|\bluong\b|\brds\b|thu hoi|key in|net sales/, topics: ['T05'], tableRe: /hoa hong|thuong/,
      suggest: ['Hoa hồng BSC thuê máy lọc nước tính thế nào?', 'Thưởng PI được tính ra sao?', 'Khách hủy sớm thì hoa hồng bị thu hồi thế nào?'] },
    { key: 'ccp', label: 'hồ sơ tín dụng CCP', re: /\bccp\b|ho so|tin dung|the tin dung|\bcccd\b|duyet|\brfd\b|giay to|nuoc ngoai|uy quyen|do tuoi/, topics: ['T07'], tableRe: /ccp|ho so/,
      suggest: ['Hồ sơ CCP khách cá nhân cần những gì?', 'Thẻ tín dụng nào không được chấp nhận?', 'Thuê cho bố mẹ thì hồ sơ thế nào?'] },
    { key: 'compliance', label: 'quy chế tuân thủ', re: /tuan thu|vi pham|ky luat|bi phat|cam ky|don ao|dung ten ho|gia mao|tang thang/, topics: ['T07'], tableRe: /vi pham/,
      suggest: ['Những hành vi nào là vi phạm nghiêm trọng?', 'Tự tặng tháng miễn phí cho khách có bị xử lý không?', 'Quy trình xác minh vi phạm gồm mấy bước?'] },
    { key: 'warranty', label: 'bảo hành & sửa chữa', re: /bao hanh|loi may|\bhong\b|sua chua|doi tra|doi may|doi san pham/, topics: [], kinds: ['doc'],
      suggest: ['Máy được bảo hành bao lâu?', 'Trường hợp nào không được bảo hành?', 'Phí tháo lắp lại khi khách chuyển nhà?'] },
    { key: 'service', label: 'Heart Service & Cody', re: /heart service|\bcody\b|bao duong|ve sinh|hi care|hicare|dinh ky|2 thang/, topics: ['T01'],
      suggest: ['Heart Service gồm những bước nào?', 'Khu vực nào có Heart Service?', 'Khách hoãn lịch Cody nhiều lần thì sao?'] },
    { key: 'filter', label: 'lõi lọc & màng lọc', re: /loi loc|mang loc|thay loi|thay mang|filter|hepa|\bro\b|chu ky/, topics: ['T02', 'T03'], tableRe: /loi loc|mang loc/,
      suggest: ['Chu kỳ thay lõi {p}?', 'Giá lõi lọc {p} bao nhiêu?', 'Màng RO lọc được những gì?'] },
    { key: 'spec', label: 'thông số & tính năng', re: /dung tich|cong suat|kich thuoc|dien tich|thong so|bao nhieu lit|\bm2\b|do on|tieu thu dien|tinh nang|nang bao nhieu|nuoc nong|nuoc lanh/, topics: ['T02', 'T03'], kinds: ['doc', 'row'],
      suggest: ['Thông số kỹ thuật {p}?', '{p} phù hợp với gia đình/diện tích nào?', 'Điểm nổi bật của {p} khi tư vấn?'] },
    { key: 'compare', label: 'so sánh & chọn máy', re: /so sanh|khac nhau|nen chon|chon may|loai nao|phu hop|nen tu van|hay hon/, topics: ['T02', 'T03', 'T06'],
      suggest: ['Gia đình 4 người nên chọn máy lọc nước nào?', 'Phòng 50 m² nên dùng máy lọc không khí nào?', 'Nên tư vấn thuê hay trả góp?'] },
    { key: 'objection', label: 'xử lý từ chối', re: /tu choi|\bche\b|dat qua|suy nghi them|doi thu|hang khac|kangaroo|karofi|xiaomi|khong can|dun soi|dang dung|da co may/, topics: ['T04', 'T08'],
      suggest: ['Khách chê giá thuê cao thì nói thế nào?', 'Khách nói đun sôi là đủ thì xử lý sao?', 'Khách so sánh với hãng giá rẻ thì trả lời thế nào?'] },
    { key: 'sales', label: 'kỹ năng bán hàng', re: /ky nang|chot|\bspin\b|\blace\b|tam ly|tiep can|dat cau hoi|lang nghe|\bdisc\b|referral|gioi thieu khach|cham soc khach|follow/, topics: ['T04', 'T08'],
      suggest: ['Kỹ thuật SPIN áp dụng thế nào?', 'Cách xin khách giới thiệu (Referral) tự nhiên?', 'Các kỹ thuật chốt sale hiệu quả?'] },
    { key: 'team', label: 'tuyển dụng & đội nhóm CTV', re: /\bctv\b|doi nhom|tuyen dung|\btuyen\b|onboarding|truong nhom|dong luc|cong tac vien/, topics: ['T09'],
      suggest: ['Tìm nguồn CTV ở đâu?', 'Lộ trình 7 ngày cho CTV mới gồm gì?', 'Quản lý đội nhóm theo 20-60-20 thế nào?'] },
    { key: 'digital', label: 'kênh Digital & nội dung', re: /facebook|\bzalo\b|tiktok|quang cao|\bads\b|noi dung|content|bai dang|livestream|digital|hook/, topics: ['T10'],
      suggest: ['Viết bài bán hàng trên Facebook thế nào?', 'Chạy quảng cáo Zalo/Facebook tối ưu chi phí?', 'Lịch đăng bài 7 ngày gồm gì?'] },
    { key: 'contact', label: 'liên hệ & hotline', re: /hotline|tong dai|lien he|so dien thoai|\bemail\b|zalo oa|1800/, topics: [], kinds: ['doc', 'row'], tableRe: /danh ba/,
      suggest: ['Hotline CSKH Coway Vina là số nào?', 'Email chăm sóc khách hàng?', 'Giờ làm việc tổng đài?'] },
    { key: 'location', label: 'showroom & khu vực', re: /showroom|cua hang|dia chi|van phong|chi nhanh|khu vuc|tinh nao|o dau|trung tam/, topics: ['T01'], kinds: ['doc', 'row'], tableRe: /danh ba|showroom/,
      suggest: ['Showroom Coway ở Hà Nội và TP.HCM ở đâu?', 'Khu vực nào được giao và lắp đặt miễn phí?', 'Trung tâm dịch vụ bảo hành ở đâu?'] },
    { key: 'payment', label: 'thanh toán', re: /thanh toan|chuyen khoan|ecollect|\bepay\b|tai khoan|\bcod\b|tra tien|dong tien/, topics: ['T06'],
      suggest: ['Khách tra cứu và thanh toán phí thuê ở đâu?', 'Số tài khoản Coway Vina để chuyển khoản?', 'Cách thu phí thuê mới từ 01/08/2026?'] },
    { key: 'cancel', label: 'hủy hợp đồng', re: /\bhuy\b|cham dut|thanh ly|tra may|ngung thue|ket thuc hop dong/, topics: ['T06'],
      suggest: ['Phí hủy hợp đồng thuê trước hạn?', 'Trả góp có được hủy trả máy không?', 'Hết hợp đồng có được thuê tiếp máy khác không?'] },
    { key: 'brand', label: 'thương hiệu Coway', re: /coway|thuong hieu|uy tin|lich su|chung nhan|\bwqa\b|\bnsf\b|giai thuong|han quoc|so 1/, topics: ['T01'],
      suggest: ['Giới thiệu uy tín Coway với khách thế nào?', 'Coway có những chứng nhận nào?', 'Coway Vina thành lập khi nào?'] },
    { key: 'air', label: 'không khí & sức khỏe', re: /bui min|\bpm2|\bpm 2|\bpm10|o nhiem|khong khi|di ung|hen suyen|mui hoi|khoi/, topics: ['T03'],
      suggest: ['Bụi mịn PM2.5 ảnh hưởng sức khỏe thế nào?', 'Máy lọc không khí nào cho phòng ngủ?', 'Green HEPA khác HEPA thường thế nào?'] },
    { key: 'water', label: 'nước sạch & sức khỏe', re: /nuoc may|\bclo\b|asen|\btds\b|nuoc dun soi|binh 20|nuoc binh|nuoc gieng|canxi|khoang chat/, topics: ['T02'],
      suggest: ['Uống nước đun sôi có đủ an toàn không?', 'Chỉ số TDS thấp có tốt không?', 'Nước RO có mất khoáng chất không?'] },
    { key: 'delivery', label: 'giao hàng & lắp đặt', re: /giao hang|lap dat|ap luc nuoc|bom tang ap|chuyen nha|di doi/, topics: ['T06'], kinds: ['doc'],
      suggest: ['Khu vực nào được giao lắp miễn phí?', 'Áp lực nước yếu có lắp được không?', 'Khách chuyển nhà thì phí tháo lắp thế nào?'] }
  ];

  var PRODUCT_INTENTS = { price: 1, rental: 1, installment: 1, outright: 1, filter: 1, spec: 1, compare: 1, cancel: 1 };

  var CUSTOMER = [
    { key: 'b2b', label: 'khách doanh nghiệp', re: /doanh nghiep|cong ty|van phong|\bb2b\b|truong hoc|mam non|benh vien|khach san|co quan/ },
    { key: 'foreign', label: 'khách nước ngoài', re: /nuoc ngoai|han quoc|ho chieu|tam tru/ },
    { key: 'family', label: 'thuê cho người thân', re: /bo me|vo chong|nguoi than|con cai|thue cho/ },
    { key: 'mom', label: 'gia đình có con nhỏ', re: /me bim|con nho|em be|tre so sinh|bim sua/ }
  ];

  var QTYPE = [
    { key: 'howmuch', label: 'con số cụ thể', re: /bao nhieu|may thang|may nam|bao lau|gia nhieu/ },
    { key: 'yesno', label: 'có/không', re: /co duoc|duoc khong|co phai|khong a|duoc ko|co ko|co can/ },
    { key: 'how', label: 'cách làm', re: /the nao|nhu the nao|lam sao|cach nao|\bcach\b|quy trinh|thu tuc/ },
    { key: 'why', label: 'lý do', re: /tai sao|vi sao|ly do/ },
    { key: 'what', label: 'khái niệm', re: /la gi|nghia la|gom nhung gi|bao gom/ }
  ];

  /* ---------------------------------------------------------------
   * 3. PHÂN TÍCH CÂU HỎI
   * ------------------------------------------------------------- */
  /**
   * analyze(question, prev) -> { text, prepped, intents, products, customers,
   *   qtype, followUp, understanding }
   */
  E.analyze = function (question, prev) {
    var p = E.prep(question);
    var padded = ' ' + p + ' ';
    var products = E.PRODUCTS.filter(function (pr) {
      return pr.alias.some(function (a) { return padded.indexOf(' ' + a + ' ') >= 0; });
    });
    var phrases = [];
    var intents = E.INTENTS.map(function (it) {
      var m = p.match(new RegExp(it.re.source, 'g'));
      if (m) m.forEach(function (x) { if (x.trim().length > 3 && phrases.indexOf(x.trim()) < 0) phrases.push(x.trim()); });
      return { it: it, n: m ? m.length : 0 };
    }).filter(function (x) { return x.n; }).sort(function (a, b) { return b.n - a.n; }).map(function (x) { return x.it; });
    var customers = CUSTOMER.filter(function (c) { return c.re.test(p); });
    var qtype = (QTYPE.filter(function (q) { return q.re.test(p); })[0] || {}).key || 'general';
    var words = p.split(' ').filter(Boolean).length;

    // Câu hỏi nối tiếp: "còn Storm thì sao?", "máy đó giá bao nhiêu?"
    var followUp = false;
    if (prev) {
      // Chỉ nối ngữ cảnh khi câu có từ chỉ định ("còn...", "máy đó") hoặc là câu ngắn hỏi tiếp về sản phẩm
      var refers = /\b(con|thi sao|may do|cai do|no|dong do|loai do|vay con|the con|may nay|cai nay)\b/.test(p);
      var productAsk = intents.length && intents.every(function (it) { return PRODUCT_INTENTS[it.key]; }) && words <= 8;
      if (!products.length && prev.products && prev.products.length && (refers || productAsk)) { products = prev.products.slice(); followUp = true; }
      if (!intents.length && prev.intents && prev.intents.length && refers && (products.length || words <= 5)) { intents = prev.intents.slice(0, 1); followUp = true; }
    }
    var productType = products.length ? products[0].type : (/khong khi|loc khi|bui/.test(p) ? 'air' : (/loc nuoc|nuoc/.test(p) ? 'water' : ''));

    return {
      text: question,
      prepped: p,
      intents: intents.slice(0, 3),
      phrases: phrases,
      products: products.slice(0, 3),
      productType: productType,
      customers: customers,
      qtype: qtype,
      followUp: followUp,
      words: words,
      understanding: E.describe(intents, products, customers, qtype)
    };
  };

  /** Diễn đạt lại nhu cầu của người hỏi */
  E.describe = function (intents, products, customers, qtype) {
    var parts = [];
    var what = intents.length ? intents.slice(0, 2).map(function (i) { return i.label; }).join(' và ') : 'thông tin';
    var prodTxt = products.length ? ' của ' + products.map(function (p) { return p.name + ' (' + p.code + ')'; }).join(', ') : '';
    var custTxt = customers.length ? ' cho ' + customers.map(function (c) { return c.label; }).join(', ') : '';
    var lead = { howmuch: 'Bạn cần con số cụ thể về ', yesno: 'Bạn muốn xác nhận có/không về ', how: 'Bạn cần cách làm / quy trình về ', why: 'Bạn muốn hiểu lý do liên quan đến ', what: 'Bạn muốn biết khái niệm / nội dung của ' }[qtype] || 'Bạn đang hỏi về ';
    parts.push(lead + what + prodTxt + custTxt + '.');
    return parts.join(' ');
  };

  /* ---------------------------------------------------------------
   * 4. CHỈ MỤC TÌM KIẾM
   * ------------------------------------------------------------- */
  var IDX = null;

  function addFieldTerms(map, text, weight) {
    E.terms(E.prep(text)).forEach(function (t) { map[t] = (map[t] || 0) + weight; });
  }

  /**
   * build({faq, kb}) — dựng chỉ mục từ dữ liệu FAQ, tri thức và bảng tra cứu
   */
  E.build = function (faqData, kbData) {
    var docs = [];
    var topicName = {};
    ((faqData && faqData.topics) || []).forEach(function (t) { topicName[t.id] = t.name; });

    ((faqData && faqData.items) || []).forEach(function (it) {
      if (it.active === false) return;
      docs.push({ kind: 'faq', id: it.id, ref: it, title: it.q, topic: it.topic, text: it.a,
        fields: [[it.q, 3], [it.part, 0.6], [it.a, 1], [it.tip, 0.4], [topicName[it.topic] || '', 0.4]] });
    });
    ((kbData && kbData.docs) || []).forEach(function (d) {
      if (d.active === false) return;
      docs.push({ kind: 'doc', id: d.id, ref: d, title: d.title, text: d.text, fields: [[d.title, 2.5], [d.text, 1]] });
    });
    ((kbData && kbData.tables) || []).forEach(function (sec) {
      (sec.tables || []).forEach(function (tb, ti) {
        (tb.rows || []).forEach(function (row, ri) {
          var pairs = row.map(function (v, i) { return (tb.header[i] ? tb.header[i] + ': ' : '') + v; }).filter(function (x) { return x.replace(/^[^:]*:\s*/, ''); });
          var text = pairs.join(' · ');
          var head = row.filter(function (v) { return v && !/^\d{1,2}$/.test(v); }).slice(0, 2).join(' · ');
          docs.push({ kind: 'row', id: sec.id + '-' + (ti + 1) + '-' + (ri + 1), ref: { section: sec, table: tb, row: row }, title: head + ' — ' + tb.title,
            tableKey: E.prep(tb.title + ' ' + sec.title), text: text, fields: [[head, 2], [tb.title, 0.8], [text, 1]] });
        });
      });
    });

    var df = {};
    var totalLen = 0;
    docs.forEach(function (d) {
      var tf = {};
      d.fields.forEach(function (f) { if (f[0]) addFieldTerms(tf, f[0], f[1]); });
      d.tf = tf;
      d.len = 0;
      for (var t in tf) { d.len += tf[t]; df[t] = (df[t] || 0) + 1; }
      totalLen += d.len;
      d.flat = ' ' + E.prep(d.title + ' ' + d.text) + ' ';
      delete d.fields;
    });
    var N = docs.length || 1;
    var idf = {};
    for (var t in df) idf[t] = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
    var post = {};
    docs.forEach(function (d, i) { for (var t in d.tf) (post[t] = post[t] || []).push(i); });
    IDX = { docs: docs, idf: idf, post: post, avgLen: totalLen / N, N: N };
    return IDX;
  };

  E.ready = function () { return !!IDX; };

  /* ---------------------------------------------------------------
   * 5. TÌM KIẾM & XẾP HẠNG
   * ------------------------------------------------------------- */
  function expandQuery(analysis) {
    var q = {};
    E.terms(analysis.prepped).forEach(function (t) { q[t] = Math.max(q[t] || 0, 1); });
    var padded = ' ' + analysis.prepped + ' ';
    SYN.forEach(function (group) {
      if (group.some(function (g) { return padded.indexOf(' ' + g + ' ') >= 0; })) {
        group.forEach(function (g) { E.terms(g).forEach(function (t) { if (!q[t]) q[t] = 0.45; }); });
      }
    });
    analysis.products.forEach(function (p) {
      E.terms(E.prep(p.name + ' ' + p.code)).forEach(function (t) { q[t] = Math.max(q[t] || 0, 1.2); });
    });
    return q;
  }

  /**
   * search(analysis, opts) -> [{doc, score, coverage}]
   * opts: { kinds: ['faq','doc','row'], topic, limit }
   */
  E.search = function (analysis, opts) {
    if (!IDX) return [];
    opts = opts || {};
    var q = expandQuery(analysis);
    var k1 = 1.2, b = 0.72;
    var scores = {};
    var hitTerms = {};
    Object.keys(q).forEach(function (t) {
      var plist = IDX.post[t];
      if (!plist) return;
      var w = q[t] * IDX.idf[t] * (t.indexOf('_') > 0 ? 1.35 : 1);
      plist.forEach(function (i) {
        var d = IDX.docs[i];
        if (opts.kinds && opts.kinds.indexOf(d.kind) < 0) return;
        if (opts.topic && d.topic !== opts.topic) return;
        var tf = d.tf[t];
        var s = w * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d.len / IDX.avgLen));
        scores[i] = (scores[i] || 0) + s;
        if (q[t] >= 1 && t.indexOf('_') < 0) (hitTerms[i] = hitTerms[i] || {})[t] = 1;
      });
    });
    var baseTerms = Object.keys(q).filter(function (t) { return q[t] >= 1 && t.indexOf('_') < 0; });
    var intentTopics = {};
    var preferKinds = {};
    analysis.intents.forEach(function (it, n) {
      (it.topics || []).forEach(function (tp) { intentTopics[tp] = Math.max(intentTopics[tp] || 0, n === 0 ? 1.35 : 1.15); });
      (it.kinds || []).forEach(function (k) { preferKinds[k] = 1.25; });
    });
    var out = [];
    for (var i in scores) {
      var d = IDX.docs[i];
      var s = scores[i];
      if (analysis.products.length) {
        var mention = analysis.products.some(function (p) { return p.alias.some(function (a) { return d.flat.indexOf(' ' + a + ' ') >= 0; }); });
        s *= analysis.followUp ? (mention ? 1.3 : 0.95) : (mention ? 1.7 : 0.75);
      }
      if (d.kind === 'faq' && intentTopics[d.topic]) s *= intentTopics[d.topic];
      if (preferKinds[d.kind]) s *= preferKinds[d.kind];
      if (d.kind === 'row' && analysis.intents.some(function (it) { return it.tableRe && it.tableRe.test(d.tableKey); })) s *= 1.6;
      // Tiêu đề chứa đúng cụm nghiệp vụ người hỏi dùng (VD: "bảo hành", "hoa hồng") -> ưu tiên
      if ((analysis.phrases || []).some(function (ph) { return (' ' + E.prep(d.title) + ' ').indexOf(' ' + ph + ' ') >= 0; })) s *= d.kind === 'faq' ? 1.15 : 1.5;
      if (d.kind === 'faq' && d.ref.prio && /bat buoc/.test(E.norm(d.ref.prio))) s *= 1.06;
      if (d.kind === 'doc' && d.ref.type === 'webcrawl') s *= 0.9;
      var cov = baseTerms.length ? Object.keys(hitTerms[i] || {}).length / baseTerms.length : 0;
      out.push({ doc: d, score: s * (0.6 + 0.4 * cov), coverage: cov });
    }
    out.sort(function (a, b2) { return b2.score - a.score; });
    return out.slice(0, opts.limit || 20);
  };

  /** Tìm nhanh cho ô tra cứu FAQ: khớp cụm từ trước, sau đó BM25 */
  E.searchFaq = function (query, filter) {
    var a = E.analyze(query);
    var hits = E.search(a, { kinds: ['faq'], limit: 600 });
    if (filter) hits = hits.filter(function (h) { return filter(h.doc.ref); });
    // Bỏ kết quả khớp quá lỏng (VD "cầu" trùng "câu" khi gõ không dấu)
    var base = E.terms(a.prepped).filter(function (t) { return t.indexOf('_') < 0; }).length;
    if (base >= 1) {
      // Tra cứu chỉ giữ câu có chứa từ người dùng gõ (từ đồng nghĩa chỉ dùng để xếp hạng)
      var own = hits.filter(function (h) { return h.coverage > 0; });
      if (own.length >= 3) hits = own;
    }
    if (base >= 2) {
      var need = base >= 3 ? 0.6 : 0.5;
      var strict = hits.filter(function (h) { return h.coverage >= need; });
      if (strict.length >= 3) hits = strict;
    }
    // Ưu tiên câu chứa đủ các cụm 2 âm tiết người dùng gõ ("hoa hồng", "thẻ tín dụng", "bảo hành")
    var bigrams = E.terms(a.prepped).filter(function (t) { return t.indexOf('_') > 0; });
    if (bigrams.length) {
      var needBg = Math.max(1, Math.round(bigrams.length * 0.6));
      var phrase = hits.filter(function (h) { return bigrams.filter(function (bg) { return h.doc.tf[bg]; }).length >= needBg; });
      if (phrase.length >= 3) hits = phrase;
    }
    var phrase = a.prepped;
    if (phrase.length > 3) {
      hits.forEach(function (h) { if ((' ' + E.prep(h.doc.ref.q) + ' ').indexOf(' ' + phrase + ' ') >= 0) h.score *= 2; });
      hits.sort(function (x, y) { return y.score - x.score; });
    }
    return hits.map(function (h) { return h.doc.ref; });
  };

  /* ---------------------------------------------------------------
   * 6. TRÍCH CÂU & SOẠN TRẢ LỜI (CHẾ ĐỘ KHÔNG DÙNG AI)
   * ------------------------------------------------------------- */
  /** Tách câu: chỉ ngắt khi dấu câu đứng trước khoảng trắng/xuống dòng (giữ nguyên số 13.600.000, 1.0 M) */
  function sentences(text) {
    var t = String(text || '');
    var out = [];
    var buf = '';
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i);
      if (ch === '\n') { if (buf.trim()) out.push(buf.trim()); buf = ''; continue; }
      buf += ch;
      if ((ch === '.' || ch === '!' || ch === '?' || ch === ';') && (i + 1 >= t.length || /\s/.test(t.charAt(i + 1)))) {
        if (buf.trim()) out.push(buf.trim());
        buf = '';
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out.filter(function (s) { return s.length > 2; });
  }
  E.sentences = sentences;

  /** Chọn các câu sát nhất với câu hỏi trong một đoạn tri thức */
  E.bestSentences = function (text, analysis, max) {
    var q = expandQuery(analysis);
    var list = sentences(text).map(function (s, i) {
      var ts = E.terms(E.prep(s));
      var sc = 0;
      ts.forEach(function (t) { if (q[t]) sc += q[t] * (IDX && IDX.idf[t] ? IDX.idf[t] : 1); });
      var ps = ' ' + E.prep(s) + ' ';
      analysis.products.forEach(function (p) { if (p.alias.some(function (a) { return ps.indexOf(' ' + a + ' ') >= 0; })) sc += 4; });
      return { s: s, i: i, sc: sc };
    });
    var picked = list.slice().sort(function (a, b) { return b.sc - a.sc; }).filter(function (x) { return x.sc > 0; }).slice(0, max || 3);
    if (!picked.length) picked = list.slice(0, max || 2);
    return picked.sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.s; });
  };

  /** Rút gọn câu trả lời FAQ ở mức "vừa đủ" */
  E.shorten = function (text, maxChars) {
    var ss = sentences(text);
    var out = '';
    for (var i = 0; i < ss.length; i++) {
      if (out && (out + ' ' + ss[i]).length > maxChars) break;
      out += (out ? ' ' : '') + ss[i];
    }
    return { text: out || String(text).slice(0, maxChars), cut: out.length < String(text).trim().length - 3 };
  };

  function fill(tpl, analysis) {
    if (tpl.indexOf('{p}') < 0) return tpl;
    if (analysis.products.length) return tpl.replace(/\{p\}/g, analysis.products[0].name);
    var def = analysis.productType === 'air' ? 'Classic' : 'Neo Plus';
    return tpl.replace(/\{p\}/g, def);
  }

  /** Câu hỏi gợi ý dựa trên từ ngữ của HP */
  E.suggestions = function (analysis, hits, max) {
    var out = [];
    var seen = {};
    var asked = E.prep(analysis.text);
    function push(s) {
      var k = E.prep(s);
      if (!s || seen[k] || k === asked) return;
      seen[k] = 1;
      out.push(s);
    }
    (analysis.intents[0] ? analysis.intents[0].suggest : []).slice(0, 2).forEach(function (t) { push(fill(t, analysis)); });
    (hits || []).filter(function (h) { return h.doc.kind === 'faq'; }).slice(1, 6).forEach(function (h) { push(h.doc.ref.q); });
    (analysis.intents[1] ? analysis.intents[1].suggest : []).slice(0, 1).forEach(function (t) { push(fill(t, analysis)); });
    if (!analysis.intents.length) {
      ['Giá thuê Neo Plus bao nhiêu?', 'Hồ sơ CCP khách cá nhân cần gì?', 'Hoa hồng BSC tính thế nào?'].forEach(push);
    }
    return out.slice(0, max || 4);
  };

  /** Nhãn & liên kết nguồn */
  E.sourceOf = function (d) {
    if (d.kind === 'faq') return { id: d.id, label: 'FAQ ' + d.ref.code + (d.ref.slide ? ' · ' + d.ref.slide : ''), url: '', kind: 'faq' };
    if (d.kind === 'doc') return { id: d.id, label: d.ref.type === 'internal' ? d.ref.source : 'cowayvina.com.vn', url: d.ref.url || '', kind: d.ref.type, title: d.ref.title };
    return { id: d.id, label: 'Bảng tra cứu: ' + d.ref.table.title.replace(/^[A-Z]\.\s*/, ''), url: '', kind: 'row' };
  };

  /**
   * answerLocal(question, prev) — trả lời bằng tìm kiếm thông minh
   * Trả về { analysis, understanding, blocks, tip, sources, suggestions, confidence, clarify }
   */
  E.answerLocal = function (question, prev, opts) {
    opts = opts || {};
    var analysis = E.analyze(question, prev);
    var hits = E.search(analysis, { limit: 12 });
    var top = hits[0];
    var res = { mode: 'local', analysis: analysis, understanding: analysis.understanding, blocks: [], tip: '', sources: [], suggestions: [], confidence: 0, clarify: false, contexts: E.contexts(hits) };
    if (!top || (top.coverage < 0.34 && top.score < 6) || (analysis.words <= 2 && !analysis.products.length && !analysis.intents.length)) {
      res.clarify = true;
      res.understanding = analysis.intents.length || analysis.products.length ? analysis.understanding : 'Mình chưa chắc bạn đang cần thông tin gì.';
      res.blocks.push({ type: 'text', text: 'Bạn mô tả thêm một chút giúp mình nhé (ví dụ: dòng máy, khách cá nhân hay doanh nghiệp, đang hỏi giá, hồ sơ hay chính sách). Có phải bạn muốn hỏi:' });
      res.suggestions = E.suggestions(analysis, hits, 5);
      res.confidence = top ? Math.min(0.3, top.coverage) : 0;
      return res;
    }
    res.confidence = Math.min(1, 0.35 + top.coverage * 0.65);

    var maxChars = opts.compact ? 330 : 520;
    var firstFaq = hits.filter(function (h) { return h.doc.kind === 'faq'; })[0];
    var firstDoc = hits.filter(function (h) { return h.doc.kind === 'doc'; })[0];
    var rows = hits.filter(function (h) { return h.doc.kind === 'row' && h.score >= top.score * 0.55; }).slice(0, 2);

    // Ưu tiên nguồn chính thức (website) cho câu hỏi giá/thông số/bảo hành/liên hệ
    var factual = analysis.intents.length && ['price', 'spec', 'warranty', 'contact', 'location', 'payment', 'delivery'].indexOf(analysis.intents[0].key) >= 0;
    var primary = top;
    if (factual && firstDoc && firstDoc.score >= top.score * 0.4) primary = firstDoc;
    var firstRow = hits.filter(function (h) { return h.doc.kind === 'row'; })[0];
    if (analysis.intents.length && analysis.intents[0].key === 'price' && analysis.products.length && firstRow && analysis.intents[0].tableRe.test(firstRow.doc.tableKey) && firstRow.score >= top.score * 0.5) primary = firstRow;
    if (!factual && firstFaq && firstFaq.score >= top.score * 0.7) primary = firstFaq;

    var used = [];
    if (primary.doc.kind === 'faq') {
      var sh = E.shorten(primary.doc.ref.a, maxChars);
      res.blocks.push({ type: 'text', text: sh.text, more: sh.cut ? primary.doc.ref.a : '' });
      if (primary.doc.ref.tip) res.tip = E.shorten(primary.doc.ref.tip, 260).text;
      res.blocks.unshift({ type: 'qref', text: primary.doc.ref.q });
    } else if (primary.doc.kind === 'doc') {
      res.blocks.push({ type: 'text', text: E.bestSentences(primary.doc.text, analysis, opts.compact ? 2 : 3).join(' ') });
      res.blocks.unshift({ type: 'qref', text: primary.doc.title });
    } else {
      res.blocks.push({ type: 'facts', title: primary.doc.ref.table.title, header: primary.doc.ref.table.header, row: primary.doc.ref.row });
    }
    used.push(primary);

    // Bổ sung dữ kiện chính thức / bảng tra cứu nếu liên quan
    if (firstDoc && primary !== firstDoc && firstDoc.score >= top.score * 0.65 && !opts.compact) {
      res.blocks.push({ type: 'note', label: firstDoc.doc.ref.type === 'internal' ? 'Tài liệu nội bộ' : 'Theo website chính thức', text: E.bestSentences(firstDoc.doc.text, analysis, 2).join(' ') });
      used.push(firstDoc);
    }
    rows.forEach(function (r) {
      if (r === primary || (opts.compact && used.length > 1)) return;
      res.blocks.push({ type: 'facts', title: r.doc.ref.table.title, header: r.doc.ref.table.header, row: r.doc.ref.row });
      used.push(r);
    });

    var seenSrc = {};
    res.sources = used.map(function (h) { return E.sourceOf(h.doc); }).filter(function (sr) { if (seenSrc[sr.label]) return false; seenSrc[sr.label] = 1; return true; });
    res.suggestions = E.suggestions(analysis, hits, opts.compact ? 3 : 4);
    if (res.confidence < 0.55) res.blocks.push({ type: 'warn', text: 'Thông tin có thể chưa khớp hoàn toàn câu hỏi. Hãy chọn một câu gợi ý bên dưới hoặc hỏi lại cụ thể hơn.' });
    return res;
  };

  /** Đóng gói ngữ cảnh gửi AI (tối đa 8 đoạn, mỗi đoạn ≤ 900 ký tự) */
  E.contexts = function (hits, n) {
    return (hits || []).slice(0, n || 8).map(function (h) {
      var d = h.doc;
      var text = d.kind === 'faq'
        ? ('Hỏi: ' + d.ref.q + '\nĐáp: ' + d.ref.a + (d.ref.tip ? '\nMẹo: ' + d.ref.tip : ''))
        : d.text;
      return {
        id: d.id,
        kind: d.kind === 'doc' ? (d.ref.type === 'internal' ? 'internal' : 'website') : d.kind,
        title: d.title,
        text: String(text).slice(0, 900),
        url: d.kind === 'doc' ? (d.ref.url || '') : '',
        source: E.sourceOf(d).label
      };
    });
  };

  root.FaqEngine = E;
})(typeof window !== 'undefined' ? window : this);
