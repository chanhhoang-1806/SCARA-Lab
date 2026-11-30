# SCARA Lab

[Tải SCARA Lab để chạy bằng Python](https://github.com/chanhhoang18062000-hash/SCARA-Lab/archive/refs/heads/main.zip)

SCARA Lab mô tả và mô phỏng một trạm robot gắp vật trên băng tải chuyển động, phục vụ đồ án Kỹ thuật Robot EE3065. Người xem có thể quan sát cảnh 3D, điều chỉnh tốc độ, chọn bộ điều khiển và theo dõi quá trình phát hiện, đồng tốc, gắp và thả vật.

## Cánh tay robot

Robot SCARA có 4 bậc tự do, cấu hình RRPR: khớp vai quay J1, khớp khuỷu quay J2, khớp trượt đứng J3 và khớp cổ tay quay J4. Các phép tính dùng Denavit–Hartenberg chuẩn.

| Thông số | Giá trị |
|---|---:|
| Chiều cao vai H0 | 300 mm |
| Chiều dài tay L1 | 250 mm |
| Chiều dài tay L2 | 200 mm |
| Hành trình trượt q3 | 0–150 mm |
| Chiều dài đầu gắp L4 | 50 mm |
| Giới hạn q1 | −135° đến 135° |
| Giới hạn q2 | −140° đến 140° |
| Giới hạn q4 | −180° đến 180° |

## Không gian làm việc

Khoảng cách ngang từ trục đế tới TCP nằm trong khoảng 160,9–450 mm khi xét giới hạn khớp. Cao độ TCP so với gốc đế là 100–250 mm, theo quan hệ `z = H0 − q3 − L4`.

Vùng từ bán kính 160,9 đến khoảng 270,3 mm phủ đủ các hướng quanh đế. Ở bán kính lớn hơn, vùng phía sau bị thu hẹp do giới hạn quay của vai. Biên ngoài 450 mm ứng với tay duỗi thẳng và Jacobian suy biến. Phần vùng làm việc hiển thị trên web biểu diễn khả năng đạt vị trí; việc chọn quỹ đạo còn kiểm tra va chạm và khoảng cách tới kỳ dị.

## Chức năng trên website

- Cảnh 3D của robot, băng tải, camera, vật gắp và khay nhận; có góc nhìn toàn cảnh, từ trên và camera.
- Điều chỉnh tốc độ cánh tay từ 80% đến 125%; thay đổi trong chu kỳ được áp dụng ở lượt gắp kế tiếp.
- Điều chỉnh vận tốc băng tải từ 0,05 đến 0,14 m/s khi trạm sẵn sàng.
- Camera và encoder mô phỏng phát hiện, cập nhật vị trí và xếp hàng vật cần gắp.
- Đầu gắp bám theo vật trong cửa sổ đóng kẹp 0,30 s để giảm sai số vận tốc tương đối.
- Chọn PID có bù trọng lực hoặc Computed Torque Control, với tải 0 kg hoặc 1,5 kg.
- Chạy tay theo từng khớp, theo dõi giới hạn và chỉ báo kỳ dị.
- So sánh hai nhánh Elbow-up và Elbow-down, loại nhánh va chạm trụ hoặc gần kỳ dị; chọn nhánh theo tổng hành trình góc hoặc công cơ học tuyệt đối.
- So sánh quỹ đạo bậc ba và S-curve về jerk, lực và mô-men theo mô hình.
- Xem đồ thị vị trí, vận tốc, gia tốc khớp, sai số bám và xuất dữ liệu CSV.
- Thử dừng khẩn, sản phẩm lỗi và mất tín hiệu kẹp.
- Nhận dạng vật chữ nhật hoặc chữ L từ ảnh RGB giả lập, tính tâm X/Y, góc và màu; q4 căn hướng vật khi gắp và đặt ngay ngắn vào hai khay.

## Trình tự trình diễn

1. Khởi động mô phỏng rồi chọn tốc độ cánh tay, vận tốc băng tải, bộ điều khiển và tải.
2. Bấm **Chạy tự động**. Quan sát camera phát hiện vật, đầu gắp tiếp cận, đồng tốc, nâng và đưa vật vào khay.
3. Bật **Vùng làm việc** để đối chiếu vị trí vật với khả năng tiếp cận của robot.
4. Mở **Lập quỹ đạo**, thử một hoặc hai trụ cản và so sánh kết quả chọn nhánh.
5. Quan sát đồ thị và thử các tình huống sự cố mô phỏng.

Trong chế độ gắp cơ bản, với cánh tay ở 100% và băng tải 0,09 m/s, các mốc danh định là chạm vật ở 1,20 s, bắt đầu nâng ở 1,50 s và nhả vật ở 4,11 s. Chế độ nhận dạng có thời gian phụ thuộc vị trí, hướng vật, thiết lập tốc độ và kết quả lập quỹ đạo.

## Nhận dạng ảnh và vai trò khớp q4

Bản web mặc định bật **Nhận dạng và căn hướng q4**. Mỗi chu kỳ cấp một vật chữ nhật hoặc chữ L có vị trí và góc ngẫu nhiên trên băng tải. Nút **Nhận dạng & cổ tay q4** mở khu vực hiển thị ảnh và kết quả. Khi trạm sẵn sàng, dùng **Đổi lô vật** hoặc chọn hình dạng để thử trường hợp khác.

Ảnh nhìn từ trên được tổng hợp thành khung RGB 240 × 200 pixel với hiệu chuẩn 0,5 mm/pixel. Thuật toán JavaScript phân vùng theo màu, tìm miền liên thông lớn nhất và tính tâm cùng mômen diện tích để ước lượng góc. Mômen bậc ba giải quyết sự đối nhau 180° của trục PCA với vật chữ L. Hình chữ nhật có hai hướng tương đương cách nhau 180°.

Tâm và góc từ ảnh đi trực tiếp vào động học ngược; Khay A nhận vật chữ L màu xanh, khay B nhận vật chữ nhật màu cam. Khớp q4 theo hướng vật khi gắp, sau đó căn vật về hướng chuẩn 0° của khay. Theo DH chuẩn, `ψ = q1 + q2 − q4`. Độ lệch gắp giữa vật và đầu kẹp được giữ nguyên khi mang vật. Bộ đếm chỉ tăng nếu sai số vị trí dưới 4 mm và sai số góc dưới 3°. Cảnh 3D hiển thị vật đặt gần nhất trong mỗi khay.

Ảnh chụp trước chuyển động robot ở đầu chu kỳ; encoder cập nhật tọa độ X sau đó. Mô hình chưa bao gồm nhiễu, che khuất hoặc hiệu chuẩn camera thực tế. Tắt nhận dạng để thử chế độ gắp cơ bản.

## Phạm vi mô phỏng

Giao diện hiển thị mm, độ và giây; mã tính toán dùng m, rad, kg, s, N và N·m. Mô hình phục vụ học tập, với cảm biến, cơ cấu kẹp và tiếp xúc được lý tưởng hóa. Đánh giá rung cơ khí thực tế cần mô hình đàn hồi hoặc số đo thực nghiệm. Tiêu chí tối ưu công cơ học dùng `∫ Σ |uᵢ q̇ᵢ| dt`, không đồng nhất với điện năng tiêu thụ của hệ truyền động.

## Chạy và kiểm tra bản web

Các tệp website nằm trong `dist/`, bao gồm thư viện Three.js và giấy phép MIT. Mã web không cần bước cài gói hoặc biên dịch.

1. Tải kho bằng **Code → Download ZIP** và giải nén.
2. Trên Windows có Python 3.9 trở lên, bấm đúp `Start-SCARA.bat`. Máy chủ ưu tiên cổng 8082. Nếu cổng đó bận hoặc bị Windows chặn, máy chủ tự chọn cổng trống và mở đúng địa chỉ.
3. Giữ cửa sổ lệnh mở khi sử dụng. Nhấn `Ctrl+C` để dừng máy chủ.

Có thể chạy `python serve.py` từ terminal. Muốn chọn cổng cụ thể, chạy `Start-SCARA.bat 8083` hoặc `python serve.py 8083`. Địa chỉ cục bộ mở trên máy của từng người.

Dùng `node --test` để chạy 24 kiểm thử của mô phỏng web.
