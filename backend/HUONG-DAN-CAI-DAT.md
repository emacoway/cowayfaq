# Hướng dẫn cài máy chủ Google Apps Script (khoảng 10–15 phút)

Máy chủ giúp website:

- Bật **AI Gemini** cho Trợ lý. Khóa AI được giấu trên máy chủ, không lộ ra website.
- **Cập nhật FAQ tức thì**: Admin sửa xong là HP thấy ngay, không cần tải file lên GitHub.
- **Đọc lại website cowayvina.com.vn**: bấm nút trong Admin, hoặc để máy tự chạy hằng tuần.
- **Đăng nhập Admin** được kiểm tra trên máy chủ, có **mã truy cập** cho HP và **nhật ký câu hỏi** của HP.

---

## Bước 1 — Tạo Google Sheet & dán mã

1. Vào <https://sheets.new>, đặt tên file, ví dụ **Coway FAQ Data**.
2. Menu **Tiện ích mở rộng → Apps Script**.
3. Xóa hết mã mẫu trong `Code.gs`, dán **toàn bộ** nội dung file `backend/Code.gs`, rồi bấm 💾 **Lưu**.

## Bước 2 — Khởi tạo

1. Ở thanh trên cùng chọn hàm **`setup`**, bấm **▶ Chạy**.
2. Google sẽ hỏi cấp quyền: **Xem xét quyền** → chọn tài khoản → **Nâng cao** → **Đi tới … (không an toàn)** → **Cho phép**. Đây là script của chính bạn nên an toàn.
3. Kiểm tra trong Sheet: đã có các trang tính FAQ, KB, TABLES, SETTINGS, ADMINS, CHAT_LOG.

## Bước 3 — Triển khai thành Web App

1. Bấm **Triển khai → Tùy chọn triển khai mới**, chọn loại ⚙ **Ứng dụng web**.
2. Điền:
   - **Thực thi với tư cách:** *Tôi*
   - **Người có quyền truy cập:** *Bất kỳ ai*
3. Bấm **Triển khai**, rồi **copy URL Ứng dụng web** (có dạng `https://script.google.com/macros/s/…/exec`).

## Bước 4 — Nối website với máy chủ

1. Mở file `js/config.js` trên GitHub (biểu tượng ✏️ để sửa).
2. Dán URL vào dòng `GAS_API_URL: 'https://script.google.com/macros/s/…/exec',`.
3. Bấm **Commit changes**.

## Bước 5 — Nạp dữ liệu & bật AI (trong trang Quản trị)

1. Mở `https://<tài-khoản>.github.io/cowayfaq/admin.html` và đăng nhập **admin / Coway@2026**.
2. Tab **Tổng quan** → bấm **Khởi tạo từ dữ liệu đóng gói**. Thao tác này đưa 1.390 câu FAQ, tri thức website và bảng tra cứu lên Google Sheet.
3. Lấy khóa AI miễn phí tại <https://aistudio.google.com/apikey> (bấm **Create API key**).
4. Tab **Cài đặt AI**:
   - Dán khóa vào ô **Gemini API Key**.
   - Bấm **Lấy danh sách** để chọn model (mặc định `gemini-flash-latest`).
   - Bấm **Lưu cài đặt**, rồi **Kiểm tra AI**.
5. Tab **Tổng quan** → bấm **⟳ Cập nhật thông tin từ cowayvina.com.vn** (mất 1–3 phút).
6. Tab **Tài khoản** → **đổi mật khẩu ngay**.

## Bước 6 (tùy chọn) — Tự cập nhật website mỗi tuần

Trong Apps Script, chọn hàm **`installWeeklyCrawl`** rồi bấm **▶ Chạy**. Máy sẽ tự đọc cowayvina.com.vn vào 6h sáng thứ Hai hằng tuần.

---

## Lưu ý quan trọng

- **Mỗi lần sửa `Code.gs`** phải triển khai lại thì thay đổi mới có hiệu lực: **Triển khai → Quản lý triển khai → ✏️ → Phiên bản: Phiên bản mới → Triển khai**. URL giữ nguyên.
- **Bảo mật khóa AI:** khóa lưu trong *Cài đặt dự án → Thuộc tính tập lệnh* (`GEMINI_API_KEY`), không nằm trong Sheet hay mã website. Có thể đặt khóa trực tiếp bằng hàm `setGeminiKeyManually` (sửa chuỗi trong hàm rồi chạy).
- **Giới hạn chi phí / lạm dụng:** tab Cài đặt AI có *giới hạn lượt AI mỗi ngày* (mặc định 1.500) và *mỗi HP mỗi giờ* (mặc định 40). Khi hết lượt, Trợ lý tự chuyển sang tìm kiếm thông minh.
- **Dữ liệu nội bộ:** muốn giữ kín nội dung hoa hồng, CCP…
  1. Khởi tạo dữ liệu lên Sheet trước (Bước 5.2).
  2. Xóa 2 file `data/faq-data.js` và `data/kb-data.js` khỏi kho GitHub.
  3. Trong `js/config.js` đặt `USE_BUNDLED_DATA: false`.
  4. Đặt **Mã truy cập** trong tab Cài đặt AI. HP nhập mã 1 lần trên mỗi máy.
- **Thêm Admin khác:** thêm dòng vào trang tính ADMINS:
  - `username` = tên đăng nhập viết thường;
  - `hash` = SHA-256 của chuỗi `tên::mật khẩu` (tạo nhanh ở tab Tài khoản khi chạy chế độ cục bộ);
  - `role` = `admin`.
- **Nhật ký câu hỏi:** tab **Câu hỏi của HP** liệt kê các câu HP đã hỏi. Câu nào *Không nguồn* thì nên bổ sung vào FAQ (bấm **Tạo FAQ**).
