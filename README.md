# Quiz — Ứng dụng học tập thông minh

Ứng dụng học từ vựng và thẻ ghi nhớ (Flashcards 3D, Học thích ứng, Kiểm tra, Ghép thẻ, Thiên thạch, Q-Tutor, Quiz Live, Magic Notes & Quét ảnh AI).

**Hoạt động trực tiếp trên web (GitHub Pages / Vercel / Netlify)** mà **không cần cài đặt hay chạy máy chủ** — dữ liệu được lưu tự động trên trình duyệt (`localStorage`) kèm chức năng Sao lưu/Khôi phục JSON trong phần **Cài đặt**.

---

## Cách đưa lên GitHub Pages miễn phí (chỉ mất 1 phút)

1. Tạo một repository mới trên GitHub (ví dụ: `quiz`).
2. Nhấn **Add file → Upload files**, sau đó kéo toàn bộ các tệp và thư mục trong thư mục này (`index.html`, `manifest.json`, `.nojekyll`, `css/`, `js/`) thả vào và nhấn **Commit changes**.
   *(Không cần tải `quiz.db` lên GitHub).*
3. Vào tab **Settings** của repository → chọn **Pages** ở menu bên trái.
4. Tại mục **Build and deployment → Branch**, chọn nhánh **`main`** và thư mục **`/ (root)`**, rồi nhấn **Save**.
5. Đợi ~30 giây và tải lại trang — GitHub sẽ hiển thị link trang web của bạn dạng:
   `https://<ten-github-cua-ban>.github.io/quiz/`

Bạn có thể mở link đó trên máy tính hoặc điện thoại bất cứ lúc nào mà không cần mở Antigravity!

---

## Chạy cục bộ (tùy chọn)
Nếu muốn lưu dữ liệu vào SQLite trên máy cá nhân, chạy `run.bat` hoặc `python server.py` rồi mở `http://localhost:8000`.
