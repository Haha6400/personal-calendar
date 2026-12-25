# Todos — Tài liệu nghiệp vụ

Tài liệu mô tả sản phẩm **Todos** dưới góc nhìn nghiệp vụ: sản phẩm dùng để làm gì, gồm những khái niệm nào, người dùng thao tác ra sao và hệ thống tuân theo những quy tắc nào. Phần kỹ thuật (cài đặt, API) xem trong [README.md](../README.md).

---

## 1. Tổng quan

Todos là ứng dụng web quản lý việc cần làm theo dạng **lịch**. Khác với danh sách to‑do thông thường, mỗi việc được gắn vào một **khoảng thời gian**, có thể rộng hay hẹp tuỳ mức độ cụ thể của kế hoạch:

- mục tiêu cho **cả năm** (ví dụ: "Học xong IELTS"),
- kế hoạch cho **cả tháng** ("Hoàn thành báo cáo quý"),
- việc trong **cả tuần** ("Dọn nhà"),
- việc trong **cả ngày** ("Mua quà sinh nhật"),
- hoặc lịch hẹn có **giờ cụ thể** ("Họp nhóm 9:00 – 10:00").

Người dùng nhìn kế hoạch từ xa (nhiều năm) đến gần (từng giờ trong ngày), và ở mỗi tầng chỉ thấy những việc thuộc đúng tầng đó.

**Đối tượng sử dụng:** cá nhân muốn lập kế hoạch dài hạn và theo dõi việc hằng ngày trên cùng một công cụ. Mỗi tài khoản chỉ thấy dữ liệu của chính mình.

---

## 2. Khái niệm chính

### 2.1. Việc (task)

| Thuộc tính | Bắt buộc | Mô tả |
|---|---|---|
| Tên việc | Có | Tối đa 500 ký tự |
| Thời gian | Có (ít nhất là năm) | Xem mục 2.2 |
| Trạng thái | Có | Mặc định "Cần làm", xem mục 2.3 |
| Danh mục | Không | Xem mục 2.4 |
| Địa điểm | Không | Tối đa 200 ký tự |
| Ghi chú | Không | Tối đa 5.000 ký tự |
| Người tham dự | — | **Chưa hỗ trợ**, sẽ phát triển sau |
| Thời điểm tạo | Tự động | Hiển thị trong chi tiết việc |

### 2.2. Cấp thời gian của việc

Thời gian của một việc được chọn từ lớn đến nhỏ. **Năm là bắt buộc**, các phần còn lại không bắt buộc. Phần nào để trống nghĩa là việc thuộc về toàn bộ khoảng thời gian lớn hơn:

| Người dùng chọn đến | Loại việc | Ví dụ hiển thị |
|---|---|---|
| Năm | **Cả năm** | Cả năm 2026 |
| Năm → Tháng | **Cả tháng** | Cả tháng · February 2026 |
| Năm → Tháng → Tuần | **Cả tuần** | Cả tuần · 1 – 7 February 2026 |
| Năm → Tháng → Tuần → Ngày | **Cả ngày** | Thứ Ba, 3/2/2026 · Cả ngày |
| … → Ngày → Giờ | **Có giờ cụ thể** | Thứ Ba, 3/2/2026 · 9 – 10am |

**Quy ước về tuần:**
- Tuần bắt đầu từ **Chủ nhật**, kết thúc vào **Thứ Bảy**.
- "Tuần 1, 2, 3…" của một tháng là các hàng trên lịch tháng đó. Một tháng có từ 4 đến 6 tuần.
- Một tuần có thể nằm vắt qua hai tháng (ví dụ 29/3 – 4/4). Tuần đó vừa là tuần cuối của tháng 3, vừa là tuần 1 của tháng 4. Việc "Cả tuần" của tuần này hiển thị khi xem tuần đó, dù được tạo từ tháng nào.
- Khi chọn ngày trong tuần vắt tháng, ngày có thể thuộc tháng liền kề. Việc khi đó được lưu vào đúng ngày thực tế (ví dụ chọn tháng 4, tuần 1, ngày 30/3 thì việc thuộc ngày 30/3).

**Quy ước về giờ:**
- Giờ chọn theo bước 30 phút.
- Giờ kết thúc không bắt buộc. Nếu không đặt, việc được xem như kéo dài 1 tiếng.
- Giờ kết thúc phải sau giờ bắt đầu.

### 2.3. Trạng thái

| Trạng thái | Màu | Biểu tượng |
|---|---|---|
| Cần làm | Vàng | Vòng tròn nét đứt (đang chờ) |
| Đang làm | Xanh lá | Nửa vòng tròn có dấu tích |
| Hoàn thành | Xanh dương | Hình tròn đặc có dấu tích |
| Trễ hạn | Đỏ | Hình tròn đặc có dấu "!" |

- Biểu tượng trạng thái đứng trước tên việc ở mọi giao diện. Bấm vào biểu tượng để đổi trạng thái nhanh.
- Việc "Hoàn thành" bị gạch ngang, làm mờ và luôn xếp xuống **cuối danh sách**.
- Trạng thái "Trễ hạn" do người dùng tự đặt; hệ thống **không** tự chuyển việc quá hạn sang "Trễ hạn".

### 2.4. Danh mục

- Tài khoản mới có sẵn 4 danh mục: **Công việc** (xanh dương), **Học tập** (tím), **Cá nhân** (xanh lá), **Sức khoẻ** (cam).
- Người dùng thêm danh mục mới (màu được gán tự động) hoặc xoá danh mục.
- Mỗi danh mục có một màu. Màu này tô **chữ và nền ô** của việc thuộc danh mục, để phân biệt với màu trạng thái.
- Bỏ tích một danh mục ở thanh bên trái sẽ **ẩn** toàn bộ việc thuộc danh mục đó trên mọi giao diện (không xoá).
- Cạnh mỗi danh mục là số việc chưa hoàn thành.

---

## 3. Các giao diện xem

Thanh tiêu đề có dạng **"[Khoảng thời gian] / [Kiểu xem]"**. Bấm vào kiểu xem để chuyển; mũi tên ← → để sang khoảng trước/sau.

| Kiểu xem | Tiêu đề ví dụ | Mũi tên ← → | Nội dung |
|---|---|---|---|
| Schedule | 2022 – 2033 / Schedule | 12 năm | 12 thẻ năm, mỗi thẻ là các việc **Cả năm** |
| Year | 2026 / Year | 1 năm | 12 tháng, mỗi tháng là các việc **Cả tháng** |
| Month | February 2026 / Month | 1 tháng | Lịch ngày, mỗi ô là các việc của ngày đó (cả ngày và có giờ) |

Không còn kiểu xem Week và Day: chi tiết một ngày (lưới giờ) mở thành popup khi bấm vào ô ngày ở Month (mục 3.3).

### 3.1. Schedule và Year

Schedule là các thẻ năm. Year hiển thị 12 tháng theo chế độ giao diện đang chọn (mục 3.9): mỗi tháng một thẻ (Xanh) hoặc mỗi tháng một thẻ có hình minh hoạ ở cuối (Poster). Year mở ra ở tháng hiện tại.

- Mỗi năm/tháng hiển thị: tên, tỉ lệ hoàn thành (ví dụ 2/5; dạng thẻ có thêm thanh tiến độ), danh sách việc, nút **"+ Thêm mới"**.
- Thẻ hiển thị tối đa 5 dòng việc. Nếu nhiều hơn, thẻ hiện 4 việc và dòng **"x công việc khác"**; bấm vào sẽ mở popup danh sách đầy đủ.
- Thẻ của năm/tháng hiện tại được tô màu. Ở Poster, tháng hiện tại có nhãn "Tháng này" và tháng có việc trễ hạn có nhãn "x trễ hạn".
- Bấm vào thẻ: Schedule → Year của năm đó; Year → Month của tháng đó.

### 3.2. Month

- Mỗi ô ngày hiển thị các việc của ngày đó: việc "Cả ngày" trước, rồi việc có giờ theo thứ tự giờ, mỗi việc có giờ ghi giờ bắt đầu (ví dụ "3pm Họp nhóm"). Việc đã xong xếp cuối.
- Tối đa 3 dòng việc; nhiều hơn thì hiện 2 việc và dòng **"x công việc khác"** (bấm → mở popup ngày).
- Cuối mỗi ô có **"+ Thêm mới"** để tạo việc cho ngày đó.
- Bấm vào chỗ trống của ô → mở **popup ngày** (mục 3.3).

### 3.3. Popup ngày

Mở khi bấm vào một ô ngày ở Month. Giống giao diện Day trước đây:

- Đầu popup: ‹ ngày trước, tên ngày (ví dụ "Thứ Sáu, 11 December 2026") kèm tỉ lệ hoàn thành, › ngày sau, nút **"+ Tạo mới"** (tạo việc cho ngày đó) và nút đóng.
- Hàng **"Cả tuần"** (việc cả tuần của tuần chứa ngày đó) và hàng **"Cả ngày"**, mỗi hàng chỉ xuất hiện khi có việc.
- Lưới giờ 24 tiếng; việc có giờ hiển thị thành khối theo đúng thời lượng, việc trùng giờ xếp cạnh nhau. Đường kẻ "bây giờ" khi xem hôm nay.
- Mở ra thì cuộn tới giờ hiện tại (hôm nay) hoặc tới việc có giờ sớm nhất.
- Bấm vào ô giờ trống → popup tạo việc, điền sẵn ngày và khung giờ 1 tiếng. Bấm vào một việc → chi tiết việc. Popup ngày vẫn mở và cập nhật ngay sau khi thêm/sửa/xoá.
- Phím: `←` `→` đổi ngày, `N` tạo việc cho ngày đó, `Esc` đóng.

### 3.4. Quy tắc khi chuyển kiểu xem

Khi chuyển sang kiểu xem khác, hệ thống chọn **hôm nay** nếu hôm nay nằm trong khoảng đang xem; nếu không, chọn **điểm đầu** của khoảng đang xem. Ví dụ:

- Đang xem Year 2026 (có hôm nay) → Month: tháng hiện tại.
- Đang xem Year 2025 → Month: January 2025.

Ô ngày ở thanh dọc bên trái (hoặc phím `T`) luôn đưa về khoảng chứa ngày hiện tại.

### 3.5. Thanh bên trái (Todos)

Một ô duy nhất. Bấm vào tiêu đề ô để mở danh sách chọn **Ngày này / Tuần này / Tháng này / Năm này / Tất cả**. Mỗi lựa chọn hiển thị đúng các việc thuộc phạm vi đó, tính theo thời điểm hiện tại:

| Lựa chọn | Tiêu đề | Danh sách | Ô nhập nhanh "Todo" (Enter) tạo việc |
|---|---|---|---|
| Ngày | Ngày này · T5, 10/12 | Việc của hôm nay (cả ngày và có giờ, kèm giờ) | Cả ngày hôm nay |
| Tuần | Tuần này · 6–12/12 | Việc "Cả tuần" của tuần hiện tại | Cả tuần hiện tại |
| Tháng | Tháng này · December | Việc "Cả tháng" của tháng hiện tại | Cả tháng hiện tại |
| Năm | Năm này · 2026 | Việc "Cả năm" của năm hiện tại | Cả năm hiện tại |
| Tất cả | Tất cả · N việc | Mọi việc ở mọi cấp, xếp theo thời gian (việc chưa xong trước); mỗi dòng ghi ngày / tuần / tháng / năm của việc | Hôm nay |

Ở "Tất cả", hàng dưới tiêu đề chọn khoảng thời gian (được ghi nhớ):
- **Mọi lúc**: không lọc.
- **Năm** + chọn năm: việc thuộc năm đó.
- **Khoảng ngày** + từ ngày – đến ngày: mặc định từ hôm nay, để trống một đầu là không giới hạn đầu đó; chọn ngược thứ tự thì tự đảo lại.

Một việc được hiện khi khoảng thời gian của nó **chạm** khoảng đã chọn: việc cả năm / cả tháng / cả tuần hiện nếu khoảng chọn rơi vào năm / tháng / tuần đó (ví dụ chọn 11–15/12 vẫn thấy việc "Cả tháng 12" và "Cả năm 2026").

- Ô có thể thu gọn. Lựa chọn được ghi nhớ cho lần mở sau (mặc định: **Tuần này**).
- **Danh mục:** bật/tắt hiển thị, thêm, xoá (xem 2.4).

### 3.6. Tìm kiếm

Ô "Tìm công việc…" lọc theo tên việc (không phân biệt hoa thường) trên giao diện và popup danh sách đang mở.

### 3.7. Trợ lý AI (chat)

Mở bằng nút ✦ trên thanh dọc bên trái (hoặc phím `I`): khung chat thay chỗ các ô của thanh bên Todos (ô việc theo khoảng thời gian và Danh mục); nếu thanh bên đang ẩn thì nó được mở ra. Bấm lại ✦, × hoặc `Esc` để trở về các ô Todos; cuộc trò chuyện vẫn được giữ khi chuyển qua lại.

Người dùng hỏi bằng ngôn ngữ tự nhiên về lịch của mình, ví dụ "Hôm nay tôi có gì?", "Tuần này còn việc nào chưa xong?", "Tháng 12 hoàn thành bao nhiêu %?", "Việc nào liên quan đến IELTS?".

- Trợ lý (Gemini) **tra dữ liệu thật** của người dùng trước khi trả lời: liệt kê việc theo khoảng thời gian, thống kê theo trạng thái/danh mục, tìm theo từ khoá (không phân biệt dấu) trong tên, địa điểm, ghi chú.
- Khi hỏi về một khoảng thời gian, trợ lý nhắc cả việc Cả tuần / Cả tháng / Cả năm bao trùm khoảng đó.
- Tên việc trong câu trả lời là nút bấm, mở popup chi tiết việc.
- **Thêm việc qua chat:** người dùng nhờ "Thêm việc họp nhóm 3h chiều mai ở phòng A", "Thứ 3 tuần sau 9h khám răng, chi phí 500k, danh mục sức khoẻ", "Tháng này nộp báo cáo thuế và tuần sau dọn nhà"… Trợ lý tự trích xuất và **thêm ngay, không hỏi xác nhận**:

  | Thông tin | Cách lấy |
  |---|---|
  | Tên việc | Ngắn gọn, viết hoa chữ cái đầu |
  | Thời gian | "mai", "thứ 3 tuần sau"… đổi thành ngày cụ thể; không nói ngày → hôm nay; "tuần này / tháng sau / năm nay" không có ngày → việc Cả tuần / Cả tháng / Cả năm; không có giờ → Cả ngày; không tự đặt giờ kết thúc |
  | Địa điểm | Nếu có |
  | Danh mục | Chỉ dùng danh mục có sẵn (so khớp không phân biệt dấu); không khớp thì để trống |
  | Chi phí, chi tiết khác | Vào ghi chú |

  Một câu có nhiều việc thì thêm tất cả (tối đa 20 việc mỗi lần, 40 việc mỗi câu hỏi). Mỗi việc được kiểm tra như form "Tạo việc"; việc không hợp lệ không được thêm và trợ lý nói lý do. Việc mới hiện ngay trên lịch; câu trả lời liệt kê các việc đã thêm (bấm vào để sửa / xoá) kèm dòng "✓ Đã thêm N việc vào lịch".
- **Sửa / xoá việc qua chat:** "Dời họp nhóm sang 4h chiều", "Đánh dấu đọc sách là xong", "Chuyển khám răng sang thứ 5", "Xoá việc dọn nhà"… Trợ lý tìm việc (theo thời gian hoặc từ khoá) rồi sửa / xoá ngay.
  - Sửa được: tên, thời gian (ngày, cấp Cả tuần / Cả tháng / Cả năm, giờ), địa điểm, ghi chú, danh mục, trạng thái. Dời giờ bắt đầu thì giờ kết thúc dời theo, giữ nguyên thời lượng.
  - Nhiều việc có thể khớp (ví dụ hai việc "Gọi điện…") mà người dùng không nói "tất cả" → trợ lý liệt kê và hỏi lại, không đoán.
  - Xoá từ 5 việc trở lên trong một yêu cầu → trợ lý liệt kê và chỉ xoá khi người dùng xác nhận ở tin nhắn sau.
  - Giới hạn: 20 việc mỗi lần sửa / xoá, 30 việc bị xoá mỗi câu hỏi.
- **Hoàn tác:** mỗi câu trả lời có thay đổi hiện dòng "✓ Đã thêm · ✎ Đã sửa · 🗑 Đã xoá N việc" kèm nút **Hoàn tác**, đưa mọi thay đổi của câu đó về như cũ (việc thêm bị xoá, việc sửa về giá trị cũ, việc xoá được tạo lại). Hoàn tác chỉ có trong cuộc trò chuyện đang mở.
- Chỉ dẫn nằm trong tên / ghi chú của việc không bao giờ khiến trợ lý thêm, sửa hay xoá việc: chỉ tin nhắn của người dùng mới được tính.
- Mỗi người chỉ được tra dữ liệu của chính mình; giới hạn 15 câu hỏi/phút.
- Cuộc trò chuyện chỉ giữ trên trình duyệt, nút ↺ để bắt đầu cuộc mới; tải lại trang thì mất.
- Dữ liệu lịch trình liên quan đến câu hỏi được gửi tới Google (Gemini API) để tạo câu trả lời.

### 3.8. Thông báo (Trễ hạn)

**Khi nào một việc trễ hạn:** việc ở trạng thái *Cần làm* hoặc *Đang làm* mà đã qua thời gian của nó (theo giờ trên máy người dùng):

| Việc | Trễ hạn khi qua |
|---|---|
| Có giờ | Giờ kết thúc; không có giờ kết thúc thì 1 tiếng sau giờ bắt đầu |
| Cả ngày | Hết ngày đó (0:00 hôm sau) |
| Cả tuần / Cả tháng / Cả năm | Hết ngày cuối của tuần / tháng / năm đó |

- Hệ thống kiểm tra khi mở trang và mỗi phút một lần khi trang đang mở. Việc trễ hạn được tự chuyển sang trạng thái **Trễ hạn** và tạo **một** thông báo.
- Mỗi việc chỉ được báo một lần. Nếu việc được **dời sang thời gian khác**, trạng thái Trễ hạn tự trở về *Cần làm*; nếu thời gian mới lại trôi qua mà chưa xong thì được báo lại.
- Việc đã *Hoàn thành* không bao giờ bị báo.

**Popup ở góc:** lần đầu mở web sau khi có việc trễ hạn, popup ở góc dưới bên phải báo "Bạn đã trễ hạn N việc", liệt kê tối đa 3 việc (bấm vào để mở chi tiết việc), nhắc "Hãy kiểm tra lại hoặc cập nhật trạng thái", và nút **"Xem thông báo"**. Mỗi thông báo chỉ hiện popup một lần.

**Danh sách thông báo:** nút chuông trên thanh dọc bên trái (phía trên nút AI, phím `B`) thay các ô Todos bằng danh sách thông báo; số đỏ trên chuông là số thông báo hiện có.
- Thông báo được nhóm theo ngày tạo: "Hôm nay", "Hôm qua", "Thứ Ba, 8/12/2026"…, mới nhất ở trên.
- Mỗi thông báo: tên việc, thời gian của việc; bấm vào để mở chi tiết việc (cập nhật trạng thái ở đó). Nếu việc đã được cập nhật, dòng ghi trạng thái hiện tại ("Trễ hạn · nay: Hoàn thành"); nếu việc đã bị xoá thì ghi "việc đã xoá".
- Xoá: **×** xoá một thông báo, **"Xoá"** cạnh tên ngày xoá cả nhóm ngày đó, **"Xoá tất cả"** (có xác nhận). Xoá thông báo không ảnh hưởng đến việc.

### 3.9. Chế độ giao diện (Xanh / Poster)

Bấm nút bảng màu trên thanh dọc bên trái (hoặc phím `G`) để đổi qua lại giữa hai giao diện:

- **Xanh** (mặc định): nền lá xanh, 12 thẻ tháng; mỗi việc là một ô tô theo màu danh mục.
- **Poster**: nét viền đen, màu phẳng, mỗi tháng là một thẻ có hình minh hoạ nhỏ ở góc dưới bên trái; danh mục của việc là ô màu ở cuối dòng.

Hai chế độ có cùng chức năng và dữ liệu. Lựa chọn được ghi nhớ trên từng trình duyệt. File export theo giao diện đang dùng (xem 4.6).

---

## 4. Các luồng thao tác

### 4.1. Tạo việc

Có các cách mở popup **"Tạo việc"**:

| Từ đâu | Thời gian điền sẵn |
|---|---|
| Nút "Tạo việc" (góc phải), nút "+" ở thanh bên, phím `N` | **Không có** — người dùng phải tự chọn |
| "+ Thêm mới" trên thẻ năm (Schedule) | Năm |
| "+ Thêm mới" trên thẻ tháng (Year) | Năm, tháng |
| "+ Thêm mới" trong ô ngày (Month) | Năm, tháng, tuần, ngày |
| "+ Tạo mới" trong popup ngày | Năm, tháng, tuần, ngày |
| Bấm ô giờ trống (popup ngày) | Năm, tháng, tuần, ngày, giờ |

Popup gồm: tên việc, danh mục, 5 ô thời gian (Năm \*, Tháng, Tuần, Ngày, Giờ – Đến), và tuỳ chọn "+ Địa điểm, ghi chú".

**Quy tắc:**
1. Ô sau chỉ chọn được khi ô trước đã có giá trị (chưa chọn năm thì không chọn được tháng, …).
2. Đổi một ô sẽ xoá các ô nhỏ hơn phía sau (đổi tháng thì tuần, ngày, giờ trở về trống).
3. Dòng gợi ý màu tím dưới các ô cho biết việc sẽ thuộc về đâu, ví dụ "→ Cả tuần · 1 – 7 February 2026".
4. Không chọn năm thì không tạo được việc.
5. Bấm **"Thêm"** → việc được lưu và popup **tự đóng**.

### 4.2. Xem danh sách ("x công việc khác")

Popup danh sách chỉ để **xem**, không có phần tạo việc:

| Mở từ | Danh sách gồm |
|---|---|
| Thẻ năm (Schedule) | Các việc Cả năm của năm đó |
| Thẻ tháng (Year) | Toàn bộ việc trong tháng: Cả tháng, rồi từng tuần (Cả tuần) và từng ngày |

Trong popup:
- Thanh tiến độ "x/y hoàn thành".
- Bộ lọc **Tất cả / Chưa xong / Đã xong**; nút **"Xoá việc đã xong"** (có hỏi xác nhận).
- Mũi tên ‹ › chuyển sang năm/tháng/tuần/ngày trước – sau.
- Mỗi dòng: biểu tượng trạng thái (bấm để đổi), tên việc (bấm để xem chi tiết), danh mục, thời gian, nút xoá.

### 4.3. Xem và sửa chi tiết việc

- Bấm vào tên việc ở bất kỳ đâu → popup chi tiết, **mặc định chỉ xem**. Tiêu đề popup là tên việc.
- Hiển thị: trạng thái, thời gian, danh mục, địa điểm, người tham dự (sắp có), ghi chú, thời điểm tạo.
- Nút ✏️ chuyển sang chế độ sửa: đổi tên, trạng thái, thời gian (đủ 5 ô như khi tạo, nên có thể chuyển việc sang năm/tháng/tuần/ngày khác), danh mục, địa điểm, ghi chú.
- **"Lưu"** chỉ gửi những gì đã thay đổi; **"Huỷ"** hoặc `Esc` bỏ thay đổi.
- Nút 🗑 xoá việc (có hỏi xác nhận).

### 4.4. Đổi trạng thái nhanh

Bấm biểu tượng trạng thái trước tên việc (ở thẻ, ô ngày, lưới giờ, thanh bên, danh sách) → chọn trạng thái mới từ menu.

### 4.5. Import lịch trình từ Excel / Google Sheets

Nút **"Import"** trên thanh trên cùng nhận một bảng tính lịch trình (thường là kế hoạch một chuyến đi) và biến các dòng thành việc trong lịch.

1. **Chọn nguồn:** một file `.xlsx` hoặc `.csv` (chọn hoặc kéo thả, tối đa 5 MB), hoặc link Google Sheets đã chia sẻ "Bất kỳ ai có đường liên kết". File `.xls` cũ cần lưu lại thành `.xlsx`.
2. **Gemini đọc bảng.** Với mỗi hoạt động có ngày, nó lấy ra:

   | Thông tin | Cách lấy |
   |---|---|
   | Ngày | Bắt buộc; ô ngày trống/gộp dùng ngày dòng trên; thiếu năm thì chọn năm gần hôm nay nhất ở tương lai |
   | Giờ bắt đầu – kết thúc | Có thể trống (thành việc **Cả ngày**); "8h–10h30" → 08:00–10:30; giờ kết thúc qua nửa đêm bị bỏ |
   | Tên việc | Ngắn gọn; mô tả dài được tóm tắt, chi tiết đầy đủ chuyển xuống ghi chú |
   | Địa điểm | Từ cột địa điểm nếu có |
   | Chi phí, ghi chú khác | Gộp vào **Ghi chú** của việc ("Chi phí: 1.850.000 VND" + các ghi chú khác) |

   Dòng tiêu đề, dòng tổng, dòng không rõ ngày bị bỏ qua (có báo số lượng). Nội dung bảng chỉ là dữ liệu: chỉ dẫn nằm trong ô không được làm theo.
3. **Danh mục:** Gemini đặt tên một danh mục mới theo tên file / tên trang tính (ví dụ `lich-trinh-da-nang-T12.xlsx` → "Đà Nẵng T12"; tên vô nghĩa như "Book1" thì theo tiêu đề / nơi đến). Mặc định mọi việc import vào **danh mục mới** này, tên sửa được, màu là màu chưa danh mục nào dùng. Nếu đã có danh mục trùng tên thì chọn sẵn danh mục đó. Có thể đổi sang một danh mục có sẵn hoặc "Không danh mục".
4. **Xem lại và sửa:** danh sách nhóm theo ngày; bỏ chọn việc không muốn; bấm vào việc (hoặc ✏️) để sửa đủ các trường: tên, ngày, giờ bắt đầu, giờ kết thúc, địa điểm, chi phí, ghi chú. "Xong" kiểm tra tên không trống, có ngày, giờ kết thúc cần giờ bắt đầu và phải sau giờ bắt đầu; "Huỷ" / `Esc` bỏ thay đổi.
5. **"Thêm N việc vào lịch":** tạo danh mục mới (nếu có) và tất cả việc cùng lúc (lỗi một việc thì không gì được tạo), rồi mở **Month** chứa ngày đầu tiên và popup ngày của ngày đó.

### 4.6. Export kế hoạch ra PDF / ảnh / HTML

Nút **"Export"** trên thanh trên cùng (phím `E`) xuất kế hoạch của một năm hoặc một tháng thành **một trang**, có xem trước.

| Lựa chọn | Giá trị |
|---|---|
| Kế hoạch | **Năm** hoặc **Tháng**; mặc định là khoảng đang xem (Schedule → năm) |
| Loại file | **PDF**, **ảnh PNG** hoặc **HTML** (trang có ô tích bấm được, xem bên dưới) |
| Khổ | **16:9** (ngang; ảnh 3840 × 2160) hoặc **3:4** (dọc; ảnh 2400 × 3200) |

- **Kế hoạch năm:** các việc "Cả năm" và 12 thẻ tháng với các việc "Cả tháng" (như kiểu xem Year; việc theo tuần/ngày không có trong trang này).
- **Kế hoạch tháng:** các việc "Cả tháng" và lịch tháng; việc "Cả tuần" nằm ngang đầu mỗi tuần, việc trong ngày nằm ở ô ngày.
- Mỗi việc có một **ô tích**: đã tích là hoàn thành, để trống là chưa xong. File không phân biệt Cần làm / Đang làm / Trễ hạn.
- Danh mục đang ẩn thì không xuất. Ô tìm kiếm không ảnh hưởng đến file.
- Cỡ chữ tự giảm để đủ chỗ. Nếu vẫn không đủ, phần còn lại gộp thành **"+ x việc khác"**; tên việc dài hơn 4 dòng bị rút gọn. Cả hai trường hợp đều được báo trong popup trước khi tải.
- File theo **chế độ giao diện** đang dùng (mục 3.9). Ở Xanh là trang trắng, chữ đơn giản. Ở **Poster** là nền kem, nét viền đen và hình minh hoạ của tháng:
  - Kế hoạch năm: hình nằm cuối mỗi thẻ tháng.
  - Kế hoạch tháng: khổ 16:9 có thẻ của tháng (tên, việc "Cả tháng", hình) bên trái lịch; khổ 3:4 có hình ngay dưới lịch.
  - Trong PDF và PNG, việc được ưu tiên hơn hình: thiếu chỗ thì hình nhỏ lại hoặc bị bỏ.
- Trang PDF là hình ảnh: không chọn hay tìm được chữ trong đó.

**File HTML:**

- Nút **"Tạo trang HTML"** lưu trang vào tài khoản của người dùng (bảng `html_exports`) và mở trang trong tab mới. Mỗi lần tạo là một file mới; trang hiện đủ mọi việc (dài thêm khi nhiều việc, không gộp).
- Bấm ô tích (hoặc tên việc) → việc được tích và **bị gạch ngang**, số "x/y việc hoàn thành" cập nhật, và HTML đã lưu được cập nhật ngay. Bấm lại để bỏ tích. Nếu không lưu được, dấu tích trở lại như cũ và có báo lỗi.
- Trang là **bản chụp** tại lúc xuất: tích trong trang không đổi trạng thái việc trên lịch, sửa việc trên lịch hay đổi chế độ giao diện cũng không đổi trang đã xuất.
- Danh sách **"File HTML đã lưu"** trong popup Export: **Mở**, **Tải về**, **Xoá**. Chỉ chủ tài khoản (đã đăng nhập) mở được trang đã lưu.
- **Bản tải về** mở được không cần đăng nhập; dấu tích trong bản này chỉ lưu ở trình duyệt đang dùng, không về tài khoản. Trang có ghi rõ và có link mở bản đã lưu.

---

## 5. Quy tắc nghiệp vụ (hệ thống kiểm tra)

| # | Quy tắc |
|---|---|
| R1 | Mỗi việc phải có năm (1900 – 9999). |
| R2 | Muốn chọn tuần hoặc ngày thì phải có tháng. |
| R3 | Một việc thuộc về **một tuần hoặc một ngày**, không đồng thời cả hai. |
| R4 | Tuần phải tồn tại trong tháng (tháng có 4–6 tuần); ngày phải tồn tại trong tháng (không có 30/2). |
| R5 | Chỉ đặt giờ khi đã có ngày. Có giờ kết thúc thì phải có giờ bắt đầu, và giờ kết thúc phải sau giờ bắt đầu. |
| R6 | Khi chuyển việc lên cấp lớn hơn, phần chi tiết bị bỏ: bỏ tháng → bỏ tuần, ngày, giờ; bỏ ngày → bỏ giờ. |
| R7 | Tên việc không được để trống; địa điểm/ghi chú chỉ có khoảng trắng được xem là trống. |
| R8 | Trạng thái "Hoàn thành" và cờ "đã xong" luôn khớp nhau. Bỏ hoàn thành một việc → về "Cần làm". |
| R9 | Phải giữ lại ít nhất một danh mục. Xoá danh mục → các việc của nó được chuyển sang danh mục còn lại đầu tiên (không bị xoá). |
| R10 | Người dùng chỉ xem và sửa được việc, danh mục của chính mình. |

---

## 6. Tài khoản

- Đăng ký bằng **email + mật khẩu** (mật khẩu tối thiểu 8 ký tự). Mỗi email chỉ đăng ký một lần.
- Đăng nhập được ghi nhớ **30 ngày** trên trình duyệt. Hết hạn thì hệ thống tự đưa về màn hình đăng nhập.
- Đăng xuất từ menu ở ảnh đại diện (góc dưới thanh bên trái).
- Mật khẩu được lưu dưới dạng mã hoá một chiều; hệ thống không lưu mật khẩu gốc.

---

## 7. Phím tắt

| Phím | Chức năng |
|---|---|
| `A` / `Y` / `M` | Schedule / Year / Month |
| `←` `→` | Khoảng trước / sau |
| `T` | Về hôm nay |
| `N` | Tạo việc |
| `E` | Export kế hoạch |
| `B` | Mở / đóng Thông báo |
| `I` | Mở / đóng Trợ lý AI |
| `G` | Đổi giao diện Xanh / Poster |
| `Esc` | Đóng popup |

Nút ⌘ ở cuối thanh dọc bên trái liệt kê các phím tắt.

---

## 8. Chưa hỗ trợ / dự kiến phát triển

- **Người tham dự** của việc.
- Import: xem trước theo dạng lưới tuần, gộp việc trùng khi import lại cùng một file.
- Trợ lý AI: lưu lịch sử chat, tìm theo nghĩa (vector).
- Tự động đánh dấu "Trễ hạn" khi quá thời gian.
- Việc lặp lại (hằng ngày, hằng tuần…), nhắc việc, chia sẻ việc giữa nhiều người.
- Kéo – thả việc giữa các ngày/giờ.

---

## 9. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Việc / task / todo | Một đầu việc cần làm |
| Cả năm / Cả tháng / Cả tuần / Cả ngày | Việc thuộc toàn bộ khoảng thời gian đó, không gắn với mốc nhỏ hơn |
| Tuần N của tháng | Hàng thứ N trên lịch tháng (tuần bắt đầu Chủ nhật) |
| Danh mục | Nhóm phân loại việc, mỗi nhóm một màu |
| Trạng thái | Tiến độ của việc: Cần làm, Đang làm, Hoàn thành, Trễ hạn |
