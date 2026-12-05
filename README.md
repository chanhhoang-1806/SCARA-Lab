# SCARA Lab — Robot gắp và phân loại trên băng tải

**Bài tập lớn Kỹ thuật Robot (EE3065) · SCARA 4 bậc tự do (RRPR) · Mô phỏng 3D**

SCARA Lab mô phỏng một trạm tự động phân loại hàng trên băng tải đang chạy. Camera giả lập đo vị trí, góc và màu của từng vật. Encoder theo dõi vật đến vùng gắp. Robot đồng tốc với băng, gắp vật và xoay cổ tay J4 để đặt ngay ngắn vào khay. Sản phẩm lỗi đi tiếp tới tay đẩy và được đưa vào khay riêng.

| Sản phẩm | Đích đến |
|---|---|
| Chữ L màu xanh | **Khay A** |
| Hình chữ nhật màu cam | **Khay B** |
| Sản phẩm lỗi, hiển thị đỏ | **Khay lỗi**, qua tay đẩy ngang |

[**Tải SCARA Lab để chạy bằng Python**](https://github.com/chanhhoang-1806/SCARA-Lab/archive/refs/heads/main.zip)

## 1. Chạy mô phỏng và mở đồ thị

Kho GitHub công khai cung cấp toàn bộ bản mô phỏng web. Mỗi người tải ZIP và chạy mô phỏng trên máy của mình bằng **Python 3.9 trở lên** và trình duyệt hỗ trợ WebGL. Trình khởi động dùng thư viện chuẩn Python.

Chọn **Code → Download ZIP** và **giải nén toàn bộ vào một thư mục mới**. Mở terminal tại thư mục chứa `start_scara.py` và chạy lệnh sau.

```powershell
python start_scara.py
```

Nếu hệ thống dùng lệnh `python3`, chạy `python3 start_scara.py`. Trên Windows có thể bấm đúp `Start-SCARA.bat` để chạy cùng trình khởi động. Python tạo và mở `SCARA-Lab-Mo-Truc-Tiep.html` từ chính thư mục đã giải nén. Có thể mở lại tệp HTML này trực tiếp.

- **Teaching & chương trình** lưu điểm TCP, sửa lệnh, chạy từng lệnh hoặc chạy lặp.
- **Code & tiến trình** hiển thị mã theo pha và nhật ký khi mô phỏng chạy.
- **Vận hành → Phân loại theo lô** chạy thử dây chuyền. Nút **Xem riêng đồ thị** mở lô đồ thị mẫu 12 vật và có thể xuất CSV.

Nếu muốn dùng máy chủ HTTP cục bộ, chạy `python -X utf8 serve.py --open` hoặc `Start-SCARA.bat 8083` để chọn cổng. Máy chủ mặc định thử **8082**, rồi **8765**, rồi tự chọn một cổng trống. Dùng địa chỉ máy chủ in ra để mở trang và nhấn **Ctrl+C** để dừng.

Để xem dữ liệu của phiên 3D đang trình diễn, dùng thẻ **Đồ thị theo thời gian** ngay trong tab **Vận hành**. Thẻ này hiển thị vị trí, vận tốc, gia tốc và sai số bám. Nút **CSV** xuất dữ liệu phiên đó. Dữ liệu web được tính bởi bộ mô phỏng JavaScript, với tích phân RK4 và bước tối đa 2 ms. Các đồ thị MATLAB và Simscape được mở ở [mục 6](#6-cad-matlab-và-simscape).

### Chạy tay theo tọa độ TCP

Trong **Vận hành → Chạy tay theo tọa độ TCP**, nhập **X, Y, Z** theo milimét và **góc yaw** theo độ trong hệ trục đế. Bấm **Lấy tọa độ hiện tại** để điền tư thế đang hiển thị, rồi đổi các giá trị cần thử. Ví dụ ở tư thế chờ mặc định, nhập **285 mm, −130 mm, 225 mm, 0°** và bấm **Di chuyển đến tọa độ**.

Robot dùng động học ngược để tìm góc khớp tương ứng, giữ nhánh khuỷu hiện tại và kiểm tra đường đi trước khi cập nhật tư thế. Mục này hoạt động khi trạm sẵn sàng hoặc tạm dừng chờ cấp vật. Muốn chỉnh riêng J1–J4, dùng các nút ở mục **Chạy tay theo khớp** ngay phía trên.

### Theo dõi code và tiến trình

Ở tab **Code & tiến trình**, bấm **Chạy 1 chu kỳ** khi trạm sẵn sàng. Trạm cấp một vật và dừng sau khi robot gắp, đặt vào khay rồi về vị trí chờ. Nhật ký giữ các mốc theo thứ tự thực tế từ camera và encoder đến lập quỹ đạo, điều khiển khớp, đồng tốc, gắp và thả. Chọn một mốc hoặc dùng nút lùi và tiến để đọc lại mã sau khi mô phỏng dừng.

Khung **Toàn bộ mã** đọc trực tiếp tệp `dist/simulation.mjs` và hiển thị số dòng. Khi bật **Theo dõi tự động**, các dòng liên quan đến mốc đang chạy được tô sáng. Có thể chuyển sang **Đoạn liên quan** để tập trung vào lệnh đang xem. Ví dụ ở mốc gắp, đối chiếu điều kiện `aligned` với sai số bắt gắp đang hiển thị. Thêm `#code` vào địa chỉ cục bộ để mở thẳng mục này.

### Teaching điểm–điểm và sửa chương trình

Mở **Teaching & chương trình** khi trạm sẵn sàng hoặc tạm dừng ở pha chờ cấp vật. Bảng bên phải cảnh 3D có trình soạn thảo, danh sách điểm, tín hiệu I/O và mã theo chu kỳ. Cụm phím chạy tay hỗ trợ từng khớp hoặc X, Y, Z, yaw. Nhấn một lần để tiến một bước, hoặc nhấn giữ để lặp bước. Từ bảng này có thể bấm **Chạy 1 chu kỳ** để ghi lại toàn bộ lượt gắp–đặt thực tế.

1. Chọn **Chỉnh tay TCP** để đưa đầu gắp tới tư thế muốn lưu. Quay lại tab Teaching và bấm **Lưu TCP hiện tại**. Bạn cũng có thể nhập trực tiếp X, Y, Z (mm) và yaw (độ) rồi bấm **Lưu tọa độ**.
2. Chọn một điểm trong bảng để chỉnh tọa độ hoặc bấm **Chạy tới điểm**. Các điểm có tên `P001`, `P002`, v.v. Thêm **Điểm mới** khi cần lưu một tư thế khác.
3. Sửa các lệnh trong **Chương trình robot**, rồi bấm **Chạy chương trình** hoặc **Chạy từng lệnh**. **Nạp mẫu** đưa vào chương trình diễn tập từ tư thế chờ, qua điểm gắp và điểm đặt, rồi về tư thế chờ. Dòng hiện tại được tô sáng. Có thể tạm dừng, dừng ở tư thế hiện tại hoặc bật **Chạy lặp**.

```text
MOVJ P001 V=30
WAIT 0.5
MOVJ P002 V=60
END
```

`MOVJ` đưa robot đến điểm dạy bằng nội suy theo khớp. `V` là tốc độ yêu cầu theo phần trăm, từ 1 đến 100. `WAIT` tính bằng giây. `END` kết thúc chương trình. Mô phỏng báo số dòng khi cú pháp hoặc tên điểm bị sai và kiểm tra giới hạn khớp cùng khoảng hở với trụ trước từng lệnh di chuyển. Các điểm và nội dung chương trình được lưu trong trình duyệt.

Có thể tạo riêng tệp HTML bằng `python build_offline.py` hoặc `node build-offline.mjs` rồi bấm đúp `SCARA-Lab-Mo-Truc-Tiep.html`.

## 2. Các phép thử trình diễn

| Phép thử | Thao tác | Dấu hiệu cần quan sát |
|---|---|---|
| **Tự động hóa cả lô** | Nhập 12 vật và bấm **Chạy sản xuất tự động**. Thử tiếp với 24 vật và bật **Có sản phẩm lỗi**. | Trạm tự cấp, nhận dạng, gắp, đặt và loại sản phẩm. Đối chiếu bộ đếm hai khay đạt, khay lỗi, số bỏ lỡ và số còn lại. |
| **Nhiều vật cùng lúc** | Nhập 12 vật và bấm **Thử nhiều vật**. | Sáu vật cùng xuất hiện trên băng gắp. Robot lấy từng vật, ưu tiên vật sắp ra khỏi vùng gắp. Theo dõi **Đồng thời vùng gắp** để kiểm tra số vật hiện diện cùng lúc. |
| **Vùng đệm ùn tắc** | Chọn **Có vùng đệm · 1 giây**, bấm **Thử ùn tắc**. | Mô phỏng cấp 18 vật rồi tạm dừng khi sáu vật đã dồn trước tấm chặn trong suốt. Bấm **Chạy tiếp** để xem cảm biến và cơ cấu cấp lần lượt một vật. |
| **Cấp tự do quá tải** | Chọn **Cấp tự do · 1 giây**, nhập số vật và bấm **Thêm sản phẩm** nhiều lần trong khi chạy. | Vật mới lên băng khi có chỗ. Vật đạt đi qua vùng gắp trước khi robot kịp đón được ghi là **Bỏ lỡ lượt gắp**. |
| **Loại sản phẩm lỗi** | Bấm **Thử tay đẩy**, quan sát cảnh tạm dừng giữa hành trình, sau đó bấm **Chạy tiếp**. | Vật đỏ đi qua vùng gắp, tay đẩy đưa vật sang khay lỗi rồi thu về. **Đã vào khay lỗi** tăng khi vật thực sự tới khay. |
| **Dừng khẩn và phục hồi** | Trong phép thử tay đẩy, bấm **Dừng khẩn** giữa hành trình. Bấm **Khôi phục**, sau đó **Chạy tiếp**. | Robot, vật, tay đẩy và encoder giữ trạng thái khi dừng. Sau khi chạy tiếp, vật được ghi nhận đúng một lần vào khay lỗi. |
| **Đổi nhánh để tránh trụ** | Mở **Lập quỹ đạo**, thử một rồi hai trụ. | So sánh khoảng hở, biên kỳ dị và lý do một nhánh bị loại. |
| **So sánh PID và CTC** | Chạy hai lượt cùng tốc độ, quỹ đạo và tải, lần lượt chọn hai bộ điều khiển. | So sánh đồ thị sai số bám, đặc biệt là đoạn đồng tốc và thời điểm nhận tải. |

Một số phép thử có thể mở bằng cách thêm đuôi vào địa chỉ máy chủ đang chạy.

| Phép thử | Đuôi địa chỉ |
|---|---|
| Sản xuất tự động, lô mặc định | `?demo=san-xuat` |
| Sản xuất tự động có vật lỗi, lô mặc định | `?demo=san-xuat&loi=1` |
| Nhiều vật cùng lúc | `?demo=nhieu-vat#buffer` |
| Vùng đệm ùn tắc | `?demo=un-tac#buffer` |
| Tay đẩy loại sản phẩm lỗi | `?demo=day-loi` |

## 3. Cách trạm hoạt động

### Nhận dạng, encoder và cổ tay J4

- **Camera** ở đầu cấp, tại X = 530 mm, ngoài vùng quét của cánh tay. Ảnh RGB tổng hợp có kích thước **240 × 200 pixel** khi cấp tự do và **240 × 250 pixel** khi dùng vùng đệm. Tỷ lệ ảnh là **0,5 mm/pixel**. Thuật toán dùng vùng liên thông theo màu và mômen diện tích để đo tâm, hướng và dạng vật. Hướng chữ L được phân biệt theo hai chiều đối nhau. Chữ nhật có đối xứng 180°.
- **Encoder** tăng số xung khi băng tiến, với độ phân giải **0,1 mm/xung**. Vì băng tải chạy theo chiều −X, tọa độ dự báo từ mốc nhận dạng là $x=x_0-(n-n_0)p_e$. Xung tăng trong khi tọa độ X giảm. Camera cung cấp Y và hướng của vật.
- **Robot** dự báo điểm đón, tiếp cận và đồng tốc với băng trong **0,10 s** trước khi nâng. Bộ kiểm tra bắt gắp dùng sai số vị trí dưới **4 mm**, sai số vận tốc tương đối dưới **35 mm/s** và sai số hướng dưới **3°** khi bật nhận dạng.
- **J4** chỉnh hướng đầu gắp theo góc nhận dạng lúc tiếp xúc, sau đó đưa vật về hướng chuẩn **0°** trước khi thả. Tâm đặt TCP của khay A là **(190, −190, 125) mm**, khay B là **(320, −190, 125) mm**.
- **Tay đẩy loại lỗi** nhận vật ở X = 90 mm và đẩy theo +Y. Khi camera đánh dấu vật lỗi, bộ lập lịch bỏ vật đó khỏi hàng đợi gắp. Vật tiếp tục di chuyển đến tay đẩy trong khi robot gắp hàng đạt.

### Vùng đệm, điều tiết hàng và chu kỳ 1 giây

Vùng đệm là đoạn chờ dài **145 mm**, chứa tối đa **6 vật** xếp so le trước **một tấm chặn trong suốt**. Camera phân loại sản phẩm. Cảm biến ở chốt xác nhận vật đầu hàng đã tới vị trí cấp. Bấm **Xem cận cảnh** để nhìn cụm hàng và cơ cấu cấp. Hàng vượt sức chứa chờ ở đầu cấp đến khi có khoảng trống.

- **Cấp có vùng đệm** cho từng vật qua khi robot rảnh và vùng nhận còn chỗ. Chốt hạ để cấp vật đầu tiên, sau đó nâng lại khi cơ cấu cấp thu về.
- **Thử nhiều vật** mở chốt cho cả nhóm, tối đa sáu vật, đi vào băng gắp. Robot xử lý từng vật theo thứ tự vật sắp hết tầm với. Trạm giảm tốc băng gắp để giữ các vật còn lại trong cửa sổ gắp. Nhóm tiếp theo đi qua khi nhóm hiện tại đã xử lý xong.
- **Chạy sản xuất tự động** điều tiết băng gắp theo khoảng cách còn lại đến mép vùng gắp và số lượt robot phải xử lý. Trạm chạy đến khi lô hoàn tất. Nếu bật **Có sản phẩm lỗi**, cứ vật thứ tám có màu ngoài mẫu hợp lệ để camera phát hiện.
- **Cấp tự do** cho phép người vận hành thêm vật bất kỳ lúc nào. Băng chạy liên tục. Khi cấp nhanh hơn năng lực xử lý trong vùng gắp, vật đạt có thể đi qua và được ghi nhận là bỏ lỡ.

Tốc độ băng cấp mặc định là **0,09 m/s**, chỉnh được từ **0,05 đến 0,14 m/s** khi trạm sẵn sàng. **Tốc độ cánh tay cơ sở** điều chỉnh từ **80–125%** và áp dụng từ lượt kế tiếp nếu đang chạy. Trước khi lập lượt gắp, hệ thống cộng số vật còn có thể gắp và số vật đang chờ cấp. Với 3–5 vật đang chờ, tốc độ đề xuất tăng 10 điểm phần trăm. Từ 6 vật trở lên, tốc độ đề xuất tăng 25 điểm phần trăm, tối đa 125%. Nếu quỹ đạo ở mức tăng tốc không khả thi, hệ thống thử lại ở tốc độ cơ sở.

**Chu kỳ 1,00 s** tính từ lúc robot bắt đầu tiếp cận đến khi trở về tư thế chờ. Chỉnh tốc độ cánh tay thay đổi cách phân bổ thời gian giữa các chặng trong chu kỳ. **Thời gian lô** gồm thêm thời gian cấp, chờ vật vào tầm gắp và loại sản phẩm lỗi.

## 4. Động học, workspace và quỹ đạo

Bốn khớp lần lượt là quay vai J1, quay khuỷu J2, trượt đứng J3 và quay cổ tay J4. Gốc tọa độ đặt tại tâm đế, trục Z hướng lên. Mã tính toán dùng SI. Giao diện quy đổi độ dài sang mm và góc sang độ.

| Khớp | Giới hạn | Thông số hình học | Giá trị |
|---|---:|---|---:|
| J1 · Vai | −135° đến +135° | Chiều cao vai $H_0$ | 300 mm |
| J2 · Khuỷu | −140° đến +140° | Tay 1, $L_1$ | 250 mm |
| J3 · Trượt | 0–150 mm | Tay 2, $L_2$ | 200 mm |
| J4 · Cổ tay | −180° đến +180° | Đầu gắp, $L_4$ | 50 mm |

### Bảng Denavit–Hartenberg chuẩn

Mỗi hàng biểu diễn phép biến đổi từ hệ $\{i-1\}$ sang hệ $\{i\}$ theo thứ tự $R_z(\theta_i)T_z(d_i)T_x(a_i)R_x(\alpha_i)$.

| Hàng | $\theta_i$ (rad) | $d_i$ (m) | $a_i$ (m) | $\alpha_i$ (rad) | Ý nghĩa |
|---|---:|---:|---:|---:|---|
| 1 | $q_1$ | 0,300 | 0,250 | 0 | Quay vai, lên chiều cao $H_0$ và đi dọc tay 1. |
| 2 | $q_2$ | 0 | 0,200 | $\pi$ | Quay khuỷu, đi dọc tay 2 và lật trục Z cục bộ xuống. |
| 3 | 0 | $q_3$ | 0 | 0 | Trượt theo trục Z cục bộ, nên $q_3$ tăng thì đầu gắp hạ. |
| 4 | $q_4$ | 0,050 | 0 | 0 | Quay cổ tay quanh trục hướng xuống và dịch đến TCP. |

Đặt $b=q_1+q_2$. Vị trí TCP và góc yaw $\psi$ theo hệ đế được tính bằng

$$
\begin{aligned}
x &= L_1\cos q_1+L_2\cos b,\\
y &= L_1\sin q_1+L_2\sin b,\\
z &= H_0-q_3-L_4,\qquad \psi=b-q_4 .
\end{aligned}
$$

### Động học ngược và chọn nhánh

Với TCP mục tiêu, tính $c_2=(x^2+y^2-L_1^2-L_2^2)/(2L_1L_2)$. Khi $|c_2|\leq1$, giải hai nhánh bằng hai dấu của căn.

$$
\begin{aligned}
q_2 &= \mathrm{atan2}(\pm\sqrt{1-c_2^2},c_2),\\
q_1 &= \mathrm{atan2}(y,x)-\mathrm{atan2}(L_2\sin q_2,L_1+L_2c_2),\\
q_3 &= H_0-L_4-z,\qquad q_4=q_1+q_2-\psi .
\end{aligned}
$$

$|c_2|>1$ loại mục tiêu theo hình học phẳng. Các nghiệm còn lại phải qua giới hạn từng khớp. Trong mô phỏng, **Elbow-up** có $q_2<0$ và **Elbow-down** có $q_2>0$. Ví dụ, $q=(30^\circ,-60^\circ,80\ \mathrm{mm},45^\circ)$ cho TCP **(389,711 mm, 25,000 mm, 170,000 mm)** và yaw **−75°**. Nhánh còn lại xấp xỉ **(−22,659°, 60°, 80 mm, 112,341°)** và cho cùng vị trí, cùng hướng.

Bộ lập quỹ đạo đánh giá hai nhánh theo giới hạn khớp và truyền động, biên kỳ dị $|\sin q_2|\geq0{,}12$ và khoảng hở tối thiểu **5 mm** với trụ cản. Trong các nhánh khả thi, người dùng có thể chọn tiêu chí **tổng hành trình góc** của J1, J2, J4 hoặc **công cơ học tuyệt đối** $\int\sum_i |u_i\dot q_i|\,dt$. Công cơ học tính theo mô hình khớp, đơn vị J. Robot giữ nhánh đã chọn trong suốt lượt gắp để tránh đi qua $q_2=0$.

### Workspace và hai dấu −1 trong Jacobian

TCP có cao độ **100–250 mm** và bán kính phẳng **160,9–450 mm** tính từ trục đế. Vành **160,9–270,3 mm** phủ đủ 360°. Xa hơn, giới hạn quay vai thu hẹp vùng tiếp cận phía sau đế. Bật **Vùng làm việc** và dùng góc **Từ trên** để thấy vùng khuyết.

Jacobian giảm gọn ánh xạ vận tốc khớp sang $[\dot x,\dot y,\dot z,\dot\psi]^\mathsf{T}$.

$$
J_r =
\begin{bmatrix}
-y & -L_2\sin b & 0 & 0\\
x & L_2\cos b & 0 & 0\\
0 & 0 & -1 & 0\\
1 & 1 & 0 & -1
\end{bmatrix},
\qquad \det J_r=L_1L_2\sin q_2 .
$$

- **Hàng 3** có $-1$ ở cột J3 vì tăng $q_3$ làm giảm độ cao $z$.
- **Hàng 4** có $-1$ ở cột J4 vì trục quay cổ tay hướng xuống. Tăng $q_4$ làm giảm yaw $\psi$ đo quanh +Z của đế.
- Trong giới hạn J2, **$q_2=0$** là cấu hình kỳ dị. Khi tay duỗi thẳng, TCP mất khả năng tạo vận tốc tức thời theo phương bán kính.

### Đa thức bậc năm và S-curve

**Đa thức bậc năm** khớp vị trí, vận tốc và gia tốc ở hai đầu mỗi chặng. Nhờ đó bộ lập quỹ đạo có thể đưa đầu gắp vào pha đồng tốc ở đúng vận tốc của vật. **S-curve bảy đoạn** giới hạn độ giật (jerk) cho các chặng nghỉ–nghỉ. Đoạn chuyển vào và ra khỏi pha bám băng vẫn dùng đa thức bậc năm. Mục **Bậc ba và S-curve** so sánh jerk và mức thay đổi mô-men hoặc lực với cùng đầu mút, thời lượng và tải.

## 5. Động lực học và điều khiển PID/CTC

Lệnh truyền động là $u=M(q)\ddot q+c(q,\dot q)+G(q)$. J1, J2 và J4 nhận mô-men tính bằng N·m. J3 nhận lực tính bằng N. Chiều dương J3 hướng xuống nên lực bù trọng lực có dấu âm.

| Bộ điều khiển | Cách làm | Dùng để kiểm tra |
|---|---|---|
| **PID + bù trọng lực** | Tính lệnh từ sai số khớp và thêm bù trọng lực danh định. | Ảnh hưởng của phản hồi tích phân và sai số khi có tải đột ngột. |
| **Computed Torque Control (CTC)** | Tính lệnh từ động lực học danh định, gia tốc tham chiếu và phản hồi sai số. | Khả năng bám khi mô hình phù hợp và độ nhạy khi tải thực thay đổi. |

## 6. CAD, MATLAB và Simscape

Kho GitHub này cung cấp bản web. Các mô hình cơ khí, tệp MATLAB và báo cáo nằm trong bộ hồ sơ đồ án **KT ROBOT**.

| Nguồn | Tệp hoặc công cụ | Kết quả |
|---|---|---|
| **Inventor Professional 2025** | `cad/SCARA_layout.iam` và năm cụm STEP trong `cad/` | Hình học cụm đế, tay 1, tay 2 và dẫn hướng, khâu trượt, đầu gắp. |
| **MATLAB R2025a** | `test_verify.m`, sử dụng tham chiếu từ `scara_traj.m` | Kiểm tra FK/IK, quỹ đạo tham chiếu và đồ thị vị trí, vận tốc, gia tốc của bốn khớp. |
| **Simscape Multibody** | `SCARA_Inverse.slx` | Động lực học ngược. Áp quỹ đạo khớp đã biết để tìm mô-men J1, J2, J4 và lực J3 cần thiết. |
| **Simscape Multibody** | `SCARA_Forward.slx` | Động lực học thuận. PID hoặc CTC cấp mô-men/lực. Mô hình tính chuyển động thực của khớp và TCP để đo sai số bám. |
| **Kết quả bài tập lớn** | `tracking_results.csv`, `inverse_effort.csv` và `Bao_cao_do_an_SCARA_EE3065.docx` | Bảng sai số, đỉnh mô-men/lực, hình minh họa và thuyết minh. |

Simscape đọc năm STEP bằng các khối **File Solid** và ghép chúng theo chuỗi khớp RRPR. Mở thư mục **KT ROBOT** trong MATLAB rồi chạy các lệnh dưới đây để xem quỹ đạo tham chiếu, đồ thị TCP từ Forward và lực J3 từ Inverse.

```matlab
test_verify

forward = sim('SCARA_Forward');
tcp = forward.tcpPosition;
xyz = squeeze(tcp.Data);
if ~tcp.IsTimeFirst
    xyz = xyz.';
end
figure;
plot(tcp.Time, xyz);
legend('X', 'Y', 'Z');
xlabel('Thời gian (s)');
ylabel('Vị trí TCP (m)');
grid on;

inverse = sim('SCARA_Inverse');
effort = inverse.jointU;
values = squeeze(effort.Data);
if ~effort.IsTimeFirst
    values = values.';
end
figure;
plot(effort.Time, values(:,3));
xlabel('Thời gian (s)');
ylabel('Lực J3 (N)');
grid on;
```

Dùng `open_system('SCARA_Forward')` hoặc `open_system('SCARA_Inverse')` để xem sơ đồ khối. Đuôi **`.slx`** là tệp mô hình. Đuôi **`.slxc`** là bộ nhớ đệm do Simulink tạo trong quá trình chạy. Hàm `run_multibody` chạy bộ ca PID/CTC với tải 0 và 1,5 kg. Kịch bản đối chiếu Simscape dùng băng theo **+X**, tốc độ 0,09 m/s và pha đồng tốc **0,30 s**.

| Tải khi gắp | PID · RMS sai số TCP | CTC · RMS sai số TCP | Inverse · Đỉnh lực J3 |
|---|---:|---:|---:|
| 0 kg | 0,742 mm | 0,000945 mm | 10,904 N |
| 1,5 kg | 1,397 mm | 2,062 mm | 27,896 N |

Trong các ca đã thử, CTC có RMS thấp hơn ở tải danh định. Ở ca gắp tải 1,5 kg trong khi bộ điều khiển vẫn giữ mô hình danh định, PID cho RMS thấp hơn. Chỉ số phụ thuộc vào mô hình, hệ số điều khiển và kịch bản tải.

## 7. Kết quả kiểm chứng bản web

Các ca sau dùng cùng CTC, tải 1,5 kg, tốc độ tay cơ sở 100% và tốc độ băng cấp 0,09 m/s. Hai ca 12 vật có cùng thành phần hàng. Chu kỳ mỗi lượt gắp đo được **1,00 s**.

| Ca thử | Khay A | Khay B | Khay lỗi | Bỏ lỡ | Còn lại | Thời gian lô | Năng suất hàng đạt |
|---|---:|---:|---:|---:|---:|---:|---:|
| Thử nhiều vật · 12 vật đạt | 6 | 6 | 0 | 0 | 0 | 19,360 s | 37,2 vật/phút |
| Sản xuất tự động · 12 vật đạt | 6 | 6 | 0 | 0 | 0 | 16,588 s | 43,4 vật/phút |
| Sản xuất tự động · 24 vật, có lỗi | 12 | 9 | 3 | 0 | 0 | 30,018 s | 42,0 vật/phút |

Trong ca 24 vật, tay đẩy loại sản phẩm số **8, 16 và 24**. Năng suất hàng đạt là tổng số vào A và B chia cho thời gian lô, quy đổi ra vật/phút. Để kiểm tra kết quả, cộng **A + B + khay lỗi + bỏ lỡ + còn lại** và đối chiếu với số đã yêu cầu.

Phép thử ùn tắc giữ sáu vật trước chốt và 12 vật chờ cấp. Sau khi chạy tiếp, cả 18 vật được gắp. Phép thử dừng khẩn giữa hành trình đẩy cho kết quả hai vật vào khay đạt, một vật vào khay lỗi và không bỏ lỡ.

Có thể chạy **bộ kiểm thử JavaScript** trong thư mục dự án bằng `node --test`. Bộ kiểm thử bao phủ động học, chạy tay theo tọa độ, quỹ đạo đón vật, ảnh giả lập, vùng đệm, xử lý nhiều vật, tay đẩy và thống kê cuối lô.

**Khi bảo vệ đồ án**, có thể dùng phép thử nhiều vật để giải thích cách trạm tự xử lý một lô. Chỉ số **Đồng thời vùng gắp** xác nhận có nhiều vật trên băng. Bộ đếm từng khay cho biết kết quả phân loại. Bật **Nhận dạng và căn hướng q4** để đối chiếu góc vật trong ảnh, góc đầu gắp lúc tiếp xúc và hướng chuẩn khi đặt.

Các số đo trên thuộc mô hình mô phỏng với khâu cứng, ảnh đã hiệu chuẩn và gắp lý tưởng. Để áp dụng chu kỳ 1 giây cho robot thật, cần đối chiếu giới hạn động cơ, khả năng giữ vật, độ trễ cảm biến và thời gian đáp ứng của cơ cấu cấp. Đồ thị jerk và mô-men đánh giá sự thay đổi lệnh truyền động trong mô hình. Đánh giá độ rung cơ khí cần mô hình đàn hồi hoặc phép đo.

## 8. Tệp chính của bản web

| Tệp | Vai trò |
|---|---|
| `start_scara.py`, `Start-SCARA.bat`, `serve.py`, `build_offline.py` | Khởi động Python, tạo bản HTML từ thư mục `dist/` và hỗ trợ chạy máy chủ HTTP cục bộ. |
| `dist/index.html`, `dist/app.mjs` | Giao diện vận hành và kết nối các khối mô phỏng. |
| `dist/simulation.mjs` | Động học, động lực học, điều khiển và chu kỳ đón vật. |
| `dist/trajectory.mjs`, `dist/collision.mjs` | Nội suy quỹ đạo và kiểm tra khoảng hở quanh trụ. |
| `dist/vision.mjs`, `dist/vision-panel.mjs` | Ảnh RGB tổng hợp, nhận dạng và hiển thị kết quả phân loại. |
| `dist/scene.mjs`, `dist/workspace.mjs` | Cảnh 3D và vùng làm việc của đầu gắp. |
| `dist/telemetry.mjs`, `dist/charts.html` | Đồ thị, dữ liệu CSV và trang xem riêng đồ thị. |
| `test/` | Kiểm thử tự động của bản web. |
