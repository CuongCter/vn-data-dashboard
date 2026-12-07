# vn-data-dashboard

Dashboard thời tiết, giá vàng, giá xăng dầu từ nguồn công khai. Repo: `CuongCter/vn-data-dashboard`.
Deploy: Vercel nối với GitHub — **push là tự deploy**, không chạy lệnh deploy thủ công.
- Push/merge vào `main` → Production.
- Push nhánh khác / mở PR → Preview (link riêng, Vercel bot comment vào PR).

## Cấu trúc

- `index.html`, `styles.css`, `app.js` — giao diện tĩnh, biểu đồ SVG tự vẽ, không thư viện, không bước build.
- `api/*.js` — Vercel Serverless Functions (ESM, `export default async function handler(req, res)`),
  chỉ dùng API Node thuần (`res.statusCode`, `res.setHeader`, `res.end`) để chạy được cả trong `dev-server.mjs`.
- `dev-server.mjs` — máy chủ chạy thử cục bộ, phục vụ file tĩnh và route `/api/*`.
- Màu sắc dùng token CSS trên `:root` (sáng/tối). Văn bản giao diện bằng tiếng Việt.

## Lệnh

- Chạy thử: `npm run dev` → http://localhost:3000 (dùng launch config `dashboard` nếu có).
- Kiểm tra API nhanh: mở http://localhost:3000/api/market, mọi khóa trong `errors` phải rỗng.

## Quy trình mỗi thay đổi (bắt buộc)

1. Cập nhật `main` (`git switch main && git pull`), tạo nhánh mới `feat/<tên-ngắn>` hoặc `fix/<tên-ngắn>`.
2. Code. Thêm nguồn dữ liệu mới thì gọi qua `api/` (tránh CORS, có cache `s-maxage`), không cần API key.
3. Chạy thử cục bộ: mở trang trong trình duyệt, xem giao diện desktop + mobile (375px) + chế độ tối,
   kiểm tra console không lỗi và `/api/market` không có lỗi.
4. Commit message tiếng Việt, ngắn gọn, nói rõ thay đổi gì.
5. Push nhánh, mở PR vào `main` bằng `gh pr create` (mô tả: thay đổi gì, đã kiểm tra gì).
   Nếu máy chưa có `gh`: đưa link `https://github.com/CuongCter/vn-data-dashboard/compare/main...<nhánh>?expand=1`.
6. Chờ Vercel tạo Preview (`gh pr checks <số PR> --watch`), mở link Preview kiểm tra lại bản thật
   (đặc biệt `/api/market` — Yahoo đôi khi chặn IP máy chủ đám mây), rồi báo link Preview + link PR.

## Quyền đã cho phép trước

- ĐƯỢC tự tạo nhánh, commit, push nhánh feature/fix và mở PR mà không cần hỏi lại.
- KHÔNG tự merge PR, KHÔNG push thẳng vào `main`, KHÔNG force-push, KHÔNG đổi cài đặt repo/Vercel.
  Chủ repo tự duyệt và merge.
- Không commit file bí mật (`.env*`, token). Dự án không cần API key.
