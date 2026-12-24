# Inventory & Demand Planning · Frontend Đợt 1

Frontend dùng React, TypeScript và Vite. Bản này gọi backend FastAPI thật theo mặc định.

## Chạy trên Windows

1. Mở PowerShell trong thư mục backend đang sử dụng và khởi động server. Giữ cửa sổ này mở.

   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn app:app
   ```

2. Mở PowerShell khác trong thư mục frontend chứa `package.json`. Cần cài Node.js và npm.

   ```powershell
   npm.cmd ci
   npm.cmd run dev
   ```

3. Mở địa chỉ Vite in ra, thường là [http://localhost:5173](http://localhost:5173). Đăng nhập bằng tài khoản và mật khẩu đã tạo ở backend, ví dụ `owner`, `planner`, `manager` hoặc `staff`.

Vite chuyển các request `/api/` sang `http://127.0.0.1:8000` trong chế độ dev và preview. Nếu backend chạy ở địa chỉ khác, tạo file `.env.local` trong thư mục frontend và đặt `RETAIL_API_TARGET=http://127.0.0.1:8001`, sau đó khởi động lại Vite.

## Thử luồng với dữ liệu thật

- **Store Owner** nhập 97,5% để xem Z-score khoảng 1,960. Bấm Lưu, tải lại trang và kiểm tra giá trị vẫn còn. Giá trị 105% làm nút Lưu bị khóa. Nếu cấu hình đã là 97,5%, dùng giá trị hợp lệ khác để thử một thay đổi thật.
- **Demand Planner** xem được cấu hình đã lưu và các trường ở chế độ chỉ đọc.
- **Inventory and Warehouse Manager** và **Store Staff** không có menu cấu hình. Route `/settings/planning` hiển thị 403 cho hai vai trò này.
- Đăng xuất trước khi thử tài khoản tiếp theo. Phiên được giữ khi tải lại trang trong cùng tab.

`npm run build` kiểm tra TypeScript và tạo thư mục `dist/`. Dùng `npm run preview` để xem bản build trên máy. Khi triển khai trên máy chủ tĩnh, cấu hình tuyến `/api/` chuyển tiếp tới backend và các đường dẫn giao diện trả về `index.html`. Nếu frontend gọi backend khác origin, đặt `VITE_API_BASE_URL` trước khi build và cấu hình `RETAIL_CORS_ORIGINS` ở backend theo origin frontend.

## Chế độ mô phỏng

Để demo giao diện bằng dữ liệu mẫu, đặt `VITE_USE_MOCK=true` trong `.env.local` rồi khởi động lại Vite. Tài khoản mẫu là `store_owner`, `demand_planner`, `warehouse_manager`, `store_staff` và `locked_user`. Mỗi tài khoản mẫu nhận mật khẩu thử bất kỳ có ít nhất một ký tự. Dùng `wrong` để thử lỗi đăng nhập. Xóa dòng này hoặc đặt `VITE_USE_MOCK=false` để quay về backend thật.

## Đợt 3

Thanh điều hướng có **Tồn kho** và **Giao dịch tồn kho** theo vai trò. Hướng dẫn cài đặt, dữ liệu mẫu và phạm vi địa điểm nằm trong README ở thư mục gốc.

## Đợt 4

Demand Planner có các trang **Dự báo nhu cầu**, **Đánh giá dự báo** và **Kịch bản lập kế hoạch**. Store Owner có quyền đánh giá dự báo. Xem quy trình chạy và dữ liệu kiểm tra trong README ở thư mục gốc.

## Đợt 5

Thêm các trang Safety Stock và ROP, Rủi ro tồn kho, Bổ sung và điều chuyển. Để thử luồng đầy đủ, dùng một tài khoản Store Staff và một tài khoản Quản lý kho, theo README ở thư mục gốc.

## Đợt 6

Sau đăng nhập, Tổng quan là trang đầu tiên của cả bốn vai trò. Có báo cáo xuất CSV, thông báo trong web và các trang quản trị theo quyền. Xem README ở thư mục gốc để kiểm tra từng vai trò.
