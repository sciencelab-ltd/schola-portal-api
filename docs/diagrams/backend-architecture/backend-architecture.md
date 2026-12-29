# Kiến trúc backend

Dành cho người viết code trong repo này. Đọc xong, bạn biết một tính năng thuộc module nào, một thao tác ghi đi qua những bước nào, và vì sao server không mở được sổ điểm.

Phần nền (HTTP, đăng nhập, database, việc chạy nền) đã có code và test. Năm module nghiệp vụ và sổ điểm là thiết kế dự kiến.

| Ký hiệu | Ý nghĩa |
| --- | --- |
| Thẻ vạch xanh dương | Code chạy trong `api` hoặc trên thiết bị |
| Thẻ vạch xanh ngọc | Nơi lưu dữ liệu |
| Thẻ vạch xám | Phần nằm ngoài `api`; viền đứt là dịch vụ bên ngoài dự án |
| Mũi tên liền | Gọi trực tiếp, từ bên gọi tới bên được gọi |
| Mũi tên đứt | Trả lời, chạy nền, hoặc lời gọi dự kiến (có ghi trên hình) |
| Màu đỏ | Bị từ chối, không đọc được |

## 1. Năm module

![Năm module people, schedule, posts, notify, vault, dữ liệu mỗi module giữ, chiều được gọi nhau và lời gọi dự kiến sang cms](previews/backend-architecture-modules.drawio.png)

*Trang "1. Năm module".*

**`people` nằm dưới cùng và không gọi ai.** Lớp, câu lạc bộ và đội tuyển đều là nhóm. Mọi câu hỏi "ai được làm gì, trong nhóm nào, còn hạn không" chỉ có một nơi trả lời.

**CI kiểm tra chiều gọi.** Một module chỉ được import `index.ts` của module mà nó có mũi tên tới, xem [bảng thư mục](../../architecture.md#folders).

**Không có vòng gọi.** `people` cũng có việc cần nhắc, như sắp hết nhiệm kỳ (F08) hay ngoại lệ sắp quá hạn (F08a). Khi đó `notify` chạy định kỳ và hỏi `people`, thay vì `people` gọi `notify`.

**`posts` hỏi `schedule`, không chép lịch.** Tin nhắc tới một buổi học chỉ giữ mã buổi, nên luôn hiện trạng thái mới nhất của buổi đó (R4).

**`vault` đứng riêng.** Sổ điểm thuộc về tài khoản, không thuộc lớp hay campus. Danh sách môn do app lấy từ lịch rồi ghép trên thiết bị.

**Bài công khai không ở đây.** F06a và F11 thuộc `cms` trong repo web. `cms` không đọc được dữ liệu của `api`.

**Đề thi công khai thì hỏi `cms` (dự kiến).** Khi tìm tài liệu (F09), `posts` gọi `http://cms:4321` trong mạng Docker, không đọc database `schola_cms`. `cms` tự tìm không dấu và chỉ trả bài đã đăng. Endpoint chưa thiết kế, chưa có code.

## 2. Đổi phòng một buổi học

![Các bước từ lúc cán sự đổi phòng tới lúc học sinh nhận thông báo, với một transaction ở giữa](previews/backend-architecture-room-change.drawio.png)

*Trang "2. Đổi phòng một buổi học". Phòng, buổi và số phiên bản là ví dụ.*

**Quyền được kiểm tra hai lớp.** `people` trả lời cán sự phụ trách nhóm nào. Kết quả đó được đặt làm ngữ cảnh của transaction, và RLS của PostgreSQL chỉ cho thấy dữ liệu trong ngữ cảnh. Code quên lọc thì truy vấn không trả dòng nào. Việc đọc tư cách thành viên có nằm chung transaction với thao tác ghi không thì chưa chốt, xem mục 4 phần "Chưa chốt" của [#2](https://github.com/sciencelab-ltd/schola-portal-api/issues/2).

**Không ghi đè âm thầm (R5).** App gửi kèm phiên bản đang xem. Nếu buổi đã đổi, server trả 409 và người đến sau quyết định lại.

**Phòng trùng do PostgreSQL chặn.** Ràng buộc `EXCLUDE` vẫn kiểm tra cả những buổi mà RLS đang ẩn, nên phát hiện được phòng của nhóm khác mà không lộ đó là nhóm nào.

**Job nằm trong cùng transaction.** Lịch đã lưu thì chắc chắn có job gửi tin. Rollback thì không có job.

**Quyền được kiểm tra lại lúc gửi và lúc mở (Q3).** Người vừa rời nhóm không nhận tin. Mặc định thông báo chỉ nói lịch có cập nhật. Học sinh có thể chọn hiện môn, giờ và phòng.

## 3. Ranh giới sổ điểm

![Điểm được mã hóa trên thiết bị, máy chủ chỉ nhận bản mã và khóa đã bọc; admin và người vào được máy chủ không đọc được](previews/backend-architecture-gradebook.drawio.png)

*Trang "3. Ranh giới sổ điểm".*

**Khóa sổ không rời thiết bị ở dạng rõ.** Passkey hoặc mã cứu hộ mở khóa sổ, khóa sổ mã hóa điểm. Server nhận bản mã, khóa đã bọc và số phiên bản.

**Lấy lại tài khoản không phải lấy lại sổ.** Đăng nhập chỉ cho tải bản mã. Mất cả passkey lẫn mã cứu hộ thì không ai khôi phục được, và học sinh phải được biết điều này trước khi tạo sổ (F07).

**Server vẫn biết vài thứ:** tài khoản nào có sổ, bản mã dài bao nhiêu, ghi lúc nào.

**Giới hạn:** mã hóa trong app web không chống được người có quyền thay code của app, vì app bị sửa có thể gửi điểm đi. Quyền deploy `web` phải được giữ chặt như quyền vào server.

## Nguồn

- Bản chỉnh sửa được: [backend-architecture.drawio](backend-architecture.drawio)
- Code của phần nền: [Architecture](../../architecture.md)
- Mã F, Q, R trong hình lấy từ đặc tả thí điểm OpenSchola tại LVC, phiên bản 2.0
- Icon: Fluent UI System Icons của Microsoft, giấy phép MIT, xem [fluent.LICENSE.txt](fluent.LICENSE.txt)
