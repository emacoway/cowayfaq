# Coway FAQ & Trợ lý AI — Hỗ trợ thông tin cho Health Planner Coway Vina

Website tĩnh (HTML/CSS/JS thuần, không cần build). Giao diện đồng bộ với **Coway E-Learning**, tối ưu cho cả PC và điện thoại. Gồm 2 phần:

1. **Tra cứu**
   - **Câu hỏi FAQ**: 1.390 câu, 10 chủ đề. Tìm có dấu hay không dấu, lọc theo chủ đề / nhóm / mức độ ưu tiên, tô sáng từ khóa, copy câu trả lời.
   - **Bảng tra cứu nhanh**: bảng giá 13 dòng máy, lõi lọc, hoa hồng, CCP, tuân thủ… Trên điện thoại tự chuyển thành thẻ xếp dọc.
   - **Thông tin chính thức**: tri thức tóm tắt từ cowayvina.com.vn và tài liệu đào tạo, có nguồn và ngày cập nhật.
2. **Trợ lý AI** (dạng chat)
   - Phân tích câu hỏi của HP: ý định (giá, thuê, trả góp, hoa hồng, CCP…), dòng máy, loại khách, dạng câu hỏi; nhớ ngữ cảnh câu trước ("còn Storm thì sao?").
   - Tìm trong FAQ + website chính thức, trả lời ngắn gọn kèm **nguồn**.
   - Gợi ý câu hỏi tiếp theo dựa trên từ ngữ HP dùng.
   - Khi có máy chủ Apps Script + khóa Gemini: **AI Gemini** soạn câu trả lời từ đúng các nguồn tìm được. Khi chưa có: **bộ máy tìm kiếm thông minh** chạy ngay trên trình duyệt.

## Đưa lên GitHub Pages

1. Tạo kho mới tên **`cowayfaq`** (Public).
2. **Add file → Upload files** → mở thư mục `cowayfaq` đã giải nén → chọn **tất cả bên trong** (Ctrl + A) → **kéo thả** vào trang upload (kéo thả giữ nguyên các thư mục `js`, `data`, `backend`, `templates`) → **Commit changes**.
3. **Settings → Pages** → Branch **main**, thư mục **/ (root)** → **Save**. Sau 1–3 phút, trang chạy tại `https://<tài-khoản>.github.io/cowayfaq/`.

Website chạy được ngay ở **chế độ cục bộ**: dữ liệu đóng gói sẵn, Trợ lý dùng tìm kiếm thông minh. Muốn bật AI Gemini, cập nhật FAQ trực tuyến và nút cập nhật website, hãy cài máy chủ theo **`backend/HUONG-DAN-CAI-DAT.md`**.

## Cập nhật câu hỏi (Admin)

Trang quản trị: `admin.html`. Tài khoản lần đầu: **admin / Coway@2026** (đổi ngay).

| Việc | Có máy chủ Apps Script | Chế độ cục bộ |
|---|---|---|
| Thêm / sửa / xóa câu hỏi | Lưu thẳng Google Sheet, HP thấy ngay | Lưu bản nháp → tải `data/faq-data.js` → thả đè lên GitHub |
| Nhập Excel (mẫu `templates/mau-nhap-faq.xlsx` hoặc file FAQ gốc) | Gộp / thay thế trên Sheet | Gộp / thay thế bản nháp |
| Cập nhật thông tin từ cowayvina.com.vn | Nút trong Admin + lịch hằng tuần | Sửa tay trong tab *Thông tin website* |
| AI Gemini, mã truy cập, giới hạn lượt, nhật ký câu hỏi | Có | — |

## Cấu trúc

```text
cowayfaq/
├── index.html              # Trang HP: Tra cứu + Trợ lý AI
├── admin.html              # Trang Quản trị
├── style.css               # Giao diện đồng bộ Coway E-Learning (PC + mobile)
├── js/config.js            # ⚙ Cấu hình: link Apps Script, liên kết, tài khoản cục bộ
├── js/engine.js            # Bộ máy hiểu câu hỏi & tìm kiếm tiếng Việt
├── js/core.js              # Tiện ích, gọi máy chủ, nạp dữ liệu, header/footer
├── js/app.js               # Giao diện Tra cứu & Chat
├── js/admin.js             # Giao diện Quản trị
├── data/faq-data.js        # 1.390 câu FAQ (từ file Excel)
├── data/kb-data.js         # Tri thức website + tài liệu đào tạo + bảng tra cứu nhanh
├── templates/mau-nhap-faq.xlsx
└── backend/
    ├── Code.gs             # Máy chủ Google Apps Script
    └── HUONG-DAN-CAI-DAT.md
```

## Liên kết với Coway E-Learning

Trang FAQ đã có nút **E-Learning ↗** trên menu. Để E-Learning có nút sang FAQ, sửa `common.js` của kho `cowayelearning`. Trong hàm `mountShell`, ngay sau dòng thêm mục `info`, chèn:

```js
navItems.push({ id: 'faq', label: 'FAQ & Trợ lý AI', href: 'https://ducluong1990.github.io/cowayfaq/' });
```

## Nguồn dữ liệu ban đầu

- Bộ câu hỏi QA – FAQ đã tổng hợp (1.390 câu + sheet Tra cứu & Playbook). File gốc ghi rõ đây là *phiên bản 01, có thể còn sai sót*.
- Tài liệu đào tạo HP Basic (19/11/2026); slide CCP & Quy chế tuân thủ (11/2026).
- Website cowayvina.com.vn (đọc ngày 15/12/2026): giá bán, giá thuê, Heart Service, bảo hành, giao lắp – đổi trả, thanh toán, B2B, thông số 13 dòng máy.

**Điểm cần đối chiếu:** website ghi 2 số tài khoản Techcombank khác nhau ở 2 trang (thanh toán mua hàng: 19036699546688; thanh toán phí thuê: 19036699546017). Ngoài ra, giờ làm việc hotline ở trang bảo hành khác với chân trang. Trợ lý sẽ nêu rõ nguồn và khuyên xác nhận với Call Center.
