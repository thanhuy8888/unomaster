# 🎴 UnoMaster (UNO Full +10 & Tấn Las Vegas)

Nền tảng game bài online thời gian thực chạy bằng **Node.js + Express + Socket.IO**, giao diện tươi sáng cho **UNO +10** và theme **Las Vegas** cho **Tấn**:

1. **🃏 Tấn Vegas** (2–4 người)
   - Hỗ trợ bàn 2, 3, 4 người; chế độ 4 người **Chéo cánh** (soi bài đồng đội & **Gửi bài**) hoặc **Cá nhân**.
   - Chia 8 lá, chất chủ cuối nọc, tấn/đỡ mượt, chuyển vòng tự động, hỗ trợ thêm **Bot AI**.

2. **🔥 UNO Full Extension +10 (No Mercy Edition)** (2–8 người)
   - Bộ bài mở rộng đầy đủ 152 lá: **+2**, **+4 cùng màu**, **Wild +4**, **Wild +6**, **Wild +10 💣**, **Wild Đổi chiều +4**, **Cấm tất cả (Skip All)**, **Bỏ hết màu (Discard All)**, **Wild Color Roulette 🎡**.
   - **Cộng dồn (Stacking)**: Đè lá rút lớn hơn hoặc bằng (`+2 ≤ +4 ≤ +6 ≤ +10`).
   - **Luật Nhân Từ (No Mercy)**: Cầm ≥ 25 lá lập tức bị loại khỏi bàn!
   - **Luật 7–0**: Lá `7` chọn người đổi toàn bộ bài, lá `0` cả bàn xoay bài theo chiều chơi.
   - **Hô UNO! & Bắt UNO (+2)**, **Rút liên tục** (tùy chọn), hỗ trợ **Bot AI** thông minh.

## 🚀 Chạy trên máy (Local)

```powershell
npm install
npm start
```

Mở trình duyệt tại: `http://localhost:3000`
*(Tài khoản mặc định: `admin` / `123`, hoặc dùng nút **⚡ Chơi nhanh**)*

## 🌐 Deploy miễn phí lên Render (Khuyên dùng — hỗ trợ WebSocket / Socket.IO 100%)

Dự án đã có sẵn file cấu hình `render.yaml` (khu vực Singapore ping thấp cho Việt Nam) và endpoint kiểm tra `/healthz`.

1. Đẩy thư mục dự án lên một repo **GitHub**:
   ```powershell
   git init
   git add .
   git commit -m "Vegas Card Hub: Tan Vegas + UNO Full +10"
   git branch -M main
   git remote add origin https://github.com/<TEN-CUA-BAN>/<TEN-REPO>.git
   git push -u origin main
   ```
2. Đăng nhập [render.com](https://render.com) bằng GitHub → chọn **New +** → **Blueprint** → chọn repo vừa tạo.
3. Render sẽ tự đọc `render.yaml` và bấm **Apply** là xong (~1 phút có link `https://vegas-card-hub.onrender.com` để gửi bạn bè chơi!).

## 🚂 Hoặc deploy lên Railway

1. Đăng nhập [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo** (hoặc dùng `Dockerfile` có sẵn).
2. Railway tự nhận `npm start` + biến `PORT`, mở **Settings → Networking → Generate Domain** là có link HTTPS chơi ngay.

## 🧪 Kiểm thử tự động

```powershell
npm test
```
