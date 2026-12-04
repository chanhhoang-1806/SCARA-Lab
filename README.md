# SCARA Lab — Robot gắp và phân loại vật trên băng tải

**Bài tập lớn Kỹ thuật Robot (EE3065)** · Mô phỏng tương tác 3D · Robot SCARA 4 bậc tự do (RRPR)

[**Tải SCARA Lab để chạy bằng Python**](https://github.com/chanhhoang-1806/SCARA-Lab/archive/refs/heads/main.zip)

SCARA Lab mô phỏng một trạm SCARA gắp vật trên băng tải chuyển động. Camera nhìn từ trên để nhận biết tâm, góc và màu của vật. Encoder cập nhật vị trí dọc băng tải. Trạm có thể cấp từng vật qua vùng đệm hoặc chạy phép thử nhả cả nhóm vào vùng gắp. Đầu gắp tiếp cận, đồng tốc, nâng vật và dùng khớp cổ tay q4 để đặt đúng hướng vào khay theo loại. Một lượt gắp trong mô phỏng kéo dài **1,00 s**.

## 1. Mục tiêu bài tập lớn

- Tính vị trí, hướng và vận tốc đầu gắp từ bốn biến khớp của SCARA. Dùng động học ngược giải tích để kiểm tra hai nhánh khuỷu trước khi chạy.
- Mô tả vùng làm việc theo giới hạn khớp và nhận biết cấu hình kỳ dị bằng Jacobian.
- Lập quỹ đạo đón vật chuyển động, thỏa giới hạn vị trí, vận tốc, gia tốc và khoảng hở với trụ cản.
- Quan sát ảnh giả lập, vai trò của q4, tác động của tải và các tín hiệu PID/CTC trên cùng một mô hình.
- Tự động hóa thao tác nhận dạng, gắp đặt và loại sản phẩm theo lô. Đối chiếu chất lượng phân loại và năng suất của toàn trạm.
- Kiểm chứng từng khâu bằng mã kiểm thử, đồ thị theo thời gian và dữ liệu CSV.

Kho mã chứa bản mô phỏng web và hướng dẫn chạy cục bộ. Phần **Thông số & kết quả** trên web trình bày cả kết quả đối chiếu từ giai đoạn Simscape Multibody của bài tập lớn.

## 2. Cách chạy và trình diễn

Trên Windows cần **Python 3.9 trở lên** và trình duyệt hỗ trợ WebGL.

1. Tải **Code → Download ZIP**, sau đó **giải nén toàn bộ** dự án.
2. Trong thư mục đã giải nén, bấm đúp **`Start-SCARA.bat`**. Giữ cửa sổ lệnh mở trong khi sử dụng.
3. Trang tự mở tại địa chỉ được in sau `SCARA Lab:`. Máy chủ thử cổng 8082, rồi 8765, rồi chọn cổng trống nếu cần. Nếu trình duyệt chưa mở, sao chép đúng địa chỉ mà cửa sổ lệnh in ra. Sau khi đóng cửa sổ lệnh, chạy lại `Start-SCARA.bat` để mở phiên mới.
4. Bấm **Chạy tự động** để lần lượt cấp vật, hoặc nhập số lượng rồi bấm **Thêm sản phẩm** để chạy một lô. Mở **Nhận dạng & cổ tay q4** để xem tâm ảnh, góc vật, màu, hướng đầu gắp và số vật trong mỗi khay.
5. Dùng **Tạm dừng** để quan sát một pha cụ thể hoặc **Đặt lại mô phỏng** trước khi đổi tốc độ băng, loại vật, tải hay bố trí trụ.

Có thể chạy từ terminal bằng `python serve.py`. Để yêu cầu một cổng cụ thể, dùng `python serve.py 8083`. Nhấn **Ctrl+C** trong cửa sổ máy chủ để dừng. Địa chỉ `127.0.0.1` là địa chỉ trên máy của người đang chạy mô phỏng.

| Muốn trình diễn | Thao tác | Dấu hiệu cần quan sát |
|---|---|---|
| Vận hành một lô sản xuất | Trong **Phân loại theo lô**, nhập số lượng và bấm **Chạy sản xuất tự động**. Bật **Có sản phẩm lỗi** để xem trạm tự loại vật. | Trạm tự cấp hàng, đưa hàng đạt vào khay A/B, đẩy vật lỗi vào khay riêng và dừng khi hoàn tất. Bảng kết quả hiển thị **Thời gian lô**, **Năng suất hàng đạt** và **Robot hoạt động**. |
| Gắp khi băng tải đang chạy | Chọn **Vận hành → Chạy tự động** | Vật tiếp tục dịch chuyển trong pha **Đồng tốc**. Đầu gắp đi cùng vật trước khi nâng. |
| Thử băng tải quá tải | Chọn **Cấp tự do · 1 giây** rồi nhập nhiều vật và bấm **Thêm sản phẩm** | Quan sát vật được đặt vào khay, hoặc đi qua vùng gắp và tăng bộ đếm bỏ lỡ. |
| Phân loại nhiều vật cùng lúc | Trong **Phân loại theo lô**, nhập số lượng và bấm **Thử nhiều vật**. Cũng có thể chọn **Nhiều vật cùng lúc** tại mục **Sự cố mô phỏng** rồi bấm **Thử lỗi**. | Chốt mở để cả nhóm qua trong một lượt. Nhiều vật cùng nằm trên băng gắp và robot phân loại lần lượt. Theo dõi số vật vào mỗi khay và số bỏ sót. |
| Lấp đầy vùng đệm | Chọn **Có vùng đệm · 1 giây** và bấm **Thử ùn tắc** để cấp 18 vật | Mô phỏng tạm dừng khi 6 vật dồn trước chốt. Bấm **Chạy tiếp** và theo dõi **Cảm biến có vật**, **Đang cấp 1 vật** và số vật đã qua chốt. |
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
    B --> P{"Có vùng đệm?"}
    P -->|"Có"| Q["Cảm biến chốt báo có vật"]
    Q --> K{"Đang thử nhiều vật?"}
    K -->|"Có"| L["Mở chốt cho cả nhóm qua"]
    L --> M["Băng gắp giảm tốc, robot ưu tiên vật đi trước"]
    M --> C
    K -->|"Không"| R["Tay đẩy cấp một vật khi robot sẵn sàng"]
    R --> C{"Sản phẩm đạt?"}
    P -->|"Không"| C
    C -->|"Có"| D["Encoder cập nhật X"]
    C -->|"Không"| E["Băng tải đưa vật đến tay đẩy"]
    E --> J["Đẩy ngang vào khay lỗi"]
    D --> F["Chọn nhánh IK và đón vật"]
    F --> G["Đồng tốc rồi nâng"]
    G --> H["Căn hướng bằng q4"]
    H --> I["Thả vào khay A hoặc B"]
```

1. **Đo vật.** Khi thêm nhiều vật, camera nhận dạng từng vật lúc vật đi qua điểm quét. Ảnh RGB tổng hợp có kích thước **240 × 200 pixel** khi cấp tự do và **240 × 250 pixel** với vùng đệm hai hàng. Tỷ lệ là **0,5 mm/pixel**. Thuật toán tách vùng theo màu, chọn miền liên thông lớn nhất, rồi tính tâm và trục chính bằng mômen diện tích. Mômen bậc ba phân biệt hai hướng đối nhau của chữ L. Chữ nhật được xét theo đối xứng 180°.
2. **Cập nhật vị trí.** Chốt tọa độ và mốc encoder khi chụp ảnh hoặc khi vật ra khỏi vùng đệm. Bộ đếm $n$ tăng theo quãng đường băng đã đi. Với mốc $n_0$, tọa độ $x_0$ và độ phân giải $p_e=0{,}1\ \mathrm{mm/xung}$, tọa độ dọc băng ước lượng là $x=x_0-(n-n_0)p_e$ vì băng chạy theo −X. Ảnh cung cấp Y và yaw.
3. **Đón và đồng tốc.** Lập quỹ đạo tới điểm chạm dự đoán. Trong lượt 1 giây, đầu gắp đồng tốc với vật trong **0,10 s** trước khi nâng. Mô hình kiểm tra sai số khoảng cách dưới 4 mm và sai số vận tốc tương đối dưới 35 mm/s tại lúc xác nhận gắp. Khi bật nhận dạng, còn kiểm tra sai số hướng dưới 3°.
4. **Nâng, căn hướng và thả.** Giữ độ lệch của vật so với đầu gắp trong suốt quá trình mang. Khi gắp, $\psi$ bám góc từ ảnh. Khi đặt, $\psi$ được đưa về hướng chuẩn **0°** của khay. Trong chế độ nhận dạng, bộ đếm chỉ tăng khi sai lệch đặt không vượt **4 mm và 3°**.

| Khay | Vật hợp lệ | Tâm đặt TCP trong hệ đế (X, Y, Z) |
|---|---|---|
| **A** | Chữ L màu xanh | (190, −190, 125) mm |
| **B** | Chữ nhật màu cam | (320, −190, 125) mm |

Hình dạng và màu phải khớp cùng một khay. Camera đặt ở đầu cấp tại X = 530 mm. Vỏ camera và chân đỡ nằm ngoài vùng quét của robot. Vật đi theo chiều −X, từ đầu cấp qua vùng gắp đến đầu ra tại X = 52 mm.

Khi camera đánh dấu sản phẩm lỗi, vật chuyển đỏ trong cảnh 3D và rời hàng đợi gắp. Băng đưa vật tới trạm tay đẩy ở X = 90 mm. Tay đẩy chuyển động theo +Y để đẩy vật vào khay lỗi bên hông, rồi thu về. Robot vẫn có thể xử lý các vật đạt. Bộ đếm **Đã vào khay lỗi** tăng khi vật tới khay. Bộ đếm **Vật bị đánh dấu loại** bao gồm cả các trường hợp bị loại trong quá trình gắp.

**Thử tay đẩy** cấp một lô ba vật, đánh dấu một vật lỗi và mở góc **Khay lỗi**. Mô phỏng tạm dừng giữa hành trình đẩy. Bấm **Chạy tiếp** để xem vật vào khay và tay đẩy thu về. Có thể mở trực tiếp bài thử bằng cách thêm `?demo=day-loi` vào địa chỉ mô phỏng.

Cảnh 3D đánh dấu đường viền riêng trên mỗi khay và hiển thị vật vừa đặt gần nhất của khay đó.

Băng tải mặc định chạy **0,09 m/s** theo −X. Có thể chỉnh tốc độ từ **0,05 đến 0,14 m/s** ở trạng thái sẵn sàng. Núm **Tốc độ cánh tay cơ sở** từ **80–125%** điều chỉnh thời gian các chặng trong lượt gắp. Nếu đổi khi đang chạy, giá trị mới áp dụng từ lượt kế tiếp.

**Thêm sản phẩm trực tiếp.** Bấm **Thêm sản phẩm** để cấp số lượng đã nhập và khởi động trạm nếu đang sẵn sàng. Có thể bấm thêm khi đang chạy. Vật được đưa lên đầu băng ngay khi còn chỗ. Những vật còn lại chờ cấp theo thứ tự yêu cầu.

**Cấp tự do.** Robot ưu tiên vật đã nhận dạng đến trước và lập quỹ đạo dựa trên vị trí từ encoder. Băng chạy liên tục trong lô. Vật đi hết cửa sổ gắp trước khi robot đón được chuyển **màu xám** và tăng bộ đếm **Bỏ lỡ lượt gắp**. Vật bị camera đánh dấu lỗi có màu đỏ và bộ đếm riêng. **Đặt lại mô phỏng** xóa lô hiện tại và cho phép đổi chế độ cấp.

Trước mỗi lượt gắp, hệ thống cộng số vật còn có thể gắp trên băng và số vật chờ khoảng trống ở đầu cấp. Với **3–5 vật**, tốc độ tăng **10 điểm phần trăm**. Từ **6 vật** trở lên, tốc độ tăng **25 điểm phần trăm**, tối đa **125%**. Khi còn **1–2 vật**, robot dùng tốc độ cơ sở.

**Cấp có vùng đệm.** Đoạn chờ **dài 145 mm** chứa tối đa **6 vật**. Bấm **Xem cận cảnh** để thấy cụm vật dồn sát, so le và xoay lệch trước **một tấm chặn trong suốt**. Cảm biến tại chốt báo có vật đầu hàng. Khi robot rảnh và vùng nhận còn trống, hệ thống giữ phần hàng phía sau, hạ chốt và cho một hành trình tay đẩy đưa đúng một vật sang băng gắp. Sau đó chốt nâng lên, tay đẩy thu về và vật kế tiếp tiến tới cảm biến. Camera phân loại vật, còn cảm biến ở chốt xác nhận sự hiện diện. Sản phẩm lỗi đã qua chốt tiếp tục tới tay đẩy loại ở cuối băng. Nếu bố trí trụ chặn đường gắp hoặc mất áp hút, hệ thống giữ vật đạt để xử lý sau khi khôi phục.

**Vật trong vùng đệm** đếm số sản phẩm đang ở đoạn chờ so với sức chứa 6. **Hàng chờ gắp** phân biệt vật đã lên băng và vật đang chờ cấp. Vật đã lên băng được đánh dấu bằng ô màu. Tín hiệu cảm biến, trạng thái tay đẩy và bộ đếm **Đã cấp qua chốt** cho biết kết quả từng lần cấp. Với lô dài, dùng nút mũi tên để xem tiếp các ô chờ.

**Thử ùn tắc** thêm 18 vật và mở góc cận cảnh. Vùng đệm chuyển đỏ khi 6 vật đã dồn trước chốt và mô phỏng tạm dừng. Bấm **Chạy tiếp** để xem tay đẩy đưa vật đầu hàng qua chốt. Có thể mở trực tiếp cảnh này bằng cách thêm `?demo=un-tac#buffer` vào địa chỉ mô phỏng.

**Thử nhiều vật** chạy một lô riêng từ **2 vật**, mặc định **12 vật**, từ lúc trạm sẵn sàng hoặc sau khi lô có vùng đệm và nhận dạng trước đó đã hoàn tất. Lô gồm cả chữ L xanh và chữ nhật cam. Chốt mở một lần cho cả nhóm, tối đa **6 vật**, cùng di chuyển sang băng gắp. Chốt đóng sau khi cả nhóm qua hết. Bộ điều khiển giảm tốc băng gắp để các vật còn lại tiếp tục di chuyển trong tầm với, đồng thời ưu tiên vật gần cuối vùng gắp. Robot dùng encoder của băng gắp để đồng tốc khi lấy từng vật. Nhóm sau qua chốt khi băng gắp đã xử lý xong nhóm trước. Bấm **Thêm sản phẩm** trong lúc thử để tăng số vật của lô. Có thể mở trực tiếp phép thử bằng `?demo=nhieu-vat#buffer`.

Trong lúc thử, **Đồng thời vùng gắp** ghi số vật lớn nhất từng cùng có mặt trên băng gắp. Theo dõi thêm vận tốc **Băng gắp** và **Encoder băng gắp**. Khi kết thúc, đối chiếu tổng số vào **khay A**, **khay B**, **khay lỗi**, số **bỏ lỡ** và số **còn chờ** với số yêu cầu. Với lô 12 sản phẩm đạt, mục tiêu là **A + B = 12**, bỏ lỡ **0** và còn chờ **0**. Nếu chủ động đánh dấu vật lỗi, vật đó sẽ được tính khi tay đẩy đưa vào khay lỗi.

**Chu kỳ robot 1,00 s.** Đồng hồ tính từ lúc robot bắt đầu tiếp cận tới khi về tư thế chờ. Thời gian cấp qua chốt, chờ vật vào tầm gắp và loại vật lỗi nằm ngoài chu kỳ robot. Bước tiếp cận kết thúc ở vận tốc băng. Khi chuyển tới khay, đầu gắp nâng và hạ liên tục trong cùng một chặng. Bộ lập quỹ đạo kiểm tra giới hạn khớp, vận tốc, gia tốc, mô-men, lực và khoảng hở với trụ. Cấu hình 1 giây dùng giới hạn truyền động của mô hình web. Với máy thực, cần đối chiếu mô-men động cơ, tải, khả năng giữ của giác hút và thời gian đóng mở của cơ cấu cấp.

### Vận hành tự động theo lô

Người vận hành nhập số lượng rồi bấm **Chạy sản xuất tự động**. Trạm tự cấp vật hỗn hợp, chụp ảnh phân loại, theo dõi vị trí bằng encoder và xếp lịch gắp theo thứ tự vật sắp ra khỏi tầm gắp. Robot đặt chữ L xanh vào khay A và chữ nhật cam vào khay B. Tay đẩy nhận vật lỗi sau vùng gắp. Trạm dừng khi lô đã đi hết dây chuyền. Khi sự cố làm trạm dừng, bảng trạng thái hiển thị nguyên nhân và chờ người vận hành xác nhận khôi phục.

Bộ lập lịch thay đổi tốc độ băng gắp dựa trên khoảng cách còn lại đến biên vùng gắp và số lượt robot cần để xử lý hàng chờ. Trạm bỏ các khoảng chờ dùng để quan sát cụm ở chế độ **Thử nhiều vật**. Mỗi lượt gắp và đặt vẫn kéo dài 1,00 s trong mô phỏng.

Khi bật **Có sản phẩm lỗi**, cứ vật thứ 8 của lô có màu đỏ ngoài mẫu nhận dạng hợp lệ. Camera xử lý ảnh RGB để loại sản phẩm đó tự động. Có thể mở trực tiếp lô mặc định bằng `?demo=san-xuat`, hoặc dùng `?demo=san-xuat&loi=1` để chạy lô có sản phẩm lỗi.

Bảng kết quả đo **Thời gian lô** từ lúc khởi động đến lúc hết vật, gồm thời gian cấp hàng và xử lý vật lỗi. **Năng suất hàng đạt** bằng số vật vào đúng khay A/B chia cho thời gian của lô, quy đổi ra vật/phút. **Robot hoạt động** cho biết tỷ lệ thời gian robot thực hiện các lượt gắp và đặt. Kiểm tra tổng vật vào A, B, khay lỗi, bỏ lỡ và còn chờ để đối chiếu với số lượng đã cấp. Các số đo được dùng để so sánh hai chế độ với cùng lô hàng.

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

Bấm **Xem riêng đồ thị** hoặc mở `charts.html?run=1` trên máy chủ cục bộ để chạy một lô mẫu 12 vật trong trang đồ thị. Trang này hiển thị toàn bộ thời gian của lô và có nút xuất CSV.

### Kết quả đối chiếu trong bài tập lớn

Các số dưới đây thuộc các ca kiểm chứng **Simscape Multibody R2025a** đã ghi trong tab **Thông số & kết quả**. Chỉ số RMS đo độ lớn sai số vị trí TCP trong toàn chu kỳ.

| Tải khi gắp | PID · RMS TCP | CTC · RMS TCP | Đỉnh lực J3 từ động lực học ngược |
|---|---:|---:|---:|
| 0 kg | 0,742 mm | 0,000945 mm | 10,904 N |
| 1,5 kg | 1,397 mm | 2,062 mm | 27,896 N |

Với cấu hình đã thử, CTC cho RMS thấp hơn ở ca danh định. Khi xuất hiện tải 1,5 kg mà bộ điều khiển vẫn dùng mô hình danh định, PID cho RMS thấp hơn trong ca này. Kết quả phụ thuộc vào bộ hệ số điều khiển và kịch bản tải.

## 7. Kiểm chứng bản web

- Chạy `node --test` trong thư mục dự án để kiểm tra FK/IK, đồng tốc, giới hạn chuyển động, xử lý ảnh, tay đẩy loại, cấp từng vật và chu kỳ robot.
- Phép thử **Thử nhiều vật** kiểm tra lô 12 vật chia thành hai lượt nhả. Mỗi lượt có 6 vật qua chốt và cùng hiện diện trên băng gắp. Robot thực hiện các lượt 1,00 s và đặt 6 vật vào mỗi khay đạt, bỏ lỡ bằng 0. Lô 2 vật có một vật được đánh dấu lỗi cho kết quả 1 vật vào khay đạt, 1 vật vào khay lỗi và 0 vật bỏ lỡ.
- Với cấu hình mặc định **CTC, tải 1,5 kg, tay 100%, băng 0,09 m/s**, bài thử ùn tắc giữ đủ 6 vật tại một chốt và còn 12 vật chờ cấp. Sau khi chạy tiếp, trạm cấp lần lượt đủ 18 vật, robot gắp cả 18 với bộ đếm bỏ lỡ bằng 0. Mỗi lượt gắp đo được **1,00 s**.
- Khi trình diễn, có thể chọn riêng từng loại vật để kiểm tra bộ đếm khay tương ứng. Bấm **Thử tay đẩy** để quan sát việc loại vật lỗi sang khay riêng.

### Đối chiếu vận hành tự động

Kết quả mô phỏng với cùng thiết lập CTC, tải 1,5 kg, băng cấp 0,09 m/s. Hai ca 12 vật dùng cùng lô hàng, gồm 6 chữ L xanh và 6 chữ nhật cam.

| Ca kiểm chứng | Khay A | Khay B | Khay lỗi | Bỏ lỡ | Thời gian lô | Năng suất hàng đạt |
|---|---:|---:|---:|---:|---:|---:|
| Thử nhiều vật · 12 vật đạt | 6 | 6 | 0 | 0 | 19,36 s | 37,2 vật/phút |
| Sản xuất tự động · 12 vật đạt | 6 | 6 | 0 | 0 | 16,59 s | 43,4 vật/phút |
| Sản xuất tự động · 24 vật, có lỗi | 12 | 9 | 3 | 0 | 30,02 s | 42,0 vật/phút |

Trong ca 24 vật, camera loại vật số 8, 16 và 24. Chỉ khi tay đẩy hoàn tất mới tăng bộ đếm **Khay lỗi**. Cả ba ca kết thúc với **Còn lại = 0**.

### Phép thử trạm loại sản phẩm lỗi

| Ca đã kiểm chứng | Thiết lập | Kết quả trong mô phỏng |
|---|---|---|
| Ba vật lỗi liên tiếp | Chạy lô 12 vật ở **Cấp tự do**, băng **0,14 m/s**. Đánh dấu lần lượt ba vật đầu là lỗi. | Tay đẩy hoàn tất ba lượt loại. Bộ đếm **Đã vào khay lỗi** tăng 3. Số vật robot đặt và số vật qua vùng gắp được ghi riêng. |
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
