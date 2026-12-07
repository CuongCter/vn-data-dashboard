# Bảng dữ liệu hằng ngày

Dashboard theo dõi **thời tiết**, **giá vàng** và **giá xăng dầu** từ các nguồn dữ liệu công khai, không cần API key. Trang tự làm mới mỗi 10 phút.

## Nội dung

| Mục | Nguồn | Ghi chú |
|---|---|---|
| Thời tiết hiện tại, 48 giờ, 7 ngày | [Open-Meteo](https://open-meteo.com/) | 8 thành phố Việt Nam, gọi trực tiếp từ trình duyệt |
| Chất lượng không khí (AQI, PM2.5) | Open-Meteo Air Quality | |
| Vàng giao ngay (USD/oz) | [gold-api.com](https://gold-api.com/) | |
| Lịch sử vàng, dầu Brent, WTI, xăng RBOB | Yahoo Finance (giá hợp đồng tương lai) | 1 năm theo ngày |
| Tỷ giá USD/VND | [ExchangeRate-API](https://www.exchangerate-api.com/) | |

Giá vàng và xăng được **quy đổi** sang VND (đ/lượng, đ/lít) từ giá thế giới — chưa gồm thuế, phí, chênh lệch trong nước. Chỉ để tham khảo.

## Cấu trúc

```
index.html, styles.css, app.js   giao diện tĩnh + biểu đồ SVG tự vẽ (không thư viện)
api/market.js                    Vercel Serverless Function gom dữ liệu giá, cache CDN 10 phút
dev-server.mjs                   máy chủ chạy thử cục bộ
```

## Chạy thử cục bộ

Cần Node.js 18 trở lên.

```bash
npm run dev
# mở http://localhost:3000
```

## Deploy

Kết nối repo này với Vercel (Add New → Project → Import repo). Không cần cấu hình build: Vercel tự phục vụ file tĩnh và hàm trong `api/`. Mỗi lần push lên nhánh `main` sẽ tự deploy lại.
