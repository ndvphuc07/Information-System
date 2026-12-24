# Retail Inventory Planning Backend · Đợt 1

Backend độc lập dùng **Python 3.12+, FastAPI và SQLite**. Phạm vi gồm đăng nhập, phiên đăng nhập, phân quyền cấu hình, cập nhật FR-16 và ghi lịch sử FR-40. ERD đối chiếu được dùng để đặt tên các trường trong bảng cấu hình và bảng audit. CSDL mẫu có một bộ cấu hình dùng chung.

## Chạy trên máy

Giải nén và mở terminal trong thư mục `retail-backend`. Với Windows PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe accounts.py owner owner@example.com STORE_OWNER
.\.venv\Scripts\python.exe -m uvicorn app:app
```

Với macOS hoặc Linux:

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python accounts.py owner owner@example.com STORE_OWNER
.venv/bin/python -m uvicorn app:app
```

Lệnh tạo tài khoản hỏi mật khẩu qua terminal. Mở [Swagger UI](http://127.0.0.1:8000/docs) và thử `POST /auth/login`. Dán giá trị `accessToken` vào nút **Authorize** để gọi các API còn lại. Có thể chạy lại lệnh tạo tài khoản với tên, email và mã vai trò khác. Thêm `--disabled` nếu cần một tài khoản thử nhánh vô hiệu hóa.

Nếu frontend chạy khác origin, đặt biến `RETAIL_CORS_ORIGINS` trước khi chạy server. Ví dụ trên PowerShell, `$env:RETAIL_CORS_ORIGINS = "http://localhost:5173"`. Liệt kê nhiều origin bằng dấu phẩy. SQLite mặc định tạo file `retail.sqlite3` cạnh mã nguồn. Có thể chọn đường dẫn khác qua `RETAIL_DB_PATH`.

## Hợp đồng API

Các API cần đăng nhập nhận header `Authorization: Bearer <accessToken>`. Phiên hết hạn sau thời gian không hoạt động theo `sessionIdleTimeoutMin` và có thời hạn tối đa 8 giờ trong bản mẫu.

| API | Quyền | Dữ liệu |
| --- | --- | --- |
| `POST /auth/login` | Công khai | JSON `{"identifier":"owner","password":"<mật khẩu>" }`. Có thể dùng email trong cùng trường `identifier`. |
| `GET /auth/me` | Tài khoản đang hoạt động | Trả thông tin định danh và mã vai trò. Frontend dùng `role` để quyết định hiện menu và quyền chỉnh sửa. |
| `POST /auth/logout` | Tài khoản đang hoạt động | Thu hồi phiên hiện tại, trả 204. |
| `GET /settings/planning` | Store Owner, Demand Planner | Trả đầy đủ cấu hình hiện tại cùng `updatedBy` (ID người sửa) và `updatedAt` (UTC). |
| `POST /settings/planning/z-score` | Store Owner | JSON `{"targetServiceLevel":95}`. Trả Z-score khoảng 1.64485. Gọi khi Service Level hợp lệ để hiển thị gợi ý trước lúc lưu. |
| `PATCH /settings/planning` | Store Owner | Gửi các trường cần đổi. Ví dụ `{"targetServiceLevel":97.5,"sessionIdleTimeoutMin":20}`. Backend tính lại Z-score khi nhận Service Level và trả toàn bộ cấu hình đã lưu. |

Mã vai trò lần lượt là `STORE_OWNER`, `DEMAND_PLANNER`, `INVENTORY_AND_WAREHOUSE_MANAGER`, `STORE_STAFF`. Hai vai trò sau nhận 403 khi có phiên hợp lệ và gọi API cấu hình. Demand Planner nhận 403 khi gọi API sửa hoặc gợi ý. Frontend cần áp dụng cùng ma trận quyền cho menu và route trang nếu dùng router riêng.

Dùng `detail.code` để ánh xạ bản dịch tiếng Việt, Anh hoặc Trung ở frontend. `INVALID_CREDENTIALS` trả 401. `ACCOUNT_DISABLED` trả 403 sau khi mật khẩu được xác minh. `AUTH_REQUIRED` trả 401, `FORBIDDEN` trả 403, dữ liệu không hợp lệ trả 422 và vượt giới hạn đăng nhập theo IP trả 429.

## Quy tắc dữ liệu của bản này

- `targetServiceLevel` lưu theo đơn vị phần trăm. Miền tạm thời là **lớn hơn 50% và tối đa 99,99%**. Bản mẫu giả định service level một phía theo phân phối chuẩn, tính Z-score bằng hàm phân vị chuẩn và để trường `zScore` chỉ đọc.
- Bốn trường ngưỡng chấp nhận số hữu hạn không âm hoặc `null` để biểu thị chưa cấu hình. `overstockThresholdPct` tính theo phần trăm. Nhóm cần chốt thêm đơn vị và giới hạn nghiệp vụ cho từng ngưỡng. `sessionIdleTimeoutMin` là số nguyên dương. Mặc định demo là 95% và 30 phút.
- `updatedBy` và `updatedAt` do backend gán. Khi giá trị đổi, mỗi trường thay đổi có một dòng `AUDIT_CHANGE_LOG` chứa người sửa, trường, giá trị cũ/mới và thời điểm. Cấu hình và audit cùng commit hoặc cùng rollback. Gửi lại các giá trị đang lưu không tạo audit trùng.
- Database mẫu tạo sẵn một dòng cấu hình và không cài sẵn tài khoản. Backend này chưa tích hợp vào frontend hoặc database thực tế của nhóm. Các công thức ROP và Safety Stock thuộc phần triển khai FR-17.

## Đợt 2

Xem README ở thư mục gốc để chạy bản tích hợp và nạp dữ liệu mẫu. Schema danh mục, nhà cung cấp, tồn đầu kỳ và lịch sử bán hàng được tạo khi backend khởi động.

## Đợt 3

API `/inventory/stock` lấy tồn đầu kỳ và thay đổi từ sổ giao dịch. API `/inventory/transactions` đọc lịch sử theo quyền địa điểm và cho phép Quản lý kho ghi nhập, xuất. Dùng cùng `requestId` khi thử gửi lại cùng một giao dịch để hệ thống trả lại bản ghi cũ. Hệ thống kiểm tra số lượng có thể xuất trong cùng giao dịch ghi SQLite.

## Đợt 4

Các API `/forecast` dùng bán hàng lịch sử tại S01 để dự báo theo SKU, so sánh sai số và lưu kịch bản. Tài liệu ở thư mục gốc mô tả các công thức và quyền. Database cũ được bổ sung bảng kịch bản và dự báo khi backend khởi động.

## Đợt 5

Các API `/replenishment` tính Safety Stock/ROP từ cấu hình hiện hành, lịch sử bán S01 và thời gian cung ứng của nhà cung cấp ưu tiên. Xác nhận là bước trước phê duyệt. Phê duyệt và ghi giao dịch điều chuyển dùng cùng một giao dịch SQLite. Xem quy tắc phân quyền và dữ liệu kiểm tra trong README ở thư mục gốc.

## Đợt 6

`/workspace` cung cấp tổng quan, báo cáo và thông báo theo vai trò. `/administration` quản lý tài khoản và nhật ký. CSV được xuất từ báo cáo đã lọc theo phạm vi người dùng. Backend tạo bảng trạng thái đã đọc khi nâng cấp database và giữ dữ liệu của các đợt trước.
