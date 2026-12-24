# Inventory & Demand Planning · Đợt 6

Bản này gồm frontend React và backend FastAPI, kế thừa Đợt 1–5 và bổ sung tổng quan, báo cáo, thông báo, quản trị tài khoản và nhật ký hệ thống. Giải nén vào thư mục riêng.

## Chạy trên Windows

### PowerShell 1 · Backend

Mở PowerShell tại thư mục có README này.

```powershell
Set-Location .\retail-backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Để dùng lại tài khoản và cấu hình đã lưu ở bản trước, dừng backend cũ rồi **sao chép** file `retail.sqlite3` của backend cũ vào thư mục `retail-backend` mới trước khi chạy. Giữ bản gốc làm bản sao lưu. Nếu backend cũ dùng `RETAIL_DB_PATH` thì sao chép database tại đường dẫn đã cấu hình. Backend mới sẽ tạo thêm các bảng còn thiếu khi khởi động.

Nếu dùng database mới, tạo tài khoản Store Owner bằng dòng tương ứng bên dưới. Lệnh sẽ hỏi mật khẩu hai lần. Có thể tạo các vai trò còn lại bằng CLI hoặc từ màn hình Tài khoản và quyền của Store Owner.

```powershell
.\.venv\Scripts\python.exe accounts.py manager manager@example.com INVENTORY_AND_WAREHOUSE_MANAGER
.\.venv\Scripts\python.exe accounts.py owner owner@example.com STORE_OWNER
.\.venv\Scripts\python.exe accounts.py planner planner@example.com DEMAND_PLANNER
.\.venv\Scripts\python.exe accounts.py staff staff@example.com STORE_STAFF
.\.venv\Scripts\python.exe -m uvicorn app:app
```

Swagger có tại http://127.0.0.1:8000/docs.

### PowerShell 2 · Frontend

Mở một PowerShell khác tại thư mục có README này.

```powershell
Set-Location .\inventory-demand-frontend
npm.cmd ci
npm.cmd run dev
```

Mở địa chỉ Vite in ra, thường là http://localhost:5173. Đăng nhập bằng tài khoản quản lý kho. Chọn **Nhập dữ liệu → Nhập dữ liệu mẫu**. Có thể nạp trước bằng lệnh `.\.venv\Scripts\python.exe import_demo.py` trong thư mục backend. Mỗi database chỉ nạp bộ dữ liệu này một lần. Lặp lại lệnh sẽ giữ các chỉnh sửa đã lưu.

Để kiểm tra build, chạy `npm.cmd run build` trong thư mục frontend. Chế độ dữ liệu thật dùng mặc định. Chế độ mock giữ một mẫu nhỏ trong bộ nhớ. Đặt `$env:VITE_USE_MOCK='true'` trước khi chạy Vite để thử riêng frontend. Khởi động lại với `$env:VITE_USE_MOCK='false'` để dùng backend.

## Chức năng và quyền

| Màn hình | Xem | Thay đổi |
|---|---|---|
| Danh mục sản phẩm | Cả bốn vai trò. Tìm theo SKU hoặc tên, lọc theo nhóm, xem chi tiết. | Quản lý kho sửa tên, giá, trạng thái và loại sản phẩm. Loại sản phẩm áp dụng cho cả mẫu. |
| Nhà cung cấp | Store Owner và Quản lý kho. | Quản lý kho thêm/sửa/xóa nhà cung cấp; gán/gỡ nhiều nhà cung cấp cho SKU, chỉnh lead time, giờ chốt đơn, ngày nhận hàng, giá vốn và chọn nhà cung cấp ưu tiên. |
| Nhập dữ liệu | Store Owner, Demand Planner và Quản lý kho. | Store Owner và Quản lý kho nạp bộ CSV mẫu (210 ngày, 5 nhà cung cấp) hoặc tải lên file CSV trực tiếp kèm kiểm tra lỗi từng dòng. |
| Cấu hình kế hoạch | Store Owner và Demand Planner. | Store Owner. |
| Tồn kho | Store Owner và Quản lý kho xem S01/W01. Store Staff chỉ xem S01. | Quản lý kho ghi nhập/xuất (nhập tại W01 bắt buộc chọn nhà cung cấp). Store Staff ghi giao dịch xuất kho (ISSUE) tại S01. |
| Giao dịch tồn kho | Cùng phạm vi địa điểm với trang Tồn kho. | Lịch sử được ghi khi hệ thống tiếp nhận giao dịch hợp lệ. |
| Dự báo nhu cầu | Demand Planner. | Chọn SKU, ngày chốt, phương pháp, số ngày dự báo và giả định. |
| Đánh giá dự báo | Demand Planner và Store Owner. | So sánh ba phương pháp trên 7, 14, 21, 30, 90 hoặc 180 ngày (tối đa 2 quý). |
| Kịch bản lập kế hoạch | Demand Planner xem kịch bản mình đã lưu; Store Owner xem toàn bộ kịch bản (chỉ xem). | Demand Planner tạo từ kết quả dự báo và đổi tên. |
| Safety Stock và ROP | Store Owner, Quản lý kho. | Quản lý kho có thể yêu cầu tính lại từng SKU. |
| Rủi ro tồn kho | Store Owner và Quản lý kho xem rủi ro của cả S01 và W01 (có bộ lọc địa điểm). Store Staff xem rủi ro của S01 và gợi ý chuyển hàng. | Store Staff có thể mở yêu cầu từ gợi ý. |
| Bổ sung và điều chuyển | Store Owner và Quản lý kho xem toàn bộ. Store Staff xem yêu cầu mình gửi. | Store Staff gửi. Quản lý kho xác nhận, phê duyệt hoặc từ chối có lý do. |

## Dữ liệu đã nạp

- 424 SKU, 1 nhà cung cấp mẫu, 424 liên kết SKU–nhà cung cấp.
- 424 bản ghi tồn đầu kỳ S01 và 424 bản ghi W01 tại ngày 31/12/2022. Tồn W01 là dữ liệu mô phỏng.
- 25.440 bản ghi bán hàng theo SKU/ngày, từ 02/11/2022 đến 31/12/2022. Số 0 phản ánh không có đơn giao khớp trong nguồn. Chưa biết tình trạng hết hàng và nhu cầu bị mất.
- File catalog giữ mã, tên, màu, size, giá gốc. Cột loại sản phẩm được giả định theo nhóm hàng và có đánh dấu nguồn. Mã mẫu được gom theo nhóm, tên gốc và phân khúc. Đơn vị tiền chưa có trong dữ liệu nguồn nên giao diện chỉ hiển thị giá trị số.
- Nhà cung cấp và thời gian cung ứng ban đầu là dữ liệu mẫu. CSV kịch bản và cấu hình mẫu được giữ để tham chiếu. Trình nạp giữ nguyên cấu hình hiện có.

## Sử dụng chức năng tồn kho

1. Đăng nhập bằng tài khoản Quản lý kho và nạp dữ liệu mẫu nếu database còn trống.
2. Vào **Tồn kho**, chọn S01 hoặc W01 và tìm theo mã SKU hoặc tên sản phẩm.
3. Chọn **Ghi giao dịch** tại dòng tương ứng. Chọn **Nhập kho** hoặc **Xuất kho**, điền số lượng và lý do, rồi bấm **Lưu**. Hệ thống cập nhật tồn ngay và từ chối xuất vượt số lượng có thể xuất.
4. Vào **Giao dịch tồn kho** để lọc theo địa điểm, SKU, loại giao dịch hoặc ngày. Ngày giao dịch được hiển thị và lọc theo giờ Việt Nam.

Tồn thực tế được tính từ tồn đầu kỳ cộng nhập và trừ xuất. Tồn có thể xuất bằng tồn thực tế trừ lượng đã giữ. Số đang về và đã giữ lấy theo dữ liệu đầu kỳ. Giao dịch mới chỉ phát sinh sau khi ghi thành công. Các dòng tồn đầu kỳ có ngày riêng trên màn hình tồn kho.

Bộ lọc lịch sử hỗ trợ điều chuyển để phục vụ luồng phê duyệt về sau. Yêu cầu điều chuyển W01 → S01 nằm ở mục **Bổ sung và điều chuyển**. Các giao dịch nhập, xuất ở đợt này là nghiệp vụ riêng tại từng địa điểm.

## Kiểm tra Đợt 4

1. Nạp dữ liệu theo hướng dẫn ở trên nếu cần. Đăng nhập bằng tài khoản **Demand Planner** và mở **Dự báo nhu cầu**.
2. Chọn một SKU, chẳng hạn SKU-1. Chọn 7 ngày dự báo và phương pháp theo thứ trong tuần, rồi chạy. Với bộ mẫu, ngày chốt mặc định là 31/12/2022, nên dự báo bắt đầu 01/01/2023. Kết quả là mô phỏng dựa trên mốc lịch sử.
3. Trong **Giả định kịch bản**, thử điều chỉnh 20%. Để trống cả hai ngày nếu áp dụng toàn kỳ. Muốn áp dụng trong một đợt cụ thể, nhập đủ hai ngày nằm trong khoảng dự báo. Xem hai cột dự báo gốc và dự báo kịch bản, rồi đặt tên và lưu.
4. Mở **Kịch bản lập kế hoạch** để xem lại các giá trị theo ngày đã lưu.
5. Vào **Đánh giá dự báo**, chọn SKU và số ngày kiểm tra. Hệ thống dùng các ngày trước giai đoạn đối chiếu để tính mô hình. Ba phương pháp chạy trên cùng tập kiểm tra.

### Phương pháp và cách đọc kết quả

- **Trung bình 7 ngày** và **trung bình 28 ngày** dùng trung bình bán hàng trong cửa sổ tương ứng. **Theo thứ trong tuần** dùng mức trung bình riêng cho từng thứ, tính từ 28 ngày liền trước hoặc bằng ngày chốt.
- MAE đo độ sai lệch tuyệt đối trung bình theo sản phẩm mỗi ngày. WAPE là tổng sai lệch tuyệt đối chia tổng bán thực tế. Bias là tổng dự báo trừ tổng bán thực tế, chia tổng bán thực tế. Bias dương biểu thị dự báo cao hơn thực tế. Khi tổng bán thực tế bằng 0, giao diện để trống WAPE và Bias.
- Dự báo gốc dùng số lượng từ đơn đã giao tại S01. Dữ liệu mẫu chưa xác định được nhu cầu bị mất và các ngày hết hàng. Hệ thống báo thiếu dữ liệu nếu chuỗi ngày cần thiết chưa đầy đủ. Cách khởi tạo dự báo bằng sản phẩm tương tự chưa được áp dụng.
- Kịch bản là giả định do Planner nhập. Kết quả dự báo có tín hiệu thị trường sẽ được làm khi nối nguồn trend ở Đợt 7–8. Kịch bản đã lưu giữ nguyên kết quả theo ngày của lần lưu.

## Kiểm tra Đợt 5

1. Làm theo phần khởi động phía trên. Nếu database còn trống, nạp dữ liệu mẫu bằng tài khoản Quản lý kho.
2. Đăng nhập bằng **Store Staff**, mở **Bổ sung và điều chuyển → Tạo yêu cầu chuyển**, chọn SKU-1 và gửi yêu cầu 20 sản phẩm. Có thể bắt đầu từ một gợi ý trong trang **Rủi ro tồn kho**.
3. Đăng nhập bằng **Quản lý kho**, mở yêu cầu, bấm **Xác nhận**. Tồn kho vẫn giữ nguyên ở bước này. Sau đó bấm **Phê duyệt và chuyển tồn**. Nếu W01 thiếu tồn khả dụng, trạng thái tiếp tục là **Chờ phê duyệt**. Quản lý kho có thể từ chối yêu cầu và ghi lý do.
4. Mở **Giao dịch tồn kho** và lọc **Điều chuyển**. Mỗi yêu cầu duyệt thành công sinh đúng một giao dịch. Trên bộ mẫu chưa phát sinh giao dịch, ví dụ trên đổi tồn W01 từ 120 thành 100, S01 từ 3 thành 23.

### Quy tắc tính

- Safety Stock = Z × độ lệch chuẩn mẫu của số bán theo ngày × căn bậc hai của thời gian cung ứng.
- Reorder Point = số bán trung bình mỗi ngày × thời gian cung ứng + Safety Stock. Z lấy từ cấu hình hiện tại. Số bán lấy từ chuỗi ngày có sẵn tại S01 và cần tối thiểu 2 ngày liên tiếp, không có khoảng trống. Lead time lấy từ nhà cung cấp ưu tiên đang hoạt động. Lead time của dữ liệu mẫu là 5 ngày giả định. Lead time này dùng cho bài toán ROP, còn yêu cầu điều chuyển trong bản này cập nhật tồn khi duyệt.
- Vị thế tồn S01 = tồn có thể xuất + tồn đang về. Lượng đề xuất chuyển là phần thiếu đến ROP làm tròn lên sau khi trừ các yêu cầu đang chờ, giới hạn bởi tồn khả dụng W01. Yêu cầu đang chờ không giữ tồn W01. Backend kiểm tra tồn một lần nữa khi phê duyệt.
- Cảnh báo dư hàng dùng phần trăm ngưỡng dư hàng trong cấu hình. Khi ngưỡng chưa được đặt, hệ thống vẫn tính ROP và cảnh báo thiếu hàng.
- Luồng Đợt 5 chỉ triển khai điều chuyển từ W01 về S01. Quyền và các bước mua từ nhà cung cấp vẫn cần chốt riêng nếu nhóm đưa luồng đó vào triển khai.

## Kiểm tra Đợt 6

1. **Tổng quan.** Đăng nhập bằng bốn vai trò để xem các chỉ số phù hợp. Store Staff chỉ thấy chỉ số tồn của S01 và yêu cầu điều chuyển của mình. Demand Planner thấy lịch sử bán S01 và số kịch bản riêng.
2. **Báo cáo.** Chọn loại báo cáo, khoảng ngày nếu có, rồi bấm **Xem báo cáo**. Dùng **Tải CSV** để lấy kết quả tổng hợp đang xem. Báo cáo bán hàng mặc định lấy 30 ngày cuối của dữ liệu mẫu. Báo cáo giao dịch và điều chuyển mặc định lấy 30 ngày kết thúc vào hôm nay. Có thể chọn tối đa 366 ngày cho một báo cáo. Báo cáo yêu cầu điều chuyển nhóm theo ngày gửi và trạng thái hiện tại.
3. **Thông báo.** Dùng biểu tượng chuông ở đầu trang. Store Owner và Quản lý kho thấy sự kiện điều chuyển. Store Staff thấy tiến độ yêu cầu của mình. Demand Planner thấy sự kiện khi lưu kịch bản. Trạng thái đã đọc lưu riêng theo tài khoản. Bộ đếm cập nhật khi đổi màn hình, mở lại tab hoặc đánh dấu đã đọc.
4. **Tài khoản và quyền.** Store Owner có thể tạo tài khoản, đổi vai trò, vô hiệu hóa hoặc kích hoạt, và đặt lại mật khẩu. Mật khẩu mới tối thiểu 12 ký tự. Sau khi đổi vai trò, trạng thái hoặc mật khẩu, các phiên cũ của tài khoản đó hết hiệu lực. Tài khoản hiện đang quản trị phải giữ vai trò Store Owner và trạng thái hoạt động.
5. **Nhật ký hệ thống.** Store Owner thấy thay đổi tài khoản, cấu hình kế hoạch, giao dịch kho và các bước của yêu cầu điều chuyển. Quản lý kho thấy nhật ký giao dịch và điều chuyển. Nhật ký ghi việc đặt lại mật khẩu, không lưu mật khẩu hay mã phiên.

Bản demo chạy trên máy cục bộ. Chế độ mock dùng dữ liệu nhỏ trong bộ nhớ để thử giao diện. Backend thật dùng SQLite với cả dữ liệu mẫu và dữ liệu do người dùng thao tác. Các đợt sau sẽ thêm nguồn trend ngoài và Telegram.
