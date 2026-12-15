/* =====================================================================
 * COWAY VINA FAQ — js/config.js
 * File cấu hình duy nhất cần chỉnh khi triển khai.
 * ===================================================================== */
window.FAQ_CONFIG = {
  // 1. DÁN LINK GOOGLE APPS SCRIPT WEB APP (.../exec) SAU KHI TRIỂN KHAI backend/Code.gs.
  //    Để trống '' => website chạy chế độ cục bộ: dùng dữ liệu trong thư mục data/,
  //    Trợ lý trả lời bằng bộ máy tìm kiếm thông minh (chưa có AI Gemini).
  GAS_API_URL: '',

  // 2. Dùng dữ liệu đóng gói sẵn (data/faq-data.js, data/kb-data.js) làm dự phòng.
  //    Nếu muốn giữ kín nội dung nội bộ (hoa hồng, CCP...), hãy xóa 2 file đó khỏi kho GitHub,
  //    đặt false và chỉ nạp dữ liệu từ Google Sheet (có thể kèm Mã truy cập).
  USE_BUNDLED_DATA: true,

  // 3. Liên kết với hệ sinh thái đào tạo
  ELEARNING_URL: 'https://ducluong1990.github.io/cowayelearning/',
  COWAY_HUB_URL: 'https://ducluong1990.github.io/cowayvinahub/',
  OFFICIAL_SITE: 'https://cowayvina.com.vn/',

  // 4. Liên hệ hỗ trợ
  HOTLINE_CSKH: '1800 556 892',
  SUPPORT_PHONE: '0966545091',
  SUPPORT_ZALO: 'https://zalo.me/0966545091',
  CREATOR_NAME: 'Nguyễn Đức Lương',
  CREATOR_EMAIL: 'luongnd@cowayvina.com.vn',

  // 5. Tài khoản Admin cho CHẾ ĐỘ CỤC BỘ (khi chưa có Apps Script).
  //    Mặc định: admin / Coway@2026 (băm SHA-256 "admin::Coway@2026"). Khi đã có Apps Script,
  //    đăng nhập được kiểm tra trên máy chủ và mật khẩu đổi trong trang Admin.
  LOCAL_ADMIN_USER: 'admin',
  LOCAL_ADMIN_HASH: 'b7daa03806e87c6f652a5b724ae0696340c697c9c81d3466815f54c637194ac0'
};
