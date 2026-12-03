# SCARA Lab — Robot gắp và phân loại vật trên băng tải

**Bài tập lớn Kỹ thuật Robot (EE3065)** · Mô phỏng tương tác 3D · Robot SCARA 4 bậc tự do (RRPR)

[**Tải SCARA Lab để chạy bằng Python**](https://github.com/chanhhoang-1806/SCARA-Lab/archive/refs/heads/main.zip)

SCARA Lab mô phỏng một trạm gắp vật trên **băng tải luôn chuyển động trong chu kỳ tự động**. Robot dùng ảnh nhìn từ trên để nhận biết tâm, góc và màu của vật. Encoder cập nhật vị trí dọc băng tải. Đầu gắp tiếp cận, đồng tốc với vật, nâng lên, rồi dùng khớp cổ tay q4 để đặt vật đúng hướng vào khay theo loại.

## 1. Mục tiêu bài tập lớn

- Tính vị trí, hướng và vận tốc đầu gắp từ bốn biến khớp của SCARA. Dùng động học ngược giải tích để kiểm tra hai nhánh khuỷu trước khi chạy.
- Mô tả vùng làm việc theo giới hạn khớp và nhận biết cấu hình kỳ dị bằng Jacobian.
- Lập quỹ đạo đón vật chuyển động, thỏa giới hạn vị trí, vận tốc, gia tốc và khoảng hở với trụ cản.
- Quan sát ảnh giả lập, vai trò của q4, tác động của tải và các tín hiệu PID/CTC trên cùng một mô hình.
- Kiểm chứng từng khâu bằng mã kiểm thử, đồ thị theo thời gian và dữ liệu CSV.

Kho mã chứa bản mô phỏng web và hướng dẫn chạy cục bộ. Phần **Thông số & kết quả** trên web trình bày cả kết quả đối chiếu từ giai đoạn Simscape Multibody của bài tập lớn.

## 2. Cách chạy và trình diễn

Trên Windows cần **Python 3.9 trở lên** và trình duyệt hỗ trợ WebGL.

1. Tải **Code → Download ZIP**, sau đó **giải nén toàn bộ** dự án.
2. Trong thư mục đã giải nén, bấm đúp **`Start-SCARA.bat`**. Giữ cửa sổ lệnh mở trong khi sử dụng.
3. Trang tự mở tại địa chỉ được in sau `SCARA Lab:`. Máy chủ thử cổng 8082, rồi 8765, rồi chọn cổng trống nếu cần. Nếu trình duyệt chưa mở, sao chép đúng địa chỉ mà cửa sổ lệnh in ra. Sau khi đóng cửa sổ lệnh, chạy lại `Start-SCARA.bat` để mở phiên mới.
4. Bấm **Chạy tự động**. Mở **Nhận dạng & cổ tay q4** để xem tâm ảnh, góc vật, màu, hướng đầu gắp và số vật trong mỗi khay.
5. Dùng **Tạm dừng** để quan sát một pha cụ thể hoặc **Đặt lại mô phỏng** trước khi đổi tốc độ băng, loại vật, tải hay bố trí trụ.

Có thể chạy từ terminal bằng `python serve.py`. Để yêu cầu một cổng cụ thể, dùng `python serve.py 8083`. Nhấn **Ctrl+C** trong cửa sổ máy chủ để dừng. Địa chỉ `127.0.0.1` là địa chỉ trên máy của người đang chạy mô phỏng.

| Muốn trình diễn | Thao tác | Dấu hiệu cần quan sát |
|---|---|---|
| Gắp khi băng tải đang chạy | Chọn **Vận hành → Chạy tự động** | Vật tiếp tục dịch chuyển trong pha **Đồng tốc**. Đầu gắp đi cùng vật trước khi nâng. |
| Thử băng tải quá tải | Bấm **Thêm sản phẩm** nhiều lần hoặc nhập một số lượng lớn | Các vật chạy đồng thời trên băng. Robot tăng tốc ở lượt kế tiếp và thống kê vật bỏ lỡ lượt gắp. |
| Lấp đầy vùng đệm | Chọn **Có vùng đệm · 3 giây** và bấm **Thử ùn tắc** để cấp 18 vật | Mô phỏng tạm dừng khi đoạn chờ có đủ 6 vật. Bấm **Chạy tiếp** để quan sát robot nhận lần lượt từng vật. |
| Phân loại hai sản phẩm | Chọn **Hỗn hợp hai loại** tại mục **Vật gắp** | Chữ L xanh vào A, chữ nhật cam vào B. Hai bộ đếm tăng riêng. |
| Căn hướng bằng q4 | Chọn **Chữ L xanh · Khay A** hoặc **Chữ nhật cam · Khay B** | Xem góc vật trên ảnh, hướng đầu gắp và sai số góc khi thả. **Đổi lô vật** để thử góc khác. |
| Kiểm tra vùng làm việc | Bật **Vùng làm việc** hoặc chọn góc nhìn **Từ trên** | Thấy lỗ quanh đế, biên xa và phần vùng khuyết phía sau. |
| Chọn nhánh và tránh trụ | Bật **Lập quỹ đạo**, thử lần lượt một trụ, hai trụ và cấu hình chặn hai nhánh | Bảng báo nhánh khả thi, khoảng hở, chỉ số kỳ dị và lý do bị loại. |
| So sánh điều khiển | Chạy hai lượt với cùng loại vật, tốc độ và tải. Lần lượt chọn **PID + bù trọng lực** và **CTC** | So sánh đồ thị **Bám vật** và sai số tại pha đồng tốc. |
| Loại sản phẩm lỗi | Bấm **Thử tay đẩy** khi trạm sẵn sàng, hoặc chọn **Sản phẩm lỗi** rồi bấm **Thử lỗi** | Vật màu đỏ đi tới tay đẩy và được đẩy ngang vào khay lỗi. |
| Thử xử lý sự cố | Chọn **Mất tín hiệu kẹp** hoặc **Dừng khẩn** | Khi dừng khẩn, robot và encoder ngừng tiến. |

## 3. Mô hình SCARA, DH và vùng làm việc

Bốn bậc tự do gồm quay vai J1, quay khuỷu J2, trượt đứng J3 và quay cổ tay J4. Gốc tọa độ ở tâm đáy robot, trục Z hướng lên và băng tải đi theo −X. Chiều dương q3 làm đầu gắp đi xuống. Mã tính toán dùng m, rad, kg, s, N và N·m. Giao diện chuyển vị trí sang mm và góc sang độ.

| Thông số hình học | Giá trị | Khớp | Giới hạn |
|---|---:|---|---:|
| Chiều cao vai $H_0$ | 300 mm | J1, vai | −135° đến +135° |
| Chiều dài tay $L_1$ | 250 mm | J2, khuỷu | −140° đến +140° |
| Chiều dài tay $L_2$ | 200 mm | J3, trượt | 0–150 mm |
| Chiều dài đầu gắp $L_4$ | 50 mm | J4, cổ tay | −180° đến +180° |

### Denavit–Hartenberg chuẩn

Mỗi phép biến đổi dùng thứ tự $R_z(\theta_i)T_z(d_i)T_x(a_i)R_x(\alpha_i)$.

| Khâu | $\theta_i$ (rad) | $d_i$ (m) | $a_i$ (m) | $\alpha_i$ (rad) |
|---|---:|---:|---:|---:|
| 1 | $q_1$ | 0,300 | 0,250 | 0 |
| 2 | $q_2$ | 0 | 0,200 | $\pi$ |
| 3 | 0 | $q_3$ | 0 | 0 |
| 4 | $q_4$ | 0,050 | 0 | 0 |

Gọi TCP là điểm thao tác tại đầu gắp và $\psi$ là góc yaw của đầu gắp trong hệ đế. Động học thuận cho

$$
\begin{aligned}
x &= L_1\cos q_1 + L_2\cos(q_1+q_2),\\
y &= L_1\sin q_1 + L_2\sin(q_1+q_2),\\
z &= H_0-q_3-L_4,\qquad \psi = q_1+q_2-q_4 \pmod{2\pi}.
\end{aligned}
$$

Dấu trừ của $q_4$ đến từ phép xoay $\pi$ quanh X ở hàng DH thứ hai. Với TCP mục tiêu $(x,y,z,\psi)$, trước hết tính

$$
c_2=\frac{x^2+y^2-L_1^2-L_2^2}{2L_1L_2}.
$$

Khi $|c_2|\le1$, hai dấu của căn cho hai nghiệm khuỷu. Hàm `atan2(y, x)` trả về góc theo đúng góc phần tư.

$$
q_2=\mathrm{atan2}\bigl(\pm\sqrt{1-c_2^2},c_2\bigr)
$$

$$
q_1=\mathrm{atan2}(y,x)-\mathrm{atan2}\bigl(L_2\sin q_2,L_1+L_2c_2\bigr)
$$

Sau đó tính $q_3=H_0-L_4-z$ và $q_4=q_1+q_2-\psi$. Các nghiệm còn phải qua giới hạn từng khớp. Theo quy ước nhìn từ trên của mô phỏng, $q_2<0$ là **Elbow-up**, $q_2>0$ là **Elbow-down**.

Ví dụ $q=(30^\circ,-60^\circ,80\,\mathrm{mm},45^\circ)$ cho TCP $(389{,}711,\ 25{,}000,\ 170{,}000)\,\mathrm{mm}$ và yaw $-75^\circ$. Nghiệm khuỷu còn lại có $q_1\approx-22{,}659^\circ$, $q_2=60^\circ$, $q_3=80\,\mathrm{mm}$ và $q_4\approx112{,}341^\circ$, cho cùng TCP và yaw.

### Workspace và kỳ dị

Khi xét giới hạn khớp, TCP cách trục đế theo phương ngang **160,9–450 mm** và có cao độ **100–250 mm**. Bán kính thỏa $r^2=L_1^2+L_2^2+2L_1L_2\cos q_2$. Vành bán kính **160,9–270,3 mm** phủ đủ 360°. Ở xa hơn, giới hạn quay vai làm giảm các hướng có thể tiếp cận phía sau đế.

Jacobian giảm gọn $J_r$ ánh xạ vận tốc khớp sang $[\dot x,\dot y,\dot z,\dot\psi]^\mathsf{T}$. Với $b=q_1+q_2$, ta có

$$
J_r =
\begin{bmatrix}
-y & -L_2\sin b & 0 & 0\\
 x &  L_2\cos b & 0 & 0\\
 0 & 0 & -1 & 0\\
 1 & 1 & 0 & -1
\end{bmatrix},
\qquad \det J_r=L_1L_2\sin q_2.
$$

Trong giới hạn J2 của bài, kỳ dị xảy ra khi $q_2=0$. Ở tư thế duỗi thẳng đó, đầu gắp mất khả năng tạo vận tốc tức thời theo phương bán kính. Biên hình học của workspace và ràng buộc an toàn khi lập quỹ đạo được kiểm tra riêng.

## 4. Chu kỳ gắp trên băng tải

```mermaid
flowchart LR
    A["Ảnh nhìn từ trên"] --> B["Tâm, góc, hình dạng, màu"]
    B --> C{"Đúng loại sản phẩm?"}
    C -->|"Có"| D["Encoder cập nhật X"]
    C -->|"Không"| E["Băng tải đưa vật đến tay đẩy"]
    E --> J["Đẩy ngang vào khay lỗi"]
    D --> F["Chọn nhánh IK và đón vật"]
    F --> G["Đồng tốc 0,30 s rồi nâng"]
    G --> H["Căn hướng bằng q4"]
    H --> I["Thả vào khay A hoặc B"]
```

1. **Đo vật.** Khi thêm nhiều vật, camera nhận dạng từng vật lúc vật đi qua điểm quét. Ảnh RGB tổng hợp có kích thước **240 × 200 pixel** và tỷ lệ **0,5 mm/pixel**. Thuật toán tách vùng theo màu, chọn miền liên thông lớn nhất, rồi tính tâm và trục chính bằng mômen diện tích. Mômen bậc ba phân biệt hai hướng đối nhau của chữ L. Chữ nhật được xét theo đối xứng 180°.
2. **Cập nhật vị trí.** Chốt tọa độ và mốc encoder khi chụp ảnh. Bộ đếm $n$ tăng từ 0 theo quãng đường băng đã đi. Với mốc $n_0$ và độ phân giải $p_e=0{,}1\ \mathrm{mm/xung}$, tọa độ dọc băng ước lượng là $x=x_\mathrm{ảnh}-(n-n_0)p_e$ vì băng chạy theo −X. Ảnh cung cấp Y và yaw. Vật đạt được đưa vào hàng đợi gắp.
3. **Đón và đồng tốc.** Lập quỹ đạo tới điểm chạm dự đoán. Trong cửa sổ **0,30 s**, tham chiếu đầu gắp đi theo vật với cùng vận tốc dọc X. Mô hình kiểm tra sai số khoảng cách dưới 4 mm và sai số vận tốc tương đối dưới 35 mm/s tại lúc xác nhận gắp. Khi bật nhận dạng, còn kiểm tra sai số hướng dưới 3°.
4. **Nâng, căn hướng và thả.** Giữ độ lệch của vật so với đầu gắp trong suốt quá trình mang. Khi gắp, $\psi$ bám góc từ ảnh. Khi đặt, $\psi$ được đưa về hướng chuẩn **0°** của khay. Trong chế độ nhận dạng, bộ đếm chỉ tăng khi sai lệch đặt không vượt **4 mm và 3°**.

| Khay | Vật hợp lệ | Tâm đặt TCP trong hệ đế (X, Y, Z) |
|---|---|---|
| **A** | Chữ L màu xanh | (190, −190, 125) mm |
| **B** | Chữ nhật màu cam | (320, −190, 125) mm |

Hình dạng và màu phải khớp cùng một khay. Camera đặt ở đầu cấp tại X = 710 mm ở chế độ **Có vùng đệm** và X = 530 mm ở chế độ **Cấp tự do**. Vỏ camera và chân đỡ nằm ngoài vùng quét của robot. Vật đi theo chiều −X, từ đầu cấp qua vùng gắp đến đầu ra tại X = 52 mm.

Khi camera đánh dấu sản phẩm lỗi, vật chuyển đỏ trong cảnh 3D và rời hàng đợi gắp. Băng đưa vật tới trạm tay đẩy ở X = 90 mm. Tay đẩy chuyển động theo +Y để đẩy vật vào khay lỗi bên hông, rồi thu về. Robot vẫn có thể xử lý các vật đạt. Bộ đếm **Đã vào khay lỗi** tăng khi vật tới khay. Bộ đếm **Vật bị đánh dấu loại** bao gồm cả các trường hợp bị loại trong quá trình gắp.

**Thử tay đẩy** cấp một lô ba vật, đánh dấu một vật lỗi và mở góc **Khay lỗi**. Mô phỏng tạm dừng giữa hành trình đẩy. Bấm **Chạy tiếp** để xem vật vào khay và tay đẩy thu về. Có thể mở trực tiếp bài thử bằng cách thêm `?demo=day-loi` vào địa chỉ mô phỏng.

Cảnh 3D đánh dấu đường viền riêng trên mỗi khay và hiển thị vật vừa đặt gần nhất của khay đó.

Băng tải mặc định chạy **0,09 m/s** theo −X. Có thể chỉnh tốc độ từ **0,05 đến 0,14 m/s** ở trạng thái sẵn sàng. Tốc độ cánh tay cơ sở **80–125%** điều chỉnh lập quỹ đạo của robot. Nếu đổi khi đang chạy, giá trị mới áp dụng từ lượt kế tiếp. Vận tốc băng và thời gian bám 0,30 s vẫn theo thông số riêng. Trong chế độ **gắp cơ bản**, cấu hình danh định có các mốc chạm **2,69 s**, xác nhận gắp **2,99 s** và nhả **5,60 s**. Khi bật nhận dạng, các mốc thay đổi theo vị trí, hướng và khay đích.

**Thêm sản phẩm trực tiếp.** Bấm **Thêm sản phẩm** để đưa vật vào đầu băng và khởi động trạm nếu đang sẵn sàng. Mỗi lần bấm thêm một vật theo mặc định. Có thể nhập số lớn hơn hoặc bấm thêm khi đang chạy. Đầu cấp giữ khoảng cách tâm tối thiểu **60 mm** giữa hai vật liên tiếp, nên yêu cầu đến dồn dập sẽ được cấp ngay khi có khoảng trống. Các vật trên băng tiếp tục chạy trong lúc robot gắp và thả vật khác.

Chọn **Cấp tự do · 3 giây** và bấm **Chạy tự động** hoặc **Thêm sản phẩm** để chạy lô theo số lượng đã nhập. Robot ưu tiên vật đã nhận dạng đến trước và lập quỹ đạo dựa trên vị trí vật do encoder cập nhật. Mỗi lượt gắp đã lập quỹ đạo kéo dài **3,00 s** từ khi tiếp cận đến khi trở về tư thế chờ, trong đó có **0,30 s** đồng tốc. Thời gian đợi vật đến đủ gần được tính riêng. Băng chạy liên tục trong suốt lô. Vật đi qua vùng gắp trước khi có quỹ đạo 3 giây hợp lệ chuyển **màu xám**, tăng bộ đếm **Bỏ lỡ lượt gắp** rồi trôi tới đầu ra. Vật bị camera đánh dấu lỗi có màu đỏ và bộ đếm riêng. Băng dừng khi đã xử lý các vật được thêm và đầu ra đã thông. **Đặt lại mô phỏng** xóa lô đang chạy và cho phép đổi chế độ cấp.

Trước mỗi lượt gắp, hệ thống cộng số vật còn có thể gắp trên băng và số vật chờ khoảng trống ở đầu cấp. Với **3–5 vật**, tốc độ tăng **10 điểm phần trăm**. Từ **6 vật** trở lên, tốc độ tăng **25 điểm phần trăm**, tối đa **125%**. Khi còn **1–2 vật**, robot dùng tốc độ cơ sở.

**Vùng đệm và chu kỳ 3 giây.** Vùng đệm là đoạn chờ **dài 325 mm**, tô **màu vàng** trên băng tải 3D, từ camera ở X = 710 mm đến vạch nhả ở X = 385 mm. Đoạn chờ chứa **6 vật**, giữ khoảng cách tâm 60 mm. Bấm **Xem cận cảnh** để thấy hàng vật và vạch nhả. Khi robot sẵn sàng và có quỹ đạo, vật đầu hàng đi vào đoạn băng gắp đang chạy. Mô hình đầu cấp định hướng vật trong khoảng ±35° trước khi camera đo. Nếu bố trí trụ chặn đường gắp, hệ thống giữ vật lại. Nếu giác hút mất áp trước khi nhấc vật, hệ thống giữ vật để gắp lại sau khi khôi phục.

**Vật trong vùng đệm** đếm số vật đạt đang ở đoạn chờ so với sức chứa 6. **Hàng chờ gắp** hiển thị mỗi sản phẩm đang chờ trong lô theo thứ tự nhả. Ô vàng là vật đã lên băng tải. Các ô còn lại là vật hệ thống giữ ở đầu cấp để đưa lên băng khi có chỗ. Số ô giảm khi vật đầu hàng đi vào lượt gắp hoặc camera phát hiện sản phẩm lỗi. Với lô dài, dùng nút mũi tên để xem tiếp các ô chờ.

**Thử ùn tắc** thêm 18 vật và mở góc cận cảnh. Khi cả sáu vị trí trước vạch nhả đã đầy và còn vật chờ cấp, vùng đệm chuyển đỏ. Mô phỏng tạm dừng khi robot đang giữ một vật và vùng đệm đầy. Bấm **Chạy tiếp** để quan sát vật đầu hàng đi vào vùng gắp sau khi robot kết thúc lượt hiện tại.

Trong ca thử mặc định ở tốc độ băng **0,09 m/s**, lúc tạm dừng có **6 vật trong vùng đệm**, 11 vật ở đầu cấp và 1 vật robot đang giữ. Khi chạy tiếp, robot đặt đủ 18 vật trong các chu kỳ 3,00 giây. Bộ đếm **Bỏ lỡ lượt gắp** bằng 0.

Tấm chặn trong suốt nhô lên ở đầu vùng đệm khi vật tiến đến vị trí chờ. Tấm hạ xuống dưới mặt băng để vật đã được nhả hoặc sản phẩm lỗi đi qua. Góc **Xem cận cảnh** cho thấy tấm chặn và hàng vật phía sau.

Quỹ đạo rút gọn ghép chuyển động ngang và đứng. Bước tiếp cận kết thúc ở vận tốc băng. Khi chuyển tới khay, đầu gắp nâng và hạ liên tục trong cùng một chặng. Bộ lập quỹ đạo chỉ chấp nhận chu kỳ **3,00 s** khi quỹ đạo đạt giới hạn vị trí, vận tốc, gia tốc, mô-men hoặc lực và khoảng hở. Vùng đệm có thể kéo dài lượt gắp khi cấu hình cần thêm thời gian. Khi chọn **S-curve** ở chế độ cấp tự do, đoạn trở về tư thế chờ dùng S-curve và các đoạn nối với pha bám băng dùng đa thức bậc năm.

## 5. Lập quỹ đạo và chọn nhánh khuỷu

Bộ lập quỹ đạo thử thời điểm chạm trong cửa sổ còn gắp được. Với từng nhánh IK, nó kiểm tra giới hạn khớp, vận tốc, gia tốc, biên kỳ dị $|\sin q_2|\ge0{,}12$ và khoảng hở với trụ. Đường đi được lấy mẫu với bước không quá **4 ms** khi kiểm tra. Khoảng hở yêu cầu là **5 mm**.

Trong các nhánh khả thi, có thể chọn theo **tổng hành trình góc** của J1, J2, J4 hoặc **công cơ học tuyệt đối** $\int\sum_i|u_i\dot q_i|\,dt$. Công được tính trên mô hình khớp và có đơn vị J. Nhánh đang chạy được giữ trong cả lượt vì chuyển dấu $q_2$ liên tục sẽ đi qua kỳ dị.

Quỹ đạo mặc định dùng **đa thức bậc năm** để khớp vị trí, vận tốc và gia tốc ở đầu mút. Tùy chọn **S-curve bảy đoạn** áp dụng cho các chặng đi từ trạng thái nghỉ đến nghỉ. Đoạn chuyển tiếp vào và ra khỏi pha bám băng tải vẫn dùng đa thức bậc năm để khớp điều kiện biên của vật đang chạy. Bảng **Bậc ba và S-curve** so sánh các đường cùng hai đầu mút, thời lượng và tải qua jerk và bước nhảy mô-men hoặc lực.

## 6. Động lực học, PID và CTC

Mô hình dùng phương trình $u=M(q)\ddot q+c(q,\dot q)+G(q)$, trong đó $u=[\tau_1,\tau_2,F_3,\tau_4]^\mathsf{T}$. Khối trượt và phần đầu gắp có khối lượng danh định **0,90 kg**. Khi giữ vật, mô hình cộng tải đã chọn **0 hoặc 1,5 kg**. Vì q3 dương hướng xuống, thành phần bù trọng lực của J3 có dấu âm.

| Điều khiển | Cách tính lệnh | Điểm cần quan sát |
|---|---|---|
| **PID + bù trọng lực** | Cộng lệnh tỉ lệ, tích phân, vi phân theo sai số khớp và thành phần bù trọng lực danh định. Tích phân được hạn chế khi bão hòa. | Ảnh hưởng của phản hồi tích phân khi tải thay đổi ở lúc gắp. |
| **CTC** | Từ gia tốc tham chiếu và phản hồi vị trí, vận tốc, tính mô-men/lực qua mô hình động lực học danh định. | Sai số bám nhỏ khi mô hình phù hợp, và sai lệch khi tải thực thay đổi. |

Trình mô phỏng web giải trạng thái bằng **RK4**, bước tích phân tối đa **2 ms**. Tab **Đồ thị theo thời gian** hiển thị vị trí, vận tốc, gia tốc và sai số bám. Nút **CSV** xuất dữ liệu của phiên đang chạy.

### Kết quả đối chiếu trong bài tập lớn

Các số dưới đây thuộc các ca kiểm chứng **Simscape Multibody R2025a** đã ghi trong tab **Thông số & kết quả**. Chỉ số RMS đo độ lớn sai số vị trí TCP trong toàn chu kỳ.

| Tải khi gắp | PID · RMS TCP | CTC · RMS TCP | Đỉnh lực J3 từ động lực học ngược |
|---|---:|---:|---:|
| 0 kg | 0,742 mm | 0,000945 mm | 10,904 N |
| 1,5 kg | 1,397 mm | 2,062 mm | 27,896 N |

Với cấu hình đã thử, CTC cho RMS thấp hơn ở ca danh định. Khi xuất hiện tải 1,5 kg mà bộ điều khiển vẫn dùng mô hình danh định, PID cho RMS thấp hơn trong ca này. Kết quả phụ thuộc vào bộ hệ số điều khiển và kịch bản tải.

## 7. Kiểm chứng bản web

- `node --test` chạy **34 kiểm thử**, bao gồm FK/IK, đồng tốc, giới hạn chuyển động, nhận dạng ảnh, tay đẩy loại sản phẩm lỗi, vùng đệm chống bỏ sót, chu kỳ 3 giây và xử lý khi mất áp hoặc bị trụ chặn.
- Chạy bài thử với cấu hình mặc định của giao diện, **CTC, tải 1,5 kg, tay 100%, băng 0,09 m/s**, và hạt giống vật mặc định **3**. Trong **24 lượt đặt đầu tiên**, khay A nhận **9 vật chữ L xanh**, khay B nhận **15 vật chữ nhật cam**. Mô phỏng không ghi nhận vật bị loại hay sự cố. Sai số đặt lớn nhất khoảng **2,56 mm** về vị trí và **0,67°** về hướng.
- Khi trình diễn, có thể chọn riêng từng loại vật để kiểm tra bộ đếm khay tương ứng. Bấm **Thử tay đẩy** để quan sát việc loại vật lỗi sang khay riêng.

### Phép thử trạm loại sản phẩm lỗi

| Ca đã kiểm chứng | Thiết lập | Kết quả trong mô phỏng |
|---|---|---|
| Ba vật lỗi liên tiếp | Chạy lô 12 vật ở **Cấp tự do**, băng **0,14 m/s**. Đánh dấu lần lượt ba vật đầu là lỗi. | Tay đẩy hoàn tất ba lượt loại. Bộ đếm **Đã vào khay lỗi** tăng 3. Robot đặt 2 vật đạt và 7 vật đạt vượt qua vùng gắp, được ghi riêng là bỏ lỡ. |
| Dừng khẩn giữa hành trình đẩy | Bấm **Thử tay đẩy** để cấp lô 3 vật. Khi demo tạm dừng và tay đẩy đang vươn, bấm **Dừng khẩn**. Sau đó bấm **Khôi phục → Chạy tiếp**. | Khi dừng, tay đẩy, vật lỗi, các khớp robot và encoder giữ nguyên trạng thái. **Khôi phục** xóa lỗi, trạm đợi lệnh **Chạy tiếp**. Kết thúc lô, 1 vật vào khay lỗi đúng một lần, 2 vật vào khay đạt và 0 vật bỏ lỡ. |

### Đề xuất bổ sung cho trạm loại

- **Kẹt tay đẩy.** Giả lập tay đẩy không về vị trí gốc sau thời gian chờ. Tiêu chí đạt là trạm báo lỗi, giữ vật phía trước tay đẩy và chỉ cấp tiếp sau khi tay đẩy về gốc và người vận hành xác nhận khôi phục.
- **Khay lỗi đầy.** Đặt sức chứa thử là 3 vật. Khi khay đầy, hệ thống báo thay khay và giữ vật lỗi kế tiếp trước trạm đẩy. Tiếp tục sau khi xác nhận khay rỗng.

### Tệp chính

| Tệp | Vai trò |
|---|---|
| `Start-SCARA.bat`, `serve.py` | Khởi động trên Windows và phục vụ thư mục `dist/` bằng Python. |
| `dist/index.html`, `dist/styles.css`, `dist/app.mjs` | Giao diện và kết nối các phần điều khiển của web. |
| `dist/simulation.mjs` | Động học, Jacobian, động lực học, điều khiển và chu kỳ đón vật. |
| `dist/trajectory.mjs`, `dist/collision.mjs` | Nội suy và đánh giá khoảng hở quanh trụ. |
| `dist/vision.mjs`, `dist/vision-panel.mjs` | Ảnh RGB giả lập, nhận dạng và hiển thị kết quả phân loại. |
| `dist/scene.mjs`, `dist/workspace.mjs` | Cảnh 3D và vùng làm việc của đầu gắp. |
| `dist/telemetry.mjs`, `test/` | Đồ thị, xuất CSV và kiểm thử. |

## 8. Giới hạn mô hình và câu hỏi bảo vệ

Mô hình dùng các khâu cứng, hình học trụ cản và mô tả gắp lý tưởng. Ảnh tổng hợp có hiệu chuẩn cố định. Sai số của camera thật còn phụ thuộc ánh sáng, phối cảnh, nhiễu và che khuất. Kết quả jerk và mô-men dùng để so sánh quỹ đạo trong mô hình. Muốn đánh giá rung thực tế cần mô hình đàn hồi hoặc đo trên robot.

- **Vì sao phải đồng tốc trước khi nâng?** Chênh vận tốc giữa đầu gắp và vật sẽ làm lệch điểm tiếp xúc trong thời gian đóng kẹp.
- **Vì sao q4 vẫn cần thiết khi X, Y, Z đã đúng?** Vị trí TCP chưa xác định hướng. q4 chỉnh yaw để gắp theo góc vật và đặt về góc chuẩn của khay.
- **Vì sao cùng một TCP có hai nghiệm?** Tay 1 và tay 2 có thể gập khuỷu về hai phía của đường từ đế đến TCP. Khoảng hở và giới hạn khớp quyết định nghiệm dùng được.
- **Vì sao 450 mm vẫn thuộc vùng hình học nhưng cần tránh khi lập quỹ đạo?** Ở biên này, tay duỗi thẳng và Jacobian mất hạng nên robot khó điều khiển vận tốc theo hướng bán kính.
