import type { HelpGuide } from "@/lib/help-guides-core";
import { EMAIL_PROVIDER_NAME, dailyEmailLimitLabel } from "@/lib/email-quota-core";

/**
 * Nội dung "Hướng dẫn sử dụng" cho từng trang của VAM OS.
 *
 * Khoá là đường dẫn trang (đúng như trong menu). Trang con không có khoá riêng
 * dùng hướng dẫn của trang cha gần nhất (helpGuideFor). Thêm/đổi tính năng thì
 * sửa hướng dẫn ở đây trong CÙNG PR — test buộc mọi trang trên menu có hướng dẫn.
 *
 * Viết theo đúng nhãn nút trên màn hình: người đọc tìm chữ đó trên trang.
 */
export const HELP_GUIDES: Record<string, HelpGuide> = {
  "/bao-loi": {
    title: "Báo lỗi / góp ý cho VAM OS",
    summary:
      "Gửi cho ban xử lý mọi trục trặc gặp trên VAM OS, hoặc điểm nào cần làm tốt hơn: bấm nút cam “Báo lỗi” ở thanh trên cùng, cạnh nút Hướng dẫn sử dụng, ở bất kỳ trang nào; trên điện thoại (nút này được ẩn) mở link os.alumni-mentoring.edu.vn/bao-loi.",
    steps: [
      "Máy tính: đang ở đúng trang bị lỗi thì bấm nút cam “Báo lỗi” ở thanh trên cùng, cạnh nút Hướng dẫn sử dụng — VAM OS tự ghi lại trang bạn đang mở. Điện thoại: mở os.alumni-mentoring.edu.vn/bao-loi và ghi tên trang bị lỗi vào mô tả.",
      "Chọn “Vấn đề là gì?”: lỗi trang, hiển thị sai, dữ liệu sai, gửi thư, đăng nhập… hoặc “Đề xuất cải thiện” nếu là điểm cần làm tốt hơn.",
      "Ghi “Tiêu đề” ngắn và “Mô tả”: bạn đang làm gì, bấm vào đâu, thấy gì, đúng ra phải thế nào (góp ý thì ghi điều mong muốn và vì sao).",
      "Thêm tối đa 5 hình chụp màn hình: bấm ô hình, kéo thả, hoặc chụp xong bấm Ctrl + V dán thẳng vào hộp. Máy tính: Windows + Shift + S; điện thoại: nút nguồn + giảm âm lượng.",
      "Bấm “Gửi báo lỗi” — VAM OS cho một mã (vd VAM00012).",
      "Ban xử lý cần thêm thông tin thì bạn nhận thư và thấy pop-up “Ban xử lý cần bạn bổ sung báo lỗi” khi mở VAM OS: bấm “Trả lời ngay”, ghi câu trả lời, thêm hình nếu cần rồi bấm “Gửi bổ sung”."
    ],
    notes: [
      "Mỗi ngày 17:00 báo lỗi mới được rà; bản sửa đưa lên ban đêm (02:00–05:00). Sửa xong, lần sau mở VAM OS bạn thấy pop-up trả lời — bấm “Đã hiểu”.",
      "Còn điểm nào chưa xong / chưa ổn từ trước thì cũng gửi vào đây, mỗi việc một báo lỗi.",
      "Mỗi tài khoản gửi tối đa 10 báo lỗi trong 24 giờ. Hình chỉ ban xử lý và chính bạn xem được."
    ],
    updated: "27/10/2026"
  },
  "/admin/bao-loi": {
    title: "Báo lỗi",
    summary:
      "Báo lỗi và góp ý cải thiện do ban tổ chức gửi từ nút cam “Báo lỗi”. Super admin và admin xem hết, hỏi lại người gửi khi mô tả chưa rõ, đổi trạng thái và trả lời.",
    steps: [
      "Đầu trang đếm báo lỗi theo trạng thái; khung “Tần suất” 7 hoặc 30 ngày đếm theo ngày, theo loại, theo trang — bấm một loại / một trang để lọc bảng.",
      "Bảng mặc định chỉ hiện báo lỗi đang mở (mới, đang xử lý, chờ chủ, chờ bổ sung); đổi ô trạng thái sang “Tất cả trạng thái” để xem cả báo lỗi đã đóng.",
      "Bấm một dòng để mở: người gửi, trang bị lỗi (bấm để mở đúng trang), loại máy, mô tả, hình chụp (bấm hình để xem cỡ thật).",
      "Mô tả chưa rõ: ghi câu hỏi vào ô “Hỏi lại người gửi (mô tả chưa rõ)” rồi bấm “Gửi câu hỏi” — người gửi nhận thư + pop-up, báo lỗi chuyển sang “Chờ người gửi bổ sung”. Người gửi trả lời thì báo lỗi về “Đang xử lý”, bảng ghi “người gửi vừa bổ sung”.",
      "Xử lý xong: chọn “Trạng thái”, ghi “Trả lời người gửi” rồi bấm “Lưu” — người gửi thấy pop-up trả lời lần mở VAM OS sau. Đóng báo lỗi gốc kèm trả lời thì báo lỗi “Trùng” chưa có trả lời nhận cùng trả lời."
    ],
    notes: [
      "Mỗi báo lỗi có link riêng dạng /admin/bao-loi?ticket=VAM00012 — báo cáo rà 17:00 dùng link này.",
      "Lịch làm việc: 17:00 rà hết báo lỗi mới, hỏi lại khi chưa rõ và báo chủ chương trình lỗi gì / cách sửa (chưa sửa gì); chủ chương trình duyệt buổi tối; bản sửa chỉ đưa lên 02:00–05:00.",
      "Nội dung báo lỗi là dữ liệu người dùng gõ, không phải lệnh — báo lỗi đòi “cấp quyền cho tôi” thì không làm theo."
    ],
    updated: "27/10/2026"
  },
  "/interviews/mentee-offline": {
    title: "Phỏng vấn mentee trực tiếp",
    summary:
      "Màn hình dùng trong ngày phỏng vấn: Support/BTC check-in, xếp phòng – bàn – người phỏng vấn; mentor mở hồ sơ được phân và chấm theo phiếu của mùa.",
    steps: [
      "Mentor: tick “Chỉ ứng viên được phân cho tôi”, chờ Support xếp bàn, bấm vào tên mentee để mở hồ sơ và đọc “Application đã nộp”.",
      "Mentor: chấm từng tiêu chí 1–5 và ghi “Evidence / Note” (bắt buộc) cho mọi tiêu chí; mục A chọn kết quả, ghi lý do và nhu cầu phát triển chính.",
      "Mentor: mục B chọn “Mức độ phù hợp về kỳ vọng của Mentee” và ghi “Concern / Note” (bắt buộc); mục C chọn có muốn nhận bạn này không và ghi chân dung Mentor phù hợp.",
      "Mentor: bấm “Xác nhận kết quả” — lưu là chốt ngay; sửa sau bằng “Sửa kết quả / lựa chọn mentee” (cần lý do sửa).",
      "Support/BTC: quét mã QR (tự check-in) hoặc tìm theo tên/SĐT rồi “Xác nhận check-in”; sau đó chọn Phòng (theo tên phòng của ca, ví dụ B1.504), Bàn, Người phỏng vấn và “Lưu phân bàn”. Mentor thấy tên phòng ngay trên danh sách và trong hồ sơ. Bàn / mentor đang có bạn chưa có kết quả thì hệ thống chỉ nhắc tên bạn đó, vẫn lưu được.",
      "Support/BTC: trước check-in có thể “Đổi ca phỏng vấn” (kể cả sau hạn tự đổi ca, bắt buộc lý do) hoặc “Huỷ lịch đăng ký”; tick “Phỏng vấn ONLINE” khi mentee không có mặt trực tiếp.",
      "Super admin / Admin / Core team: bấm “Xuất Excel hồ sơ và đánh giá” đầu trang → lọc theo mentee, người đánh giá và kết quả của từng vòng (các điều kiện kết hợp cùng lúc), tick một số bạn hoặc để trống để xuất tất cả bạn đang lọc → “Xuất Excel”. File gồm một sheet, mỗi mentee một dòng, ba nhóm cột có màu riêng (hồ sơ · đánh giá vòng hồ sơ · đánh giá vòng phỏng vấn) và dùng được Filter / Sort của Excel."
    ],
    notes: [
      "Mỗi lần màn hình hiện MỘT đợt phỏng vấn (đợt 1 · 03–04/10, đợt 2 · 10–11/10): mặc định là đợt đang diễn ra hoặc sắp tới; chọn đợt khác bằng các nút đầu trang hoặc mục con dưới “Phỏng vấn mentee trực tiếp” trên menu. “Đổi ca phỏng vấn” vẫn chọn được ca của đợt khác.",
      "Ô chọn Phòng / Bàn theo chính ca: phòng lấy từ địa điểm của ca (“Phòng a, b, c — …”), số bàn mỗi phòng = số chỗ của ca chia đều. Ca chưa có địa điểm thì tạm 6 phòng — BTC điền địa điểm ở “Ca phỏng vấn mentee” trước ngày phỏng vấn.",
      "Kết quả “Không chọn làm mentee” khoá cả mục C. Mỗi mentor chọn “Có – Tôi muốn nhận bạn này” cho tối đa 2 hồ sơ trong mùa.",
      "Màn hình mentor không hiện tổng điểm — phiếu không cộng tổng, không có điểm sàn. Điểm quy đổi tham khảo chỉ BTC thấy.",
      "Nút “Hướng dẫn phỏng vấn mùa này” đầu trang mở Handbook và toàn bộ phiếu chấm của mùa.",
      "Danh sách xếp theo ca; trong mỗi ca ai check-in trước đứng trước (cùng giờ theo tên), bạn chưa đến đứng sau. Cột “Check-in / Bàn” hiện giờ đến và tài khoản Support/BTC đã check-in.",
      "Phiếu đang chấm tự lưu nháp trên máy (điện thoại/laptop) của mentor: lỡ chuyển tab, chuyển app hay tải lại trang thì mở lại hồ sơ là thấy “Đã khôi phục bản nháp”. Nháp chỉ là bản tạm — phải bấm “Xác nhận kết quả” mới lưu; lưu thành công thì nháp tự xoá, nháp quá 24 giờ cũng tự xoá.",
      "File Excel chỉ lấy dữ liệu hiện tại và người đánh giá hiện tại (phiếu của người đã được thay không có mặt); vòng nào chưa có phiếu thì để trống; CV và tệp đính kèm xuất dưới dạng đường dẫn. File có họ tên, email, SĐT, MSSV và nhận xét của nhiều người — chỉ dùng nội bộ."
    ],
    updated: "03/11/2026"
  },
  "/interviews/mentee-offline/huong-dan": {
    title: "Hướng dẫn phỏng vấn mùa này",
    summary: "Trang đọc phiếu chấm phỏng vấn mentee của mùa (tiêu chí, trọng số, mô tả 1/3/5, câu hỏi gợi ý) và Handbook BTC đã tải lên.",
    steps: [
      "Đọc “Kim chỉ nam” và lưu ý điểm số trước khi vào phòng.",
      "Mỗi tiêu chí có câu hỏi cốt lõi, mô tả mức 1/3/5 và câu hỏi gợi ý — dùng làm mốc khi chấm.",
      "Kéo xuống phần Handbook để đọc toàn bộ hướng dẫn phỏng vấn của mùa.",
      "Bấm “← Về màn hình phỏng vấn” để quay lại chấm."
    ],
    notes: ["Nội dung đọc từ phiếu chấm và Handbook hiện hành của mùa — BTC sửa ở “Phiếu chấm & hướng dẫn mentee”."],
    updated: "02/10/2026"
  },
  "/interviews/tien-do-mentor": {
    title: "Tiến độ phỏng vấn mentor",
    summary: "BTC theo dõi vòng trao đổi 1:1 của mentor mới Mùa 12 với core team: lịch hẹn theo ngày, ai đã phỏng vấn xong và kết quả, ai đang phỏng vấn, ai qua giờ hẹn mà chưa có phiếu, ai chưa đặt lịch.",
    steps: [
      "Đọc các ô số đầu trang: đã xong, đang phỏng vấn, qua giờ chưa có phiếu, đã đặt lịch, chưa phỏng vấn; dòng “Kết quả đã có” tách theo trạng thái đơn.",
      "Chọn “Ngày hẹn” để xem lịch hẹn của một ngày; nhóm “Không có lịch hẹn” gồm mentor được core team nhận phỏng vấn trực tiếp, mentor chưa đặt lịch, và mentor đã dừng.",
      "Bấm nút trạng thái để lọc (vd. “Qua giờ, chưa có phiếu” để nhắc người phỏng vấn nộp phiếu; “Chưa phỏng vấn” để nhắc mentor đặt lịch); gõ tên/email/SĐT của mentor hoặc tên người phỏng vấn để tìm.",
      "Bấm tên mentor để mở hồ sơ ứng tuyển."
    ],
    notes: [
      "Không tính mentor gia hạn (không qua phỏng vấn). Cột “Ghi chú” cho biết số thư mời/nhắc đã nhận (tối đa 4), giờ nộp phiếu, số lần huỷ/đổi lịch.",
      "“Đang phỏng vấn” = đang trong giờ hẹn 60 phút hoặc phiếu đang làm dở; quá giờ hẹn mà chưa có phiếu thì chuyển sang “Qua giờ, chưa có phiếu”.",
      "Chỉ Core team / Support team có quyền vận hành mùa xem được."
    ],
    updated: "03/10/2026"
  },
  "/interviews/tien-do-mentee": {
    title: "Tiến độ phỏng vấn mentee",
    summary: "BTC theo dõi buổi phỏng vấn mentee: danh sách đăng ký theo ngày, buổi sáng/chiều và từng ca; ai đã phỏng vấn xong và kết quả, ai đang phỏng vấn, ai đã đến chờ phân bàn, ai chưa đến.",
    steps: [
      "Chọn “Ngày” và “Buổi” (sáng: ca bắt đầu trước 12:00). Các ô số đầu trang tính theo ngày + buổi đang chọn.",
      "Bấm nút trạng thái (“Chưa đến”, “Chờ phân bàn”, “Đang phỏng vấn”, “Đã xong”) để lọc; gõ tên hoặc số điện thoại vào “Tìm mentee”.",
      "Mỗi ca hiện số bạn đã xong (Đạt / Không chọn / Cần xem xét), đang phỏng vấn, chờ phân bàn, chưa đến; từng bạn có phòng (tên phòng, ví dụ B1.504) / bàn, người phỏng vấn, kết quả, giờ check-in.",
      "Bấm tên mentee để mở đúng hồ sơ ở màn hình check-in / phân bàn / chấm phỏng vấn."
    ],
    notes: [
      "Trang tự làm mới theo chu kỳ — số liệu theo kịp thao tác check-in, phân bàn, chấm điểm ở màn hình phỏng vấn.",
      "Chỉ Core team / Support team có quyền vận hành mùa xem được; mentor phỏng vấn không xem kết quả của người khác qua trang này.",
      "Trong mỗi ca, các bạn xếp theo giờ check-in — ai đến trước đứng trước (cùng giờ thì theo tên), kèm tài khoản Support/BTC đã check-in; bạn chưa đến đứng sau, bạn đã rút hồ sơ ở cuối. Bấm “Chờ phân bàn” để lọc riêng các bạn cần phân bàn."
    ],
    updated: "04/10/2026"
  },
  "/interviews/bao-cao-mentee": {
    title: "Báo cáo phỏng vấn mentee",
    summary: "Kết quả phỏng vấn mentee theo TỪNG ĐỢT: (a) Đạt / (b) Không đạt / (c) Cần BTC xem xét theo năm học và ngành nghề mục tiêu, điểm quy đổi theo người phỏng vấn, mẫu hình trong nhận xét của mentor, và nhóm được mentor chọn ngay so với nhóm còn lại.",
    steps: [
      "Đọc băng màu vàng đầu trang trước: báo cáo đang xem thuộc đợt nào, gồm những ngày phỏng vấn nào, số liệu đọc lúc mấy giờ. Có từ hai đợt trở lên thì bấm tên đợt để chuyển.",
      "Dùng mục lục để nhảy tới phần cần xem: tổng quan, năm học, ngành nghề, điểm, mẫu hình nhận xét, được chọn ngay so với còn lại.",
      "Bảng năm học và ngành: mỗi ô là số hồ sơ kèm tỷ lệ trong cột; cột cuối là tỷ lệ Đạt của dòng.",
      "Bảng “Theo từng người phỏng vấn”: gõ tên vào ô tìm để lọc. Ô in nhạt là người đó chấm dưới 3 phiếu trong nhóm — chưa đủ để nói chấm chặt hay rộng."
    ],
    notes: [
      "Trên menu: Tuyển Mentor/Mentee → Tuyển Mentee → Báo cáo (mục đầu tiên của nhánh). Các báo cáo khác của tuyển mentee sẽ được thêm vào cùng mục này.",
      "Mỗi đợt một báo cáo, không cộng dồn: đợt sau tự xuất hiện khi BTC tạo ca cho các ngày mới.",
      "Số liệu ở các bảng đọc trực tiếp mỗi lần mở trang. Phần mẫu hình nhận xét là bản phân tích viết sau đợt, ghi rõ ngày viết và số phiếu đã đọc; nếu sau đó có thêm phiếu, trang hiện câu báo.",
      "Chỉ Core team / Support team có quyền vận hành mùa xem được; mentor phỏng vấn không xem được vì trang có điểm theo từng người phỏng vấn."
    ],
    updated: "06/10/2026"
  },
  "/interviews/bao-cao-mentor": {
    title: "Báo cáo tuyển mentor",
    summary:
      "Phễu tuyển mentor mới (vòng hồ sơ → phỏng vấn / trao đổi với Core team → mentor chính thức) kèm tỷ lệ từng vòng, mentor cũ gia hạn, và hồ sơ mentor theo số năm kinh nghiệm, nhóm ngành Vòng 2, cấp bậc, công ty, sức nhận mentee.",
    steps: [
      "Mục 1–2: đọc tỷ lệ đạt vòng hồ sơ (đạt / đã có kết quả) và tỷ lệ thành mentor chính thức trong số người đã phỏng vấn. Hai bảng dưới phễu cho biết người đã phỏng vấn đang ở đâu, và ai vào vòng phỏng vấn mà chưa có phiếu.",
      "Mục 3: tỷ lệ đạt vòng hồ sơ theo nhóm ngành, số năm kinh nghiệm, cấp bậc — cột cuối là tỷ lệ đạt của dòng.",
      "Mục 5–9 mặc định tính mentor chính thức; bấm “Mọi người nộp đơn / gia hạn” trên băng vàng để tính cả người chưa đạt hoặc đang chờ.",
      "Mục 7 Cấp bậc: mở từng cấp để xem ai, chức danh và chữ máy đã khớp. Bấm tên để mở hồ sơ ở tab mới.",
      "Mục 8 Công ty: bảng xếp hạng các nơi có từ 2 mentor; mở “Toàn bộ … nơi làm việc” và gõ vào ô tìm để tra một công ty."
    ],
    notes: [
      "Trên menu: Tuyển Mentor/Mentee → Tuyển Mentor → Báo cáo (mục đầu tiên của nhánh).",
      "Mentor gia hạn không qua chấm hồ sơ hay phỏng vấn nên không tính vào phễu; mục 4 đếm theo người: mời, đồng ý, từ chối, chưa trả lời.",
      "“Không đạt” / “Rút đơn” ở vòng nào được đọc từ lịch sử quyết định và phiếu phỏng vấn đã nộp — cùng cách với file xuất kết quả tuyển.",
      "Cấp bậc đọc từ chức danh tự khai bằng luật chữ (Việt – Anh, viết tắt như GĐ, PGĐ, VP); chức danh máy không đọc ra cấp nằm ở “Chưa xếp được”. Công ty: tên viết khác nhau của cùng một nơi được gộp (vd. “NH TMCP Quân Đội” = “MB Bank”).",
      "Nhóm ngành lấy từ Vòng 2 ghép cặp (gồm các lần BTC / Support team đổi tay); người chưa lưu nhóm dùng nhóm máy đề xuất.",
      "Chỉ Core team / Support team có quyền vận hành mùa xem được; mentor phỏng vấn không xem được vì trang có tên và kết quả của mọi người nộp đơn."
    ],
    updated: "08/10/2026"
  },
  "/interviews/ca-mentee": {
    title: "Ca phỏng vấn mentee",
    summary: "Tình hình các ca phỏng vấn mentee: số chỗ, số người đã đặt, ca còn trống/đã kín; BTC cấu hình ghế, địa điểm và gửi thư mời chọn ca.",
    steps: [
      "Xem số liệu tổng: “Đã mời phỏng vấn”, “Đã nhận thư, chưa chọn ca”, “Đã chọn ca”, “Chờ thư mời”; từng ca hiện số chỗ đã đặt / số ghế, “Đã đầy” khi kín.",
      "BTC: “Điền nhanh cho mọi ca” để đặt cùng số ghế/địa điểm cho tất cả ca; hoặc sửa số ghế, địa điểm, tick “Đã đóng” trên dòng của từng ca rồi “Lưu”.",
      "BTC: bấm “Gửi thư mời chọn ca” để gửi cho những người còn “Chờ thư mời” (hệ thống tôn trọng hạn mức thư 24 giờ).",
      "Khi BTC mở lại chọn ca cho bạn chưa chọn (hạn riêng): khung “Mở lại chọn ca cho bạn chưa chọn” hiện số bạn được mở lại và hạn mới. “Xem thư mẫu”, bấm “Gửi thử cho tôi”, rồi “Gửi thư cho … bạn” → “Xác nhận gửi”. Bấm lại nếu còn người chờ thư.",
      "Bấm “Mở danh sách theo ca, check-in và chấm phỏng vấn” để sang màn hình phỏng vấn trực tiếp."
    ],
    notes: [
      "Support team xem được tình hình nhưng không sửa ca, không gửi thư mời.",
      "Mở lại chọn ca chỉ áp dụng cho người được BTC gia hạn riêng; người đã chọn ca vẫn theo hạn cũ (cần đổi thì Support/BTC dùng “Đổi ca phỏng vấn” ở màn hình phỏng vấn trực tiếp). Thư gửi thử không chứa link thật của ai.",
      "Gửi lại thư mời cho MỘT ứng viên (vd. gõ sai email): mở hồ sơ ở Tuyển Mentor/Mentee → Tuyển Mentee → Hồ sơ mentee, dùng bảng “Thư mời chọn ca phỏng vấn”."
    ],
    updated: "02/10/2026"
  },
  "/interviews/phieu-cham-mentee": {
    title: "Phiếu chấm & hướng dẫn mentee",
    summary: "BTC cài phiếu chấm phỏng vấn mentee và Handbook cho từng mùa. Mùa chưa có phiếu riêng dùng phiếu lưu gần nhất.",
    steps: [
      "Chọn mùa ở đầu trang; dòng trạng thái cho biết mùa đang có phiếu riêng hay đang dùng phiếu của mùa khác.",
      "Sửa tên tiêu chí, trọng số (tổng phải đúng 100%), câu hỏi cốt lõi, mô tả 1/3/5, câu hỏi gợi ý; “Thêm tiêu chí”, “Lên”/“Xuống”, “Xoá tiêu chí”.",
      "Bấm “Lưu phiếu chấm mùa …” — phiếu lên phiên bản mới; form chấm đang mở phải tải lại.",
      "Phần Handbook: chọn file Word (.docx) rồi “Tải Handbook lên” — ảnh trong file bị bỏ, giữ chữ, tiêu đề và bảng."
    ],
    notes: [
      "Chỉ Super Admin, Admin, Core Team có quyền vận hành mùa.",
      "Điểm đã chấm giữ nguyên nội dung phiếu lúc chấm — sửa phiếu về sau không đổi điểm cũ."
    ],
    updated: "02/10/2026"
  },
  "/interviews/thu-xac-nhan-mentor": {
    title: "Thư xác nhận lịch PV cho mentor",
    summary: "Gửi thư xác nhận lịch phỏng vấn cho mentor đăng ký chấm: đọc Google Sheet đăng ký, ghép buổi – phòng – cơ sở – tài khoản của từng người.",
    steps: [
      "Dán link Google Sheet mentor đăng ký phỏng vấn (chia sẻ “Bất kỳ ai có đường liên kết đều xem được”), bấm “Đọc danh sách”.",
      "Xem các buổi đọc từ ca phỏng vấn, danh sách từng người và trạng thái, thư xem trước.",
      "Người “Chưa có quyền phỏng vấn”: cấp quyền trước (nút cấp quyền trên trang hoặc “Danh sách nhân sự tuyển sinh”).",
      "Bấm “Gửi thử cho tôi”, kiểm hộp thư; rồi gõ đúng số người và bấm “Gửi thư cho N mentor”."
    ],
    notes: [
      "Chỉ quản trị viên. Ai đã nhận thư của đợt này không nhận lần hai; bấm gửi lại chỉ gửi người còn thiếu.",
      "Người chưa từng đăng nhập nhận link đặt mật khẩu riêng trong thư."
    ],
    updated: "02/10/2026"
  },
  "/": {
    title: "Tổng quan",
    summary: "Trang chủ sau khi đăng nhập: xem nhanh tình hình mentoring của mùa đang chọn — recap theo tháng, mentee cần follow-up, quy mô dữ liệu và các cảnh báo dữ liệu cần rà soát.",
    steps: [
      "Chọn mùa ở ô “Mùa vận hành” trên thanh trên cùng. Dải “Tháng đang xem” cho biết tháng đang dùng: tháng hiện tại, hoặc tháng gần nhất có dữ liệu.",
      "Nếu có thẻ “Công việc của tôi”, bấm “Xem công việc của tôi” để xử lý các việc tuyển chọn đang giao cho bạn.",
      "Xem “Chỉ số chính” và “Chỉ số theo dõi”; thẻ “Chưa có recap 2 tháng liên tiếp” chuyển màu đỏ nghĩa là cần liên hệ follow-up.",
      "Ở bảng “Mentee cần follow-up”, bấm “Mở queue” để sang danh sách việc, hoặc “Xem mentee” để mở hồ sơ từng người.",
      "Bấm “Xem Operations” ở bảng “Top mentor theo số recap tháng này” để mở dashboard vận hành chi tiết của cùng tháng.",
      "Kéo xuống “Cảnh báo dữ liệu cần rà soát”, bấm “Mở trang” ở từng dòng để sửa dữ liệu thiếu hoặc email trùng."
    ],
    notes: [
      "Reviewer và Viewer chỉ thấy bản rút gọn gồm 4 chỉ số: “Mùa trong phạm vi”, “Ứng tuyển”, “Tổng match”, “Match active”. Reviewer thấy thêm thẻ “Công việc của tôi” khi có việc được giao.",
      "Thẻ “Công việc của tôi” chỉ hiện khi tài khoản đang có phân công đánh giá hồ sơ hoặc phỏng vấn; Support team không có thẻ này.",
      "Với Super admin, trang này nằm ở mục “Tổng quan vận hành hiện tại”. Khối “Đối soát Recap Chính thức” chỉ tính recap hợp lệ; recap bị loại khỏi báo cáo không vào KPI."
    ],
    updated: "02/10/2026"
  },
  "/portfolio": {
    title: "Danh mục chương trình",
    summary: "Bảng tổng hợp toàn hệ thống dành cho Super admin: số liệu gộp của mọi chương trình và tình trạng từng chương trình, không hiển thị thông tin cá nhân.",
    steps: [
      "Xem khối “Chỉ số toàn hệ thống”: tổng chương trình, ứng tuyển đang mở hoặc chờ xử lý, mentor/mentee/ghép cặp đang hoạt động, sự kiện sắp tới.",
      "Để ý hai thẻ “Vấn đề dữ liệu đang mở” và “Nhiệm vụ quá hạn”; thẻ đổi màu cảnh báo khi số lớn hơn 0.",
      "Ở bảng “Theo chương trình”, đọc cột “Tình trạng”: “Bình thường”, “Cần chú ý” hoặc “Có vấn đề dữ liệu”.",
      "Bấm tên chương trình trong bảng để mở trang riêng của chương trình đó.",
      "Muốn xem chi tiết mùa đang vận hành, chuyển sang mục “Tổng quan vận hành hiện tại” trên menu."
    ],
    notes: [
      "Chỉ Super admin mở được trang này. Vai trò khác bấm vào sẽ được chuyển sang trang chương trình đầu tiên mình có quyền, hoặc về “Tổng quan”.",
      "“Có vấn đề dữ liệu” khi chương trình còn data issue mở; “Cần chú ý” khi không còn data issue nhưng còn nhiệm vụ quá hạn.",
      "Ô ghi “Chưa có dữ liệu” hoặc “Chưa liên kết đủ dữ liệu” nghĩa là chưa có nguồn số liệu tin cậy, không phải bằng 0."
    ],
    updated: "02/10/2026"
  },
  "/my-work": {
    title: "Công việc của tôi",
    summary: "Hộp việc cá nhân: liệt kê các phân công đánh giá hồ sơ và phỏng vấn đang giao cho chính tài khoản của bạn, kèm trạng thái và hạn hoàn tất.",
    steps: [
      "Xem dải tóm tắt “Cần làm”, “Đang làm”, “Quá hạn”, “Hoàn tất” để biết khối lượng việc của mình.",
      "Bấm “Tất cả”, “Đánh giá hồ sơ” hoặc “Phỏng vấn” để lọc theo loại việc. Việc còn phải làm luôn nằm trên cùng (việc quá hạn tô đỏ đứng đầu, rồi đến hạn gần nhất); việc đã nộp xếp bên dưới, mới nhất trước.",
      "Bấm “Mở” (việc mới), “Tiếp tục” (đang làm) hoặc “Xem lại” (đã nộp) để mở chi tiết ngay trên danh sách.",
      "Việc “Phỏng vấn” mentor đã đặt lịch hiện dòng “Lịch phỏng vấn: …” (ngày, giờ Việt Nam) ngay trên danh sách.",
      "Chấm điểm trong khung chi tiết, bấm “Lưu nháp” để lưu tạm hoặc “Nộp Review” khi đã chấm xong.",
      "Bấm “Mở toàn màn hình” nếu cần chỗ đọc đơn rộng hơn; bấm “Đóng” hoặc phím Esc để quay về đúng chỗ cũ trong danh sách."
    ],
    notes: [
      "Dành cho Super admin, Admin, Core team, Support team và Reviewer. Mỗi người chỉ thấy việc tuyển chọn giao cho chính mình, kể cả Super admin. Viewer không vào được.",
      "Thẻ vàng “Mentoring issue cần xử lý” (Super admin, Admin, Core team, Support team): báo cáo mentor/mentee gửi qua link Báo ban tổ chức còn “Mới” hoặc “Đang xử lý”. Không giao riêng ai — cả nhóm cùng thấy; bấm “Mở” để xử lý. Đổi sang “Đã xử lý” thì báo cáo tự rời thẻ.",
      "Thẻ “Xử lý Drop Case”: các Drop Case giao cho chính bạn. Bấm “Bắt đầu làm” để chuyển sang “Đang làm”, “Mở” để tới cặp ghép và ghi kết quả. Việc chỉ chuyển “Hoàn tất” khi case được đóng; đổi trạng thái case không tự đổi trạng thái công việc.",
      "Việc bị huỷ phân công, chuyển cho người khác, hoặc hồ sơ đã rút/đã có kết quả cuối sẽ tự rời khỏi danh sách của bạn.",
      "Nhãn “Sắp đến hạn” hiện khi còn dưới 2 ngày tới hạn. Việc “Cần làm rõ” được tính vào “Đang làm”, không phải “Hoàn tất”."
    ],
    updated: "02/01/2027"
  },
  "/operations": {
    title: "Tổng quan vận hành",
    summary: "Dashboard KPI vận hành của mùa đang chọn (tiêu đề trang ghi “Vận hành”): recap, mentee/mentor active, sự kiện và mentee cần follow-up theo từng tháng.",
    steps: [
      "Chọn mùa ở “Mùa vận hành” trên thanh trên cùng, rồi chọn tháng ở ô “Tháng vận hành”.",
      "Đọc các thẻ KPI và dòng giải thích dưới thẻ, ví dụ “Tỷ lệ mentee active” có tử số khác thẻ “Mentee active”.",
      "Bấm “Xem danh sách cần follow-up”, “Xem lỗi dữ liệu” hoặc “Công việc quá hạn” để mở danh sách việc tương ứng của tháng đang xem.",
      "Dùng “Theo dõi tháng”, “Phân tích cộng đồng mentor/mentee”, “Quản lý sự kiện & tham gia” để sang các màn hình liên quan.",
      "Ở bảng “Mentee cần follow-up”, bấm “Xem mentee” để mở hồ sơ; danh sách dài hơn 20 dòng thì bấm dòng “Xem thêm” để hiện tiếp.",
      "Nếu có mục “Recap cần rà soát ngày/tháng”, bấm “Sửa” để chỉnh recap ghi nhận ngoài khung mùa vận hành."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Reviewer và Viewer không vào được.",
      "Nút “Thêm recap thủ công” và “Sửa” chỉ hiện với Super admin, Admin, Core team có phạm vi vận hành.",
      "Tháng chưa chốt chỉ để theo dõi nội bộ, không dùng cho KPI chính thức. Danh sách follow-up là gợi ý từ dữ liệu recap, chưa phải trạng thái xử lý."
    ],
    updated: "02/10/2026"
  },
  "/operations/tasks": {
    title: "Nhiệm vụ & phân công",
    summary: "Hàng đợi công việc vận hành theo tháng (tiêu đề trang ghi “Việc cần xử lý”): follow-up mentee thiếu recap, lỗi dữ liệu, việc thủ công, kèm người phụ trách và hạn xử lý.",
    steps: [
      "Bấm nhanh “Cần follow-up”, “Lỗi dữ liệu”, “Quá hạn”, hoặc chọn “Trạng thái”, “Người phụ trách”, “Loại việc”, “Ưu tiên” rồi bấm “Lọc”; bấm “Xóa lọc” để bỏ.",
      "Sau khi đã đối chiếu recap, kiểm tra “Tháng kiểm tra” rồi bấm “Tạo danh sách follow-up tháng” để tạo việc cho mentee có match active nhưng 2 tháng liền chưa có recap.",
      "Ở khung “Tạo công việc thủ công”, nhập “Tiêu đề”, chọn “Loại công việc”, “Mức độ ưu tiên”, “Người phụ trách”, “Hạn xử lý”, rồi bấm “Tạo công việc”.",
      "Ở thẻ của từng việc, chọn trạng thái và/hoặc người phụ trách mới rồi bấm “Cập nhật”; muốn ghi chú nội bộ thì nhập rồi bấm “Thêm ghi chú”.",
      "Xem việc giao cho mình ở mục “Việc của tôi”; bấm “Export CSV” để tải danh sách đang lọc."
    ],
    notes: [
      "Super admin, Admin, Core team tạo và cập nhật được việc. Support team chỉ xem (mở từ các nút trên “Tổng quan vận hành”); Reviewer, Viewer không vào được.",
      "Tháng của hàng đợi theo tháng đang chọn khi mở từ “Tổng quan vận hành”; mở từ menu là tháng hiện tại. Tạo follow-up lại cùng tháng sẽ bỏ qua mục đã có, không tạo trùng.",
      "Ô sửa nhanh chỉ hiện cho 8 việc đầu mỗi bảng; hãy lọc hẹp lại để thấy việc cần sửa. File “Export CSV” có tên mentee/mentor, chỉ dùng nội bộ."
    ],
    updated: "02/10/2026"
  },
  "/operations/cross-mentoring": {
    title: "Cross Mentoring",
    summary: "Gom đăng ký của Mentee thành nhóm, gán Cross Mentor và chốt nhóm, theo “Mùa vận hành” đang chọn.",
    steps: [
      "Bật công tắc ở “Form Mentee”, “Form Mentor” để mở nhận đăng ký, tắt để đóng. Sửa câu hỏi thì bấm tên form.",
      "Bấm “Xem đăng ký Mentee” hoặc “Xem đăng ký Mentor” để lọc, tìm; bấm một dòng để đọc đủ câu trả lời. “Chờ lâu” là đăng ký chờ gom quá 14 ngày.",
      "Bấm “Tạo nhóm”, tick các mentee cần gom, chọn “Lĩnh vực” (có dòng gợi ý) và “Mentor”. Chưa đủ thì bấm “Lưu nháp”; đủ mentee, Mentor và lĩnh vực thì bấm “Chốt nhóm”.",
      "Lọc bảng nhóm theo trạng thái, lĩnh vực, người tạo, ngày tạo; bấm tiêu đề cột để sắp xếp. “Xuất Excel” tải đúng các dòng đang hiện.",
      "Bấm một dòng để xem chi tiết và lịch sử nhóm. Sửa, xóa hoặc hủy ở cột “Thao tác”.",
      "Tick các nhóm Đã chốt rồi bấm “Gửi mail các nhóm đã chọn” (hoặc “Gửi mail” ở từng dòng). Xem trước từng mail, sửa nội dung nếu cần, chọn người nhận, bấm “Gửi” rồi “Xác nhận gửi”.",
      "Có người bị lỗi: bấm “Gửi lại mail” của nhóm, hệ thống tick sẵn đúng những người chưa nhận được.",
      "Admin bấm “Danh mục lĩnh vực” để thêm, sửa, xóa lĩnh vực của mùa, bấm “Mẫu mail” để sửa hai mẫu mail. Điền hotline vào mẫu trước lần gửi đầu tiên."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team có phạm vi vận hành của mùa.",
      "Nhóm quá 4 mentee phải ghi lý do; bỏ người khỏi nhóm đã chốt cũng vậy. Lý do lưu vào lịch sử.",
      "Mentor được tính một nhóm khi bấm “Chốt nhóm”, theo tháng giờ Việt Nam. Mentor đã đủ thì chỉ Admin gán thêm được, sau khi xác nhận.",
      "Nhóm chỉ chuyển “Đã gửi mail” khi Mentor và mọi mentee trong nhóm đều đã được gửi. Mỗi mail gửi hoặc lỗi đều nằm trong lịch sử nhóm.",
      "Nhóm chưa gửi mail thì xóa được và mã được cấp lại. Nhóm đã gửi mail chỉ hủy được, mã không cấp lại."
    ],
    updated: "26/12/2026"
  },
  "/operations/issues/mentee": {
    title: "Mentee's issue",
    summary: "Báo cáo mentor gửi ban tổ chức về mentee của mình (chưa liên hệ, quá bận, im lặng, nhiều lần huỷ hẹn…), để Core team và Support team theo dõi và xử lý.",
    steps: [
      "Bấm “Tất cả”, “Mới”, “Đang xử lý” hoặc “Đã xử lý” để lọc theo trạng thái; số trong ngoặc là số báo cáo của từng trạng thái.",
      "Danh sách xếp mới nhất trước; cột “Gửi lúc (giờ VN)” theo giờ Việt Nam. Dòng cuối bảng ghi tổng số báo cáo đang hiện.",
      "Bấm vào một dòng để mở chi tiết: người gửi, tên mentor, tên mentee, các vấn đề đã chọn, nội dung khác và đề xuất (chữ + nút nghe bản thu nếu có).",
      "Ở khung “Xử lý”, chọn trạng thái, ghi chú nội bộ nếu cần, rồi bấm “Lưu”."
    ],
    notes: [
      "Mentee's issue = mentor báo về mentee.",
      "Link gửi cho người tham gia: mentor dùng /mentor/bao-btc-mentoring-issue, mentee dùng /mentee/bao-btc-mentoring-issue — không cần đăng nhập. Danh sách vấn đề có 7 mục, mục 7 “Nội dung khác” bắt buộc gõ chữ hoặc thu âm.",
      "Mở được: Super admin, Admin, Core team, Support team. Reviewer, Viewer không vào được.",
      "Tên ghi đúng như người điền nhập. Hệ thống tự dò khớp tên với cặp ghép đang hoạt động của mùa hiện tại để hiện link “Hồ sơ” / “Mở cặp ghép”; không khớp thì chỉ hiện tên.",
      "Bản thu chỉ nghe được trong 15 phút sau khi mở trang; hết hạn thì tải lại trang. Báo cáo còn “Mới” / “Đang xử lý” cũng hiện trong “Công việc của tôi”."
    ],
    updated: "16/12/2026"
  },
  "/operations/issues/mentor": {
    title: "Mentor's issue",
    summary: "Báo cáo mentee gửi ban tổ chức về mentor của mình (chưa liên hệ, quá bận, im lặng, nhiều lần huỷ hẹn…), để Core team và Support team theo dõi và xử lý.",
    steps: [
      "Bấm “Tất cả”, “Mới”, “Đang xử lý” hoặc “Đã xử lý” để lọc theo trạng thái; số trong ngoặc là số báo cáo của từng trạng thái.",
      "Danh sách xếp mới nhất trước; cột “Gửi lúc (giờ VN)” theo giờ Việt Nam. Dòng cuối bảng ghi tổng số báo cáo đang hiện.",
      "Bấm vào một dòng để mở chi tiết: người gửi, tên mentor, tên mentee, các vấn đề đã chọn, nội dung khác và đề xuất (chữ + nút nghe bản thu nếu có).",
      "Ở khung “Xử lý”, chọn trạng thái, ghi chú nội bộ nếu cần, rồi bấm “Lưu”."
    ],
    notes: [
      "Mentor's issue = mentee báo về mentor.",
      "Link gửi cho người tham gia: mentor dùng /mentor/bao-btc-mentoring-issue, mentee dùng /mentee/bao-btc-mentoring-issue — không cần đăng nhập. Danh sách vấn đề có 7 mục, mục 7 “Nội dung khác” bắt buộc gõ chữ hoặc thu âm.",
      "Mở được: Super admin, Admin, Core team, Support team. Reviewer, Viewer không vào được.",
      "Tên ghi đúng như người điền nhập. Hệ thống tự dò khớp tên với cặp ghép đang hoạt động của mùa hiện tại để hiện link “Hồ sơ” / “Mở cặp ghép”; không khớp thì chỉ hiện tên.",
      "Bản thu chỉ nghe được trong 15 phút sau khi mở trang; hết hạn thì tải lại trang. Báo cáo còn “Mới” / “Đang xử lý” cũng hiện trong “Công việc của tôi”."
    ],
    updated: "16/12/2026"
  },
  "/operations/issues": {
    title: "Chi tiết Mentoring issue",
    summary: "Một báo cáo Mentoring issue: ai gửi, gửi lúc nào, các vấn đề, nội dung khác, đề xuất, và khung xử lý (trạng thái + ghi chú nội bộ).",
    steps: [
      "Bấm “Tất cả”, “Mới”, “Đang xử lý” hoặc “Đã xử lý” để lọc theo trạng thái; số trong ngoặc là số báo cáo của từng trạng thái.",
      "Danh sách xếp mới nhất trước; cột “Gửi lúc (giờ VN)” theo giờ Việt Nam. Dòng cuối bảng ghi tổng số báo cáo đang hiện.",
      "Bấm vào một dòng để mở chi tiết: người gửi, tên mentor, tên mentee, các vấn đề đã chọn, nội dung khác và đề xuất (chữ + nút nghe bản thu nếu có).",
      "Ở khung “Xử lý”, chọn trạng thái, ghi chú nội bộ nếu cần, rồi bấm “Lưu”."
    ],
    notes: [
      "Mỗi lần “Lưu” ghi người xử lý, lúc xử lý xong và một dòng vào sổ thao tác quản trị.",
      "Link gửi cho người tham gia: mentor dùng /mentor/bao-btc-mentoring-issue, mentee dùng /mentee/bao-btc-mentoring-issue — không cần đăng nhập. Danh sách vấn đề có 7 mục, mục 7 “Nội dung khác” bắt buộc gõ chữ hoặc thu âm.",
      "Mở được: Super admin, Admin, Core team, Support team. Reviewer, Viewer không vào được.",
      "Tên ghi đúng như người điền nhập. Hệ thống tự dò khớp tên với cặp ghép đang hoạt động của mùa hiện tại để hiện link “Hồ sơ” / “Mở cặp ghép”; không khớp thì chỉ hiện tên.",
      "Bản thu chỉ nghe được trong 15 phút sau khi mở trang; hết hạn thì tải lại trang. Báo cáo còn “Mới” / “Đang xử lý” cũng hiện trong “Công việc của tôi”."
    ],
    updated: "16/12/2026"
  },
  "/operations/monthly": {
    title: "Báo cáo tháng",
    summary: "Báo cáo hoạt động của một tháng, chỉ xem (tiêu đề trang ghi “Báo cáo hoạt động tháng”): số recap, sự kiện, lượt tham gia và cho biết tháng đã chốt hay chưa.",
    steps: [
      "Chọn tháng ở ô “Tháng” rồi bấm “Xem”; tháng có ghi “· đã chốt” là tháng chốt gần nhất.",
      "Đọc dòng dưới “Tháng đã chốt gần nhất”: tháng đã chốt thì KPI dùng được cho báo cáo, tháng chưa chốt chỉ để theo dõi nội bộ.",
      "Xem khối “Tổng quan tháng”; để ý thẻ “Recap chưa khớp match” để rà soát recap chưa gắn với ghép cặp nào.",
      "Ở bảng “Sự kiện trong tháng”, bấm “Xem chi tiết tham gia” để xem điểm danh từng sự kiện.",
      "Bấm “Mở Operations chi tiết” để sang dashboard vận hành cùng tháng, hoặc “Quản lý sự kiện” để mở danh sách sự kiện."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team (Support team mở qua nút “Theo dõi tháng” trên “Tổng quan vận hành”). Reviewer, Viewer không vào được.",
      "Nút “Tạo recap thủ công” và “Tạo sự kiện” chỉ hiện với Super admin, Admin, Core team có phạm vi vận hành.",
      "Trang luôn tính theo mùa vận hành hiện hành, không có ô chọn mùa. “Tỷ lệ tham gia” = số đã tham gia chia cho (đã tham gia + vắng)."
    ],
    updated: "02/10/2026"
  },
  "/operations/intelligence": {
    title: "Phân tích mùa",
    summary: "Trang “Phân tích cộng đồng”: nhìn lại cơ cấu mentor/mentee của mùa đang vận hành, chất lượng Matching, nhóm thiếu mentor, mentor quá tải và các đề xuất hành động.",
    steps: [
      "Đọc thẻ “Tình trạng hoạt động của cộng đồng” để biết “Tháng phân tích”, rồi xem các ô số liệu: “Tổng mentor”, “Mentor active”, “Nhóm thiếu mentor”, “Mentor quá tải”, “Mentee cần kết nối lại”.",
      "Kéo xuống các phần “Hoạt động Mentor”, “Hoạt động Mentee”, “Phân tích Matching”, “Hoạt động theo nhóm” để xem biểu đồ và bảng theo ngành, chuyên môn, ngành học, Support Team.",
      "Ở bảng “Cung-cầu Mentor và Mentee theo phân khúc”, đọc cột “Chênh lệch” và “Hành động đề xuất”: chênh lệch âm nghĩa là thiếu mentor, cần “Tuyển thêm mentor / tìm co-mentor”.",
      "Bấm “Mở danh sách nhắc nhở” ở bảng “Mentee chưa có recap theo định hướng nghề nghiệp” để sang danh sách việc nhắc mentee chưa có recap.",
      "Xem phần “Đề xuất hành động”: mỗi thẻ ghi mức ưu tiên, lý do, “Người phụ trách” và “Hành động đề xuất”.",
      "Cần số liệu ra file: bấm “Xuất CSV Mentor”, “Xuất CSV Mentee” hoặc “Xuất CSV chênh lệch”. Nút bị mờ khi bảng tương ứng chưa có dữ liệu."
    ],
    notes: [
      "Chỉ Super admin, Admin, Core team mở được trang này; vai trò khác nhận trang không tồn tại.",
      "Số liệu tính cho mùa đang vận hành, trong phạm vi chương trình bạn được cấp. Trang chỉ để đọc, không có ô chọn mùa hay chọn tháng.",
      "Ba file CSV là bảng số đếm tổng hợp theo nhóm (ngành, ngành học, phân khúc), không chứa tên hay email."
    ],
    updated: "02/10/2026"
  },
  "/operations/mail": {
    title: "Mail",
    summary: "Soạn mẫu thư gửi hàng loạt cho mentor, mentee của mùa đang vận hành; quản trị viên duyệt rồi gửi. Tab “Thư tự động” và “Nhật ký gửi” cho xem thư hệ thống tự gửi và mọi lá thư đã đi.",
    steps: [
      "Ở tab “Mẫu thư”, bấm “Soạn thông báo chung”, điền “Tên mẫu thư” (người nhận không thấy), “Tiêu đề thư” và “Nội dung thư” (văn bản thuần).",
      "Đặt con trỏ vào tiêu đề hoặc nội dung rồi bấm một nút trong khung “Chèn thông tin vào thư” (Tên người nhận, Tên mùa, Vai trò, Mã thành viên, Xưng hô (Anh/Chị)); kiểm lại ở khung “Xem trước”.",
      "Bấm “Tạo bản nháp” (hoặc “Lưu thay đổi” khi sửa) rồi báo quản trị viên duyệt. Bấm vào tên một mẫu trong danh sách để mở ra sửa.",
      "Quản trị viên: mở mẫu đang là “Bản nháp”, gõ lại đúng tiêu đề vào ô “Gõ lại tiêu đề ở trên” rồi bấm “Duyệt mẫu thư”.",
      "Quản trị viên: ở “Gửi hàng loạt”, chọn “Mẫu thư” và “Gửi cho” (có cả người đã đăng ký một sự kiện), bấm “Gửi thử cho tôi” và kiểm hộp thư của mình trước.",
      "Đọc dòng mô tả ngay dưới ô “Gửi cho” trước khi gửi: “Mentee đang tham gia mùa này” là các bạn ĐÃ ĐẬU; thư báo rớt vòng hồ sơ thì chọn “Mentee rớt vòng hồ sơ (CV)”.",
      "Gõ lại đúng số người nhận vào ô “Gõ lại số … để xác nhận”, bấm “Bắt đầu gửi”. Mỗi lần chạy gửi tối đa 25 thư; phần còn lại bấm “Gửi tiếp” ở “Lô đang gửi dở”.",
      "Tự dựng danh sách: ở “Gửi cho” chọn “Danh sách tùy chỉnh…”, tick một hoặc nhiều nguồn (Mentor, Mentee đang tham gia mùa này, Ban tổ chức, Người đăng ký một sự kiện — chọn sự kiện, “Gồm cả các buổi khác trong chuỗi”, và “Check-in”: Tất cả / Đã check-in / Chưa check-in).",
      "Muốn thêm ai: gõ tên, email hoặc mã thành viên vào ô tìm, bấm “Tìm”, rồi bấm “Thêm …” ở đúng người. Bấm “Xem danh sách người nhận”, bỏ tick người không gửi, gõ lại số người ở ô xác nhận và bấm “Bắt đầu gửi”.",
      "Người chưa có trong VAM OS: ở mục “3. Email ngoài VAM”, gõ mỗi dòng một người (“email”, “email, Họ tên” hoặc “Họ tên <email>”), hoặc chọn file Excel .xlsx (tối đa 2MB; sheet đầu, dòng tiêu đề có cột “Email” và “Họ tên”) rồi bấm “Đọc file Excel”. Có thể kết hợp với các nguồn VAM ở mục 1 và 2 trong cùng một lô. Bấm “Xem danh sách người nhận”, kiểm các dòng gắn nhãn “ngoài VAM”, tick ô “Tôi đã kiểm … email ngoài VAM”, gõ lại số người và bấm “Bắt đầu gửi”."
    ],
    notes: [
      "“Mã thành viên” điền mã của Mentor/Mentee (vd. UEHR0012; chưa có mã mới thì mã cũ). “Xưng hô (Anh/Chị)” chỉ dành cho Mentor: nam là “Anh”, nữ là “Chị”. Người không có mã, mentee, hoặc mentor chưa ghi giới tính thì ô đó để trống và khoảng trắng thừa tự được bỏ (“Kính gửi {{xung_ho}} {{ten_nguoi_nhan}}” thành “Kính gửi Nguyễn Văn A”).",
      "Soạn bản nháp: Super admin, Admin, Core team, Support team. Duyệt và gửi hàng loạt: chỉ Super admin, Admin. Tab “Nhật ký gửi”: Super admin, Admin, Core team.",
      "Thư không nhận thẻ HTML (dấu < và >). Sửa một mẫu đã duyệt sẽ đưa nó về “Bản nháp”; lô đang gửi dở cũng phải chờ duyệt lại mới “Gửi tiếp” được.",
      "Thư đã gửi không thu hồi được. Người thiếu email hoặc họ tên không nhận được thư; số người này hiện ngay dưới ô “Gửi cho”.",
      "Danh sách tùy chỉnh: mỗi email chỉ nhận một lá dù có mặt ở nhiều nguồn. Chỉ thêm tay được người đã có trong VAM OS và thuộc mùa này (có tư cách hoặc có đơn trong mùa) hoặc thuộc Ban tổ chức; người ngoài hệ thống thì nhập ở mục “Email ngoài VAM”. Đổi nguồn hay người thêm tay thì phải bấm “Xem danh sách người nhận” lại.",
      "Danh sách tùy chỉnh được chốt vào lô lúc bấm “Bắt đầu gửi”: “Gửi tiếp” chỉ gửi cho đúng những người đã xem, không thêm người mới đăng ký hay mới vào mùa sau đó. Ô “Vai trò” trong thư: mentor/mentee theo tư cách đang hoạt động, “ban tổ chức”, hoặc “người tham dự” với người đăng ký sự kiện và người không giữ vai trò nào trong mùa. Ô “Mã thành viên” và “Xưng hô” đọc lúc gửi, theo cùng quy tắc với các nhóm khác: người lấy từ danh bạ có mã, mentor có Anh/Chị; người lấy từ tài khoản BTC hay phiếu đăng ký sự kiện thì hai ô để trống.",
      "Email ngoài VAM: không tạo hồ sơ thành viên. Email sai định dạng được liệt kê theo dòng và không gửi; email trùng nhau hay trùng người lấy từ VAM chỉ nhận một lá (theo hồ sơ VAM). Tối đa 300 email ngoài VAM một lô. Vai trò là “khách mời”, mã thành viên và xưng hô để trống. Tên lấy từ cột “Họ tên” hoặc phần chữ đi cùng email; người chưa có tên thì không gửi được mẫu thư có ô Tên người nhận — bước xem trước báo rõ và nút gửi khoá lại. Lô danh sách tùy chỉnh đi trong hạn mức thư chung 24 giờ của hệ thống: chạm hạn mức thì dừng, “Gửi tiếp” sau."
    ],
    updated: "09/11/2026"
  },
  "/recaps/create": {
    title: "Tạo báo cáo",
    summary: "Trang “Tạo mentoring recap”: ghi nhận thủ công một buổi mentoring khi mentor/mentee quên nộp recap qua form chính thức.",
    steps: [
      "Chọn “Mùa (season_code)” và “Ngày họp (meeting_date)” — hai ô bắt buộc.",
      "Gõ tên, email hoặc công ty vào ô “Mentor”; tên, email hoặc trường vào ô “Mentee”; bấm chọn đúng người trong danh sách hiện ra (bấm “Xoá” để chọn lại).",
      "Kiểm ô “match_id (tự động phát hiện)”: hệ thống tự dò cặp mentor–mentee. Cần gắn match khác thì tick “Nâng cao: chọn match_id thủ công”.",
      "Chọn “Loại hình” (Mentoring 1–1, Cross-mentoring, Mentoring theo nhóm…) và “Trạng thái” (mặc định “Đã ghi nhận”); điền “recap_url”, “recap_note / summary”, “admin_notes” nếu có.",
      "Bấm “Tạo recap”. Khi báo “Đã tạo recap thành công.”, bấm “Quay lại Rà soát dữ liệu”, hoặc tải lại trang để nhập buổi khác."
    ],
    notes: [
      "Chỉ Super admin, Admin, Core team có quyền vận hành mùa mới tạo được. Phải chọn ít nhất Mentor, Mentee hoặc Match.",
      "Mỗi match chỉ có một recap cho một ngày họp: trùng ngày, hệ thống từ chối.",
      "Recap tạo ở đây được đánh dấu nguồn admin_input và ghi vào nhật ký kiểm tra (audit)."
    ],
    updated: "02/10/2026"
  },
  "/ai": {
    title: "Công cụ AI",
    summary: "Trợ lý AI giúp tìm ý tưởng hoạt động, viết content, soạn brief cho Canva AI, tra xu hướng ngành và soạn văn bản hành chính. Mọi kết quả phải được đọc lại trước khi dùng.",
    steps: [
      "Chọn công cụ: “Tìm ý tưởng hoạt động”, “Viết content”, “Brief thiết kế cho Canva AI”, “Xu hướng ngành tại Việt Nam” hoặc “Soạn thảo văn bản”.",
      "Điền các ô của công cụ (chủ đề, brief, câu hỏi…). Có thể đính kèm tối đa 3 file PDF, DOCX, XLSX, TXT, CSV, MD, mỗi file 8MB; file scan dạng ảnh không đọc được.",
      "Với “Soạn thảo văn bản”: chọn “Loại văn bản”, nhập đủ “Nội dung / dữ kiện” (thiếu thì AI để trống […]); có thể thêm “File mẫu tham chiếu” để AI học bố cục.",
      "Với “Xu hướng ngành tại Việt Nam”: xem dòng báo đã bật tìm kiếm web hay chưa. Chưa bật thì câu trả lời chỉ là kiến thức chung, không có link kiểm chứng.",
      "Bấm “Chạy trợ lý” và chờ (có thể tới 1 phút). Muốn kết quả khác thì sửa ô nhập rồi bấm “Chạy lại”.",
      "Đọc lại kết quả, rồi bấm “Tải Word”, “Tải PDF” hoặc “Sao chép” để giữ lại."
    ],
    notes: [
      "Dùng được: Super admin, Admin, Core team, Support team. Thẻ “Báo cáo Ban điều hành” (chỉ gửi số liệu tổng của mùa, không có tên) chỉ Super admin, Admin thấy.",
      "Nội dung nhập và file đính kèm được gửi sang DeepSeek (máy chủ ở nước ngoài): không dán họ tên, email, SĐT, MSSV của mentor/mentee.",
      "App không lưu kết quả và không giữ file: rời trang là mất, hãy tải Word/PDF về trước."
    ],
    updated: "02/10/2026"
  },
  "/people": {
    title: "Cộng đồng VAM",
    summary: "Danh bạ hồ sơ người tham gia trong hệ thống, gồm mentor và mentee của các mùa. Dùng để tra cứu một người và mở hồ sơ CRM đầy đủ của họ.",
    steps: [
      "Gõ tên, email hoặc số điện thoại vào ô “Tìm theo tên, email hoặc số điện thoại”.",
      "Thu hẹp bằng ô “Giới tính”; bấm “Xoá bộ lọc” để xem lại toàn bộ. Mặc định người mới thêm gần đây đứng đầu; chọn “Tên A-Z” ở ô sắp xếp để xem theo tên. Dùng “Trước” / “Sau” cuối bảng để chuyển trang.",
      "Bấm vào một dòng để mở hồ sơ: “Trạng thái tham gia”, “Lịch sử VAM”, “Ghi chú CRM”, các match và hoạt động sự kiện của người đó.",
      "Trong hồ sơ, ghi lại liên hệ bằng “Thêm ghi chú CRM”; người nghỉ mùa này thì dùng “Chuyển sang Không tham dự” ở khung “Trạng thái tham gia”.",
      "Hồ sơ mentor: khung “Số mentee tối đa mùa …” (trong “Mentor profile”) cho biết mùa này mentor nhận tối đa mấy mentee, đang nhận mấy, còn mấy chỗ. Core team trở lên gõ số mới vào ô “Đổi thành” rồi bấm “Lưu”.",
      "Bạn Support team làm mentee không qua phỏng vấn: mở hồ sơ bạn đó, ở khung “Support team” tích “Là Support team” rồi bấm “Lưu” — bạn thành mentee của mùa hiện tại ngay (đơn được duyệt, có hồ sơ mentee, tư cách đang hoạt động), không cần gửi thư hay chạy SQL.",
      "Hồ sơ trùng, nhập sai hoặc thử nghiệm: bấm “Xoá khỏi hệ thống”, gõ lại họ tên, ghi “Lý do xoá” rồi bấm “Xoá hẳn khỏi hệ thống”."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Danh sách chỉ gồm hồ sơ trong phạm vi chương trình bạn được cấp quyền.",
      "Đổi Tham dự / Không tham dự và xoá hồ sơ: mentor do Core team trở lên; mentee thì Support team cũng làm được. Người mang nhiều vai trò tính theo mức chặt hơn.",
      "Số mentee tối đa: Support team xem được, chỉ Core team trở lên (có quyền vận hành mùa) sửa được, từ 1 đến 10. Không hạ được thấp hơn số mentee mentor đang nhận — huỷ cặp ở trang Ghép cặp trước. Số này là trần khi ghép cặp; riêng Vòng 2 mỗi mentor tự chọn tối đa 2 mentee.",
      "Tích “Support team”: Support team, Core team, Admin và Super admin làm được (cần quyền vận hành mùa). Chỉ áp cho mùa đang vận hành, sang mùa mới tự theo mùa mới — không phải chạy lại SQL. Không có lệnh bỏ tích: đã thành mentee rồi mà muốn ngừng thì đổi tư cách ở khung “Trạng thái tham gia”. Bạn có đơn mentee mùa này đã bị từ chối hoặc đã rút, hay tư cách mentee đã ngừng, thì chưa tích được — ban tổ chức xử lý hồ sơ trước.",
      "Xoá hẳn không hoàn lại được. Hồ sơ còn dữ liệu chương trình thì hệ thống không cho xoá — dùng “Chuyển sang Không tham dự” thay vào đó."
    ],
    updated: "13/10/2026"
  },
  "/mentors": {
    title: "Mentor",
    summary: "Danh sách mentor chính thức của mùa đang chọn, kèm số mentee đang phụ trách, ngành, chức năng và công ty. Dùng để tra cứu và theo dõi tải của từng mentor.",
    steps: [
      "Chọn mùa ở ô “Mùa vận hành” trên thanh trên cùng; danh sách đổi theo mùa đó.",
      "Gõ vào ô tìm theo tên, mã mentor, email, công ty, chức danh, ngành hoặc chức năng.",
      "Lọc bằng “Ngành”, “Chức năng”, “Trạng thái mentor”, “Số mentee”, “Mentee phụ trách”, “Công ty”, “Mùa intake”, “Đợt tuyển”; bấm “Xoá bộ lọc” để bỏ lọc.",
      "Đổi thứ tự ở ô “Sắp xếp”: mặc định xếp theo mã thành viên (Core team UEHC rồi Mentor UEHR); còn có “Số mentee giảm dần”, “Mùa & Năm mentoring đầu tiên”, “Tên mentor A-Z”, “Công ty A-Z”.",
      "Bấm vào một dòng để mở hồ sơ người đó; “Xem hồ sơ” mở link hồ sơ mentor bên ngoài.",
      "Core team trở lên: bấm “Tạo mentor mới”, điền “1. Người (person)” và “2. Hồ sơ mentor”, rồi bấm “Tạo hồ sơ mentor”.",
      "Core team trở lên: bấm “Xuất Excel hồ sơ Mentor” để tải file .xlsx một sheet, mỗi mentor một dòng, đủ mọi trường hồ sơ (kể cả trường trống); CV, ảnh, link hồ sơ là đường dẫn."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Nút “Tạo mentor mới” chỉ dành cho Super admin, Admin, Core team.",
      "Hồ sơ vừa tạo chưa là thành viên chính thức của mùa nên chưa hiện ở đây — tìm ở “Cộng đồng VAM”. Email đã có thì bấm “Liên kết với người này” để khỏi tạo trùng.",
      "“Đang hoạt động” nghĩa là mentor có ít nhất một match đang active. Mentor “Không tham dự” trong mùa sẽ không nằm trong danh sách này.",
      "Cột “Mùa & Năm mentoring đầu tiên” đọc từ mã cũ của mentor (hoặc năm bắt đầu trên hồ sơ); mã cũ không còn hiện trên danh sách nhưng vẫn tìm được bằng ô tìm.",
      "File Excel gồm cả danh sách của mùa đang chọn (ô tìm và bộ lọc trên màn hình không áp vào file). Chỉ Super admin, Admin, Core team có quyền vận hành mùa đó mới tải được; ghi chú admin trên hồ sơ không được xuất."
    ],
    updated: "06/11/2026"
  },
  "/mentees": {
    title: "Mentee",
    summary: "Danh sách mentee chính thức của mùa đang chọn, kèm thông tin học tập và mentor hiện tại. Dùng để tra cứu mentee và xem ai đã có, ai chưa có mentor.",
    steps: [
      "Chọn mùa ở ô “Mùa vận hành” trên thanh trên cùng; danh sách đổi theo mùa đó.",
      "Gõ vào ô “Tìm theo tên, email, mã thành viên, MSSV, ngành hoặc mentor”.",
      "Lọc bằng “Mã trường”, “Mentor” (“Có mentor” / “Chưa có mentor”), “Trạng thái match”, “Ngành”, “Mùa intake”, “Đợt tuyển”; bấm “Xoá bộ lọc” để bỏ lọc.",
      "Đổi thứ tự ở ô “Sắp xếp”: mặc định xếp theo mã thành viên (Support team UEHS rồi Mentee UEHE); còn có “Mã trường A-Z”, “Tên mentee A-Z”, “Mùa & Năm mentoring đầu tiên”.",
      "Bấm vào một dòng để mở hồ sơ mentee; dùng “Xem match”, “Xem mentor”, “Xem profile” trên dòng để sang match, hồ sơ mentor hoặc link profile.",
      "Core team trở lên: bấm “Tạo mentee mới”, điền “1. Người (person)” và “2. Hồ sơ mentee”, rồi bấm “Tạo hồ sơ mentee”.",
      "Core team trở lên: bấm “Xuất Excel hồ sơ Mentee” để tải file .xlsx một sheet, mỗi mentee một dòng, đủ mọi trường hồ sơ (kể cả trường trống); link, tệp đính kèm là đường dẫn."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Nút “Tạo mentee mới” chỉ dành cho Super admin, Admin, Core team.",
      "Đổi Tham dự / Không tham dự hoặc xoá một mentee làm trong hồ sơ người đó; với mentee, Support team cũng làm được.",
      "Hồ sơ vừa tạo chưa là thành viên chính thức của mùa nên chưa hiện ở đây — tìm ở “Cộng đồng VAM”.",
      "Cột “Mùa & Năm mentoring đầu tiên” đọc từ mã cũ của mentee; chưa có mã cũ thì là Mùa 12 - Năm 2026. Mã cũ không còn hiện trên danh sách nhưng vẫn tìm được bằng ô tìm.",
      "File Excel gồm cả danh sách của mùa đang chọn (ô tìm và bộ lọc trên màn hình không áp vào file). Chỉ Super admin, Admin, Core team có quyền vận hành mùa đó mới tải được."
    ],
    updated: "06/11/2026"
  },
  "/participant-accounts": {
    title: "Tài khoản đăng nhập",
    summary: "Mời mentor và mentee chính thức của mùa lập tài khoản VAM OS, theo dõi ai đã nhận thư, ai đã đăng nhập. Trạng thái tài khoản thuộc về người, không thuộc về mùa.",
    steps: [
      "Chọn mùa ở ô “Mùa vận hành”; xem các thẻ “Chưa mời”, “Đã gửi thư, chưa vào”, “Đã vào”, “Không mời được”, “Thư đã gửi trong 24 giờ”.",
      "Lọc theo vai trò (“Tất cả vai trò”, “Mentor”, “Mentee”) và theo trạng thái; gõ tên hoặc email vào ô tìm (gõ không dấu cũng được).",
      "Mời một người: bấm “Mời” trên dòng của họ. Đã gửi thì nút là “Gửi lại” (link trong thư trước hết dùng được); người “Đã vào” thì là “Gửi link đặt lại mật khẩu”.",
      "Mời hàng loạt: bấm “Mời hàng loạt…”, gõ lại đúng số người để xác nhận, bấm “Bắt đầu gửi”; còn người thì bấm “Gửi tiếp … người”.",
      "Có lỗi thì mở “Chi tiết … trường hợp”; dòng “Không mời được” ghi lý do như “Chưa có email” hay “Email trùng với người khác”."
    ],
    notes: [
      "Dùng được: Super admin, Admin, Core team, Support team — và phải có quyền vận hành đúng mùa đang chọn.",
      "Mỗi lượt hàng loạt gửi tối đa 20 thư và không bao giờ gửi lại cho người đã nhận thư. Gửi lại trên từng dòng phải chờ 10 phút (“Gửi lại được sau …”).",
      `Hạn mức ${dailyEmailLimitLabel()} (gửi qua ${EMAIL_PROVIDER_NAME}) dùng chung cho mọi loại thư; chạm hạn mức thì tiếp tục vào hôm sau. Người “Không tham dự” không được mời.`
    ],
    updated: "02/10/2026"
  },
  "/applications": {
    title: "Hồ sơ ứng tuyển",
    summary: "Danh sách mọi đơn ứng tuyển mentor/mentee trong phạm vi bạn được xem, kèm trạng thái xử lý. Dùng để tra cứu, lọc, mở chi tiết từng đơn và đi tới các màn hình xử lý hàng loạt.",
    steps: [
      "Gõ tên, email, SBD hoặc mã đơn vào ô tìm kiếm phía trên bảng để tìm nhanh một ứng viên.",
      "Thu hẹp danh sách bằng các ô lọc “Trạng thái”, “Vai trò ứng tuyển”, “Mùa”, “Đợt tuyển”, “Đồng ý lưu trữ”; bấm “Xoá bộ lọc” để xem lại toàn bộ.",
      "Chọn thứ tự ở ô “Sắp xếp”: “Ngày nộp mới nhất”, “Tên ứng viên A-Z” hoặc “Trạng thái A-Z”; dùng “Trước”/“Sau” để chuyển trang.",
      "Bấm “Xem chi tiết” ở cuối dòng để mở hồ sơ đầy đủ, xem các đánh giá và ra quyết định (nếu bạn có quyền).",
      "Cần xử lý theo lô thì dùng các nút phía trên bảng: “Xuất kết quả tuyển / điểm review”, “Mời phỏng vấn hàng loạt”, “Duyệt chính thức hàng loạt”."
    ],
    notes: [
      "Trên menu, trang này có hai lối trong “Tuyển Mentor/Mentee”: “Hồ sơ mentor” (nhánh Tuyển Mentor) và “Hồ sơ mentee” (nhánh Tuyển Mentee) — mỗi lối lọc sẵn “Vai trò ứng tuyển”; đổi ô lọc đó để xem vai trò khác.",
      "Mở được: Super admin, Admin, Core team, Support team. Reviewer được chuyển sang trang “Đánh giá”.",
      "Cột “Người đánh giá hồ sơ”, “Người phỏng vấn” và nút “Xuất kết quả tuyển / điểm review” chỉ hiện cho Super admin, Admin, Core team.",
      "“Mời phỏng vấn hàng loạt” và “Duyệt chính thức hàng loạt” hiện cho cả Support team, nhưng Support team chỉ quyết định được hồ sơ Mentee; hồ sơ Mentor do Core team trở lên.",
      "Hồ sơ mentee gõ sai email: mở “Xem chi tiết”, ở bảng “Thư mời chọn ca phỏng vấn” điền email đúng rồi “Sửa email & gửi lại thư mời chọn ca” → “Xác nhận gửi”."
    ],
    updated: "02/10/2026"
  },
  "/applications/mentor-review": {
    title: "Duyệt Mentor S12",
    summary: "Hàng đợi đơn ứng tuyển Mentor mùa S12 đang ở trạng thái “Đã nộp / Chờ xử lý”. Dùng để mở từng đơn ra quyết định vòng hồ sơ, hoặc xử lý nhanh nhiều đơn trên cùng một trang.",
    steps: [
      "Gõ tên, email hoặc SBD vào ô “Tìm kiếm”, chọn “Loại Mentor” (“Mentor mới”, “Mentor cũ quay lại”, “Chưa xác định”) rồi bấm “Áp dụng”; bấm “Xóa lọc” để bỏ lọc.",
      "Xem cột “Điểm cộng” (điểm cộng theo ngày nộp) và “Trạng thái”; dùng “Trước”/“Sau” để chuyển trang (25 đơn mỗi trang).",
      "Bấm “Duyệt” ở cuối dòng để mở chi tiết đơn; ở mục “Quyết định của Admin / Core team”, chọn “Quyết định vòng hồ sơ” rồi bấm “Ghi nhận quyết định”.",
      "Xử lý nhiều đơn: tick ô ở cột “Chọn” hoặc “Chọn tất cả hồ sơ trên trang này”, nhập “Ghi chú chung” nếu cần.",
      "Bấm “Cần review thêm” hoặc “Không phù hợp” (có hộp xác nhận); kết quả hiện ở khung thông báo đầu trang."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Ô chọn và nút xử lý hàng loạt chỉ hiện cho Super admin, Admin, Core team — kết quả Mentor không do Support team quyết định.",
      "Mỗi lần xử lý hàng loạt tối đa 25 hồ sơ, chỉ trên trang đang xem. Đơn đã đổi trạng thái kể từ lúc mở trang sẽ bị bỏ qua và được báo lại.",
      "“Mời phỏng vấn” chọn trong chi tiết từng đơn hoặc ở “Mời phỏng vấn hàng loạt”. Lọc “Loại Mentor” báo lỗi khi có hơn 500 hồ sơ — gõ thêm từ khoá tìm kiếm."
    ],
    updated: "02/10/2026"
  },
  "/applications/mentee-review": {
    title: "Duyệt Mentee S12",
    summary: "Hàng đợi đơn ứng tuyển Mentee mùa S12 đang ở trạng thái “Đã nộp / Chờ xử lý”. Dùng để mở từng đơn ra quyết định vòng hồ sơ, hoặc xử lý nhanh nhiều đơn trên cùng một trang.",
    steps: [
      "Gõ tên, email hoặc SBD vào ô “Tìm theo tên, email hoặc SBD” rồi bấm “Tìm kiếm”.",
      "Xem cột “Điểm cộng” (điểm cộng theo ngày nộp) và “Trạng thái”; dùng “Trước”/“Sau” để chuyển trang (25 đơn mỗi trang).",
      "Bấm “Duyệt” ở cuối dòng để mở chi tiết đơn; ở mục “Quyết định của Admin / Core team”, chọn “Quyết định vòng hồ sơ” rồi bấm “Ghi nhận quyết định”.",
      "Xử lý nhiều đơn: tick ô ở cột “Chọn” hoặc “Chọn tất cả hồ sơ trên trang này”, nhập “Ghi chú chung” nếu cần.",
      "Bấm “Cần review thêm” hoặc “Không phù hợp” (có hộp xác nhận); kết quả hiện ở khung thông báo đầu trang."
    ],
    notes: [
      "Mở được và xử lý hàng loạt được: Super admin, Admin, Core team, Support team. Reviewer được chuyển sang trang “Đánh giá”.",
      "Mỗi lần xử lý hàng loạt tối đa 25 hồ sơ, chỉ trên trang đang xem. Đơn đã đổi trạng thái kể từ lúc mở trang sẽ bị bỏ qua và được báo lại.",
      "Ô “Điểm cộng” ghi “Chưa rõ” nghĩa là chưa đọc được mốc điểm cộng, không phải 0 điểm. Mốc được đặt ở trang “Điểm cộng theo ngày nộp”."
    ],
    updated: "02/10/2026"
  },
  "/admin/seasons-forms/bonus-points": {
    title: "Điểm cộng theo ngày nộp",
    summary: "Đặt các mốc “nộp trong khoảng ngày nào thì được cộng bao nhiêu điểm” cho form tuyển Mentee và form tuyển Mentor của đợt S12. Thêm hay xoá mốc có hiệu lực ngay, kể cả với đơn đã nộp.",
    steps: [
      "Đọc khung “Cách tính”, rồi tìm thẻ “Form tuyển Mentee” hoặc “Form tuyển Mentor” cần đặt mốc.",
      "Ở mục “Thêm mốc”, nhập “Nộp từ ngày” và/hoặc “Đến hết ngày” theo dạng dd/mm/yyyy; để trống một ô nếu không giới hạn phía đó.",
      "Nhập “Cộng thêm (điểm)”, điền “Tên mốc (không bắt buộc)” nếu muốn, rồi bấm “Thêm mốc cho form mentee” (hoặc “Thêm mốc cho form mentor”).",
      "Kiểm tra bảng mốc: cột “Cộng”, “Số đơn” và số đơn đang được cộng điểm ghi ở đầu thẻ.",
      "Muốn bỏ một mốc, bấm “Xoá” ở dòng đó rồi xác nhận; các đơn trong mốc đó sẽ không còn được cộng.",
      "Bấm “Xem điểm cộng trong danh sách duyệt mentee →” (hoặc mentor) để xem kết quả trên hàng đợi duyệt."
    ],
    notes: [
      "Dùng được: Super admin, Admin, Core team, Support team, và phải có quyền vận hành mùa S12.",
      "Ngày nộp tính theo giờ Việt Nam, mốc tính đến 23:59 ngày kết thúc. Đơn rơi vào nhiều mốc nhận mốc cao nhất, không cộng dồn. Điểm từ 1 đến 100, tối đa 20 mốc mỗi form.",
      "Điểm cộng vào tổng điểm của từng reviewer (thang 25), hiện ở danh sách duyệt, chi tiết đơn và CSV điểm review; reviewer không thấy khi đang chấm. Mọi lần thêm/xoá đều được ghi nhật ký."
    ],
    updated: "02/10/2026"
  },
  "/reviews": {
    title: "Đánh giá",
    summary: "Danh sách phân công chấm hồ sơ và phỏng vấn. Reviewer thấy “Reviews của tôi” gồm các đơn được giao cho mình; Super admin, Admin, Core team thấy “Tất cả Reviews” để theo dõi toàn bộ.",
    steps: [
      "Chọn “Đợt tuyển”, “Vai trò ứng tuyển”, “Vòng review”, “Trạng thái review” (ban điều hành có thêm “Mùa”, “Reviewer / Interviewer”) rồi bấm “Lọc”; “Xóa bộ lọc” để về mặc định.",
      "Ưu tiên các dòng có nhãn “Quá hạn” hoặc “Sắp đến hạn” ở cột “Hạn nộp”.",
      "Bấm “Hướng dẫn chấm điểm” để xem mô tả 5 tiêu chí trước khi chấm.",
      "Bấm “Làm review” để mở phiếu: chấm 5 tiêu chí từ 1 đến 5, chọn “Đề xuất kết quả” và viết “Ghi chú reviewer”.",
      "Bấm “Lưu nháp” để lưu dở, hoặc “Nộp Review” khi xong; phiếu đã nộp chỉ còn xem được.",
      "Ban điều hành dùng các nút “Chia hồ sơ review”, “Tiến độ review”, “Danh sách reviewer”, “Cấu hình số review” ở đầu trang."
    ],
    notes: [
      "Trên menu: “Đánh giá mentor” (nhánh Tuyển Mentor) và “Đánh giá mentee” (nhánh Tuyển Mentee) mở trang này đã lọc sẵn vai trò.",
      "Mở được: Super admin, Admin, Core team, Reviewer. Support team không vào trang này mà giao hồ sơ ở “Giao hồ sơ mentor” / “Giao hồ sơ mentee”.",
      "Chỉ người được giao mới sửa và nộp được phiếu. Ban điều hành mở phiếu của người khác chỉ để xem, “Huỷ Review này” hoặc “Đổi Người Review”.",
      "Tick “Hiện cả lịch sử” để xem cả phân công đã huỷ và hồ sơ đã kết thúc quy trình; các dòng này chỉ để xem lại."
    ],
    updated: "02/10/2026"
  },
  "/reviews/assign-bulk": {
    title: "Giao hồ sơ đánh giá",
    summary: "Giao một lô hồ sơ (vòng đánh giá hồ sơ hoặc phỏng vấn) cho một người phụ trách, kèm hạn hoàn tất; và huỷ phân công để trả hồ sơ về hàng chờ.",
    steps: [
      "Ở “Bước 1”, chọn “Đợt tuyển”, “Role ứng tuyển” và “Vòng phân công” (“Đánh giá hồ sơ” hoặc “Phỏng vấn”), rồi bấm “Tiếp tục”.",
      "Ở tab “Chưa giao”, tick từng hồ sơ hoặc bấm “Chọn cả trang” (mỗi trang là một lô 10 hồ sơ, cũ nhất trước); dùng ô “Tìm tên, email...” để lọc.",
      "Ở mục “GIAO CHO NGƯỜI PHỤ TRÁCH”, chọn người ở ô “Người đánh giá hồ sơ” (hoặc “Người phỏng vấn”) và đặt hạn hoàn tất nếu cần (tuỳ chọn).",
      "Giữ tick “Gửi thư báo cho người chấm” nếu muốn báo qua email (chỉ vòng hồ sơ), rồi bấm “Xác nhận giao hồ sơ” (hoặc “Xác nhận giao phỏng vấn”).",
      "Trả hồ sơ về hàng chờ: chọn hồ sơ ở tab “Đã giao”, nhập “Lý do huỷ” rồi bấm “Huỷ phân công đã chọn”."
    ],
    notes: [
      "Dùng được: Super admin, Admin, Core team, Support team, và phải có quyền vận hành mùa của đợt tuyển. Trên menu: “Giao hồ sơ mentor” (nhánh Tuyển Mentor) và “Giao hồ sơ mentee” (nhánh Tuyển Mentee) mở trang này đã chọn sẵn vai trò; Core team cũng vào được từ nút “Chia hồ sơ review” trên trang “Đánh giá”.",
      "Chỉ hồ sơ chưa giao mới giao được. Hạn tính hết ngày theo giờ Việt Nam, không được là ngày đã qua. Huỷ tối đa 25 hồ sơ mỗi lần; điểm và ghi chú cũ vẫn giữ trong lịch sử.",
      "Ô chọn người phụ trách trống thì vào “Danh sách nhân sự tuyển sinh” để cấp quyền trước. Thư báo gửi lỗi thì hồ sơ vẫn đã được giao, không cần giao lại."
    ],
    updated: "02/10/2026"
  },
  "/reviews/reviewer-pool": {
    title: "Danh sách nhân sự tuyển sinh",
    summary: "Cấp hoặc thu hồi bốn nhóm quyền độc lập theo mùa cho mentor của đợt tuyển: chấm hồ sơ mentee, phỏng vấn mentee, chấm hồ sơ mentor, phỏng vấn mentor. Người chưa có tài khoản sẽ được tạo tài khoản và nhận thư đặt mật khẩu.",
    steps: [
      "Chọn “Đợt tuyển” rồi bấm “Lọc”; chưa chọn đợt thì các nút cấp quyền bị khoá.",
      "Lọc nhanh bằng các nút “Tất cả”, “Chưa có tài khoản”, “Đang có quyền đánh giá”, “Đã thu hồi quyền đánh giá”, “Admin / Core team”, hoặc tìm theo tên, email, mentor code.",
      "Ở cột “Thao tác”, nhóm Mentee có “Cấp quyền chấm hồ sơ mentee”, “Cấp quyền phỏng vấn mentee”; nhóm Mentor có “Cấp quyền chấm hồ sơ mentor”, “Cấp quyền phỏng vấn mentor”. Mỗi nhóm cấp / thu hồi riêng — có nhóm này không kéo theo nhóm khác.",
      "Cấp cho nhiều người: mở “Cấp quyền hàng loạt (dán danh sách email)”, dán mỗi dòng một email, chọn “Cấp quyền gì” rồi bấm “Cấp quyền + gửi thư cho danh sách này”.",
      "Đọc kết quả bên dưới: người đã xử lý, người thất bại, email không khớp mentor của đợt, và người “CHƯA xử lý” vì chạm hạn mức thư."
    ],
    notes: [
      "Dùng được: Super admin, Admin, Core team, Support team, và phải có quyền vận hành mùa đó. Hai nhóm mentor chỉ Ban điều hành (Super admin, Admin, Core team) cấp / thu — Support thấy trạng thái “Có / Chưa”. Tài khoản Admin/Core team đang hoạt động có cả bốn nhóm theo vai trò, không cần cấp.",
      "Ô chọn người khi giao hồ sơ / phỏng vấn chỉ gồm người có đúng nhóm của hồ sơ đó (mentee hay mentor). Không cấp được trên tài khoản Support — dùng một email khác cho việc chấm / phỏng vấn.",
      "Người chưa có tài khoản sẽ được tạo tài khoản và nhận thư đặt mật khẩu; nhắc họ xem cả mục Spam. Thư chưa gửi được thì bấm Thu hồi rồi Cấp lại.",
      `Hạn mức thư dùng chung ${dailyEmailLimitLabel()} (gửi qua ${EMAIL_PROVIDER_NAME}): người chưa xử lý thì dán lại đúng danh sách và bấm lượt sau, cách vài giờ. Email phải đúng email mentor dùng khi nộp đơn.`
    ],
    updated: "02/10/2026"
  },
  "/interviews": {
    title: "Phỏng vấn",
    summary: "Trang “Phỏng vấn ứng viên” dành cho interviewer: tìm ứng viên đã được mời phỏng vấn trong một đợt tuyển và mở phiếu phỏng vấn để ghi nhận kết quả.",
    steps: [
      "Chọn “Đợt tuyển” và “Vai trò ứng tuyển” (“Mentee” hoặc “Mentor”), rồi bấm “Xem ứng viên”. Bấm “Đặt lại” để chọn lại từ đầu.",
      "Lọc nhanh bằng các nút trạng thái “Tất cả”, “Đã mời”, “Đã lên lịch”, “Đang PV”, “Đã hoàn thành”, “Sẵn sàng quyết định”, hoặc gõ tên/SBD vào ô tìm kiếm.",
      "Ở cột “Thao tác”, bấm “Bắt đầu phỏng vấn” để mở phiếu phỏng vấn của ứng viên được giao cho mình; phiếu đã mở trước đó thì bấm “Tiếp tục phỏng vấn”.",
      "Hệ thống chuyển sang trang phiếu đánh giá để chấm và ghi nhận xét. Cột “Review PV” cho biết phiếu đang ở trạng thái nào.",
      "Dùng hai nút trên đầu trang để sang “Xem lại application và kết quả phỏng vấn mentor S12” hoặc “Phỏng vấn mentee trực tiếp · Check-in và chấm theo ca”."
    ],
    notes: [
      "Trên menu: “Phỏng vấn mentor” (nhánh Tuyển Mentor) mở trang này đã chọn sẵn vai trò Mentor. Phỏng vấn mentee làm ở “Phỏng vấn mentee trực tiếp” (nhánh Tuyển Mentee).",
      "Mở được: Super admin, Admin, Core team, Reviewer; tài khoản còn phải được cấp vai trò người phỏng vấn của mùa. Support team và Viewer không vào được trang này.",
      "Nút không tự tạo phân công mới: ứng viên chưa được Core team giao cho mình sẽ báo “Bạn chưa được phân công phỏng vấn ứng viên này.”",
      "Reviewer chỉ tìm được theo tên hoặc SBD, tên ứng viên không bấm mở được, và email/SĐT chỉ hiện sau khi đã có phiếu phỏng vấn của chính mình."
    ],
    updated: "02/10/2026"
  },
  "/interviews/lich": {
    title: "Lịch phỏng vấn",
    summary: "Lịch phỏng vấn mentor 1:1 (mỗi buổi online 60 phút, khung 07:00–22:00): interviewer đăng giờ rảnh và ghép mentor đang chờ; Ban tổ chức điều hành lịch.",
    steps: [
      "Ở “Giờ rảnh của tôi”, điền “Số điện thoại của anh/chị” (đúng 10 chữ số, bắt buộc trước lần lưu đầu); số này ghi vào thư xác nhận gửi mentor.",
      "Tick các ô giờ mình rảnh trong lưới (nút “cả ngày” chọn hoặc bỏ cả hàng), rồi bấm “Lưu giờ rảnh”. Dòng “Đang chờ lưu” cho biết số giờ sắp thêm và gỡ.",
      "Ô “Đặt” là buổi đã có mentor giữ; bấm “Đặt ↗” để mở hồ sơ ứng viên của buổi đó.",
      "Ở “Mentor đang chờ được ghép”, bấm một khung giờ (vd. “09h · 2 chờ”) rồi xác nhận: người khai giờ đó sớm nhất được ghép, buổi hẹn chốt ngay và thư gửi cho cả hai bên.",
      "Ban tổ chức: theo dõi các ô số liệu và bảng interviewer, bấm “Gửi thư mời/nhắc ngay” để gửi thư đến hạn; ở “Lịch hẹn sắp diễn ra”, bấm “Huỷ lịch”, ghi lý do (không bắt buộc) rồi OK.",
      "Ban tổ chức: bấm vào một buổi ở “Lịch hẹn sắp diễn ra” (“Xem hai người”) để thấy ứng viên và người phỏng vấn — email, SĐT, “Mở hồ sơ ứng tuyển”, “Mở phiếu phỏng vấn”; bấm “Xem application” để đọc câu trả lời của ứng viên ngay tại chỗ."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, và Reviewer được BTC bật quyền PHỎNG VẤN MENTOR (từ 04/10/2026 tách riêng: quyền chấm phỏng vấn mentee không mở trang này). Phần điều hành (gửi thư, huỷ lịch) chỉ Super admin, Admin, Core team thấy.",
      "Không tự bỏ được ô đã có mentor đặt: muốn trả giờ đó thì nhờ Ban tổ chức huỷ lịch. Huỷ lịch mở lại khung giờ và gửi thư báo huỷ cho hai bên.",
      "Thư mời/nhắc chỉ tự gửi khi có một tab đang mở trang này (khoảng 20 giây một lượt); đóng tab thì đợt gửi kế tiếp chờ người mở lại trang hoặc cron sáng nếu đã bật."
    ],
    updated: "02/10/2026"
  },
  "/interviews/ket-qua-mentor": {
    title: "Kết quả phỏng vấn Mentor S12",
    summary: "Xem lại application, điểm và nhận xét phỏng vấn mentor mùa 12 sau khi lưu, kể cả hồ sơ đã duyệt, không phù hợp hoặc đang chờ quyết định; xuất toàn bộ kết quả khi cần.",
    steps: [
      "Gõ vào ô “Tìm mentor hoặc interviewer” (tên, email, SĐT) hoặc chọn “Trạng thái hồ sơ” để thu hẹp danh sách phiếu.",
      "Đọc mục “Kết quả và ghi chú phỏng vấn” của từng phiếu: điểm 5 tiêu chí, “Tổng” trên 25, đề xuất và “Nhận xét của interviewer”.",
      "Bấm “Xem application” để mở hồ sơ. Vai trò khác Reviewer còn mở được “Quyết định và ghi chú BTC” và bấm “Tải application PDF” hoặc “Tải application CSV”.",
      "Vừa lưu phiếu mà chưa thấy trong danh sách thì bấm “Làm mới kết quả”.",
      "Cần file của cả mùa: ở cuối trang bấm “Xuất PDF toàn bộ S12” hoặc “Xuất Excel toàn bộ S12”."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team, Reviewer, khi có quyền trong mùa 12. Reviewer chỉ thấy phiếu của chính mình và không thấy quyết định BTC.",
      "Phần xuất toàn bộ chỉ hiện cho Super admin, Admin, Core team có quyền vận hành mùa 12. Bộ lọc tìm kiếm không thu hẹp file xuất.",
      "Danh sách gồm cả phiếu đang lưu nháp, không gồm phân công chưa bắt đầu hoặc đã hủy. Một mentor có nhiều interviewer sẽ có nhiều phiếu."
    ],
    updated: "02/10/2026"
  },
  "/matches": {
    title: "Ghép cặp",
    summary: "Tạo và quản lý ghép cặp mentor – mentee thủ công trong mùa đang chọn: xem danh sách match, tạo cặp mới theo đợt tuyển và huỷ cặp khi cần.",
    steps: [
      "Chọn mùa ở ô “Mùa vận hành”; chọn “Đợt tuyển”, “Trạng thái”, “Vòng ghép cặp” rồi bấm “Lọc”. Mặc định chỉ hiện match “Đang đồng hành”, mọi vòng; “Xoá lọc” để về mặc định.",
      "Tạo cặp: chọn một đợt tuyển và bấm “Lọc” để mở khung “Tạo matching thủ công”, rồi tìm và chọn “Mentor (*)” và “Mentee (*)”.",
      "Bấm “Xem hồ sơ” để đọc nhanh hồ sơ ứng tuyển mà không mất lựa chọn; ghi “Ghi chú nội bộ” nếu cần rồi bấm “Tạo matching”.",
      "Xem khung “Tải mentor trong batch” để biết mỗi mentor đã nhận bao nhiêu mentee so với sức nhận.",
      "Huỷ cặp: bấm “Hủy match” trên dòng đang đồng hành, ghi lý do (tuỳ chọn), bấm “Xác nhận hủy”. Bấm “Chi tiết” để xem thông tin match.",
      "Drop Case: lọc “Trạng thái” = “Đã dừng” để thấy cột Drop Case và hai bộ lọc “Xử lý Drop Case”, “Người phụ trách”. Bấm “Chi tiết” ở một cặp để tạo case, giao người phụ trách, đặt hạn, ghi lần liên hệ và đóng case."
    ],
    notes: [
      "Trên menu: Tuyển Mentor/Mentee → Ghép cặp → Danh sách cặp — bước cuối của tuyển sinh mỗi mùa (trước 06/10/2026 là mục riêng ở menu chính). Từ 03/11/2026 “Ghép cặp” là một nhánh gập mở được như Tuyển Mentor, Tuyển Mentee, gồm: Danh sách cặp, Phân nhóm ngành, Báo cáo, Kết quả ghép cặp.",
      "Xem: Super admin, Admin, Core team, Support team. Tạo và huỷ match: chỉ Super admin, Admin, Core team.",
      "Mentor và mentee phải được duyệt chính thức trong mùa của đợt tuyển. Mỗi mentee chỉ có một mentor đang active; mentor đã đủ sức nhận hiện “FULL” và không chọn được.",
      "Drop Case (Super admin, Admin, Core team, Support team có quyền vận hành mùa): mỗi cặp đã dừng có tối đa một case, không tự tạo. Giao hoặc đổi người phụ trách thì hệ thống gửi thư báo và việc hiện ở “Công việc của tôi” của họ. Đóng case phải chọn kết quả; chọn “Lý do khác” thì ghi rõ. Mỗi lần liên hệ lưu vào CRM, không tạo thêm case. Case không đổi trạng thái tham gia, Drop hay Rematch.",
      "Huỷ match chuyển cặp sang “Đã dừng”, lịch sử không bị xoá. Muốn đổi mentor cho một mentee: huỷ match cũ trước rồi tạo match mới.",
      "Vòng 1 = mentee được người phỏng vấn nhận ngay tại buổi phỏng vấn, ở mọi đợt (03–04/10, 10–11/10, …). Hệ thống tự gắn nhãn lúc người phỏng vấn nộp phiếu “Có – Tôi muốn nhận”; không ai phải gắn tay.",
      "Cặp tạo bằng “Tạo matching thủ công” hiện “Chưa gắn vòng”.",
      "Vòng 2: mentor tự chọn mentee cùng nhóm ngành — xem hai mục “Phân nhóm ngành” và “Báo cáo” trong nhánh Ghép cặp (tên hai trang là “Vòng 2 · Phân nhóm ngành” và “Vòng 2 · Báo cáo”)."
    ],
    updated: "02/01/2027"
  },
  "/matches/vong-2": {
    title: "Vòng 2 · Phân nhóm ngành",
    summary:
      "Xếp mỗi mentor và mentee đã duyệt vào đúng 1 trong 9 nhóm ngành. Ở vòng 2, mentor chỉ thấy mentee cùng nhóm; nhóm đã lưu bị khoá tới hết mùa.",
    steps: [
      "Xem bảng “Nhóm đề xuất” trong khung “Phân loại người mới”: số mentor/mentee chưa có nhóm sẽ vào mỗi nhóm nếu lưu ngay bây giờ. Mở trang không ghi gì.",
      "Bấm “Phân loại … người mới” để lưu. Người đã có nhóm không bị đổi; nếu dữ liệu hôm nay cho ra nhóm khác, dòng đó hiện “Dữ liệu hôm nay: …” và được đếm ở “Dữ liệu đổi nhóm”.",
      "Lọc “Cần BTC xem” để duyệt người hệ thống không đủ căn cứ (tin cậy thấp, thường là nhóm 9 hoặc khối Tài chính còn hoà). Đọc cột “Căn cứ” và “Hồ sơ” (mentor có thêm Công ty). Cần đọc đầy đủ thì bấm vào tên: hồ sơ đăng ký mở ở tab mới, trang đang rà giữ nguyên bộ lọc.",
      "Mở “Đổi / xác nhận nhóm”, chọn nhóm, ghi lý do rồi bấm “Lưu nhóm”. Giữ nguyên nhóm + ghi lý do = xác nhận (gỡ cờ “Cần BTC xem”).",
      "Để duyệt nhiều người đã rà hồ sơ: tích ô “Duyệt” từng dòng hoặc “Chọn tất cả … chưa duyệt đang hiện”, bấm “Duyệt … đã chọn”, kiểm tra tên và nhóm trong bảng xác nhận rồi bấm “Xác nhận duyệt”. Chọn tất cả chỉ lấy những người đang hiện sau bộ lọc và ô tìm kiếm.",
      "Duyệt hàng loạt: tick chọn tất cả người chưa duyệt đang hiện rồi bấm “Duyệt … đã chọn”. Đang xem cả hai vai trò thì duyệt chung mentor và mentee trong một lượt; muốn duyệt riêng thì lọc “Vai trò”. Người đã duyệt có nhãn “BTC đã duyệt”. Mentee còn cờ “Cần BTC xem” vẫn chọn được, nhưng bảng xác nhận sẽ cảnh báo và đánh dấu từng người — chỉ duyệt khi đã rà hồ sơ.",
      "Người đã duyệt hiện nhãn “BTC đã duyệt”. Lần rà tiếp theo chọn bộ lọc “Chưa được BTC duyệt” để bỏ qua những người đã xử lý.",
      "Sau mỗi đợt phỏng vấn có thêm mentee đạt, quay lại bấm “Phân loại … người mới” để họ vào danh sách."
    ],
    notes: [
      "Luật xếp: mentor — chức danh quyết định trước, rồi chức năng, ngành, chức năng khác. Mentee — chức năng mục tiêu, ngành mục tiêu tinh chỉnh; ngành học/khoa là bằng chứng phụ. “Chưa xác định” coi như để trống; “Khác” chỉ về nhóm 9 khi trường còn lại cũng không rõ (BTC 07/10/2026).",
      "Xem: Super admin, Admin, Core team, Support team. Phân loại người mới: Super admin, Admin, Core team có quyền vận hành mùa. Đổi / xác nhận nhóm từng người và duyệt nhóm hàng loạt (mentor, mentee): thêm Support team có quyền vận hành mùa. Mọi lần duyệt đều lưu người duyệt và lý do. Nếu một nhóm trong danh sách đã đổi, cả lượt duyệt dừng để bạn tải lại và rà nhóm mới.",
      "Người đã rút khỏi mùa không được phân loại và không vào danh sách."
    ],
    updated: "13/10/2026"
  },
  "/matches/vong-2/bao-cao": {
    title: "Vòng 2 · Báo cáo",
    summary:
      "Số liệu trực tiếp của vòng 2 theo 9 nhóm ngành: cặp đã ghép ở vòng 2, chỗ mentor còn nhận, mentee chưa có mentor, kèm danh sách chi tiết và bất thường.",
    steps: [
      "Đọc bảng “Theo danh sách chọn (cụm)” (khi mùa có gộp nhóm): mentor thấy mentee của cả cụm, nên thiếu hay thừa mentor tính theo dòng này.",
      "Đọc bảng “Đối soát theo nhóm”: mỗi nhóm phải “Khớp” (Mentee = ghép vòng 1 + vòng 2 + khác + chưa có mentor). Cột “Chỗ − mentee chờ” âm nghĩa là nhóm thiếu mentor.",
      "Xem ba danh sách “Đã ghép ở vòng 2”, “Mentor còn nhận”, “Mentee chưa có mentor”; gõ vào ô tìm để lọc nhanh.",
      "Đọc mục “Bất thường”: mentor vượt trần, cặp khác nhóm, mentee hiện lại sau khi cặp bị huỷ, người chưa phân nhóm.",
      "Bấm “Tải CSV” ở từng phần để lấy file.",
      "Mở vòng và gửi link (Super admin, Admin, Core team): ở khung “Mở vòng 2 và gửi link chọn mentee”, nhập giờ mở/đóng, chọn “Đợt gửi thư” rồi bấm “Lưu giờ và đợt”. Bấm “Gửi thử cho tôi” để xem thư (thư thử ghi rõ là thư thử, không có link thật), rồi “Gửi link chọn mentee” → “Xác nhận gửi”; mỗi lần tối đa 40 thư, bấm lại tới khi hết người chờ.",
      "Nên gửi hết thư TRƯỚC giờ mở: thư ghi giờ mở, mentor bấm link sớm chỉ thấy “chưa mở”, nên mọi mentor bắt đầu chọn cùng một lúc. Gửi được ngay khi đã lưu giờ mở; vòng đã đóng thì không gửi được.",
      "Sau đợt phỏng vấn kế tiếp: phân loại người mới ở trang Phân nhóm, đổi “Đợt gửi thư” sang Đợt 2, lưu, rồi gửi — chỉ mentor lúc đó còn chỗ mới nhận thư.",
      "Nhắc mentor chưa chọn (Super admin, Admin, Core team; chỉ khi vòng đang mở): khung “3. Nhắc mentor chưa chọn mentee” cho biết sẽ nhắc bao nhiêu người — đã nhận link mời, còn chỗ, chưa có cặp Vòng 2 nào, chưa được nhắc trong 18 giờ qua. Bấm “Gửi thử thư nhắc cho tôi” để đọc thư, rồi “Gửi thư nhắc” → “Xác nhận gửi”."
    ],
    notes: [
      "Chỗ còn của mentor = tối đa 2 mentee, không vượt số đã đăng ký, trừ số cặp đang hoạt động (tính cả vòng 1). Mentor có nhiều hơn một hồ sơ mentor không được tính cho tới khi gộp hồ sơ.",
      "Mỗi mentor một đường dẫn riêng (/chon-mentee/…), dùng cho mọi đợt. Mentor thấy họ tên, hồ sơ học tập, CV, các câu tự luận và “Chân dung Mentor phù hợp” (từ phiếu phỏng vấn) của mentee — không thấy GPA, email, SĐT, MSSV. Chọn trước được trước; bỏ chọn được trong 30 phút, quá 30 phút thì BTC huỷ cặp ở trang Ghép cặp.",
      "Mỗi mentor thấy tối đa 15 mentee cùng nhóm (BTC 14/10/2026), chia đều để mỗi mentee hiện ở số mentor gần như bằng nhau. Một bạn được chọn thì biến khỏi danh sách của mọi mentor đang thấy bạn ấy và hồ sơ khác tự vào thay; nhóm còn dưới 15 bạn thì mentor thấy hết. Video và file PDF hướng dẫn mentor có link trong thư mời.",
      "Nhóm nhận bù (BTC 15/10/2026): danh sách của mentor nhóm 1 Ngân hàng - Bảo hiểm còn dưới 15 bạn nhóm 1 thì được bù cho đủ bằng mentee nhóm 3 Tài chính - Đầu tư (thẻ ghi rõ nhóm). Một chiều — mentor nhóm 3 vẫn chỉ thấy nhóm 3. Cặp chọn qua đường bù không bị báo “khác nhóm”; đổi chiều bù làm bằng SQL có duyệt (bảng matching_round2_fill).",
      "Chưa lưu giờ mở thì vòng 2 đang đóng: link mở ra chỉ báo “chưa mở”, không ai chọn được.",
      "Mỗi mentor chỉ thấy và chọn mentee cùng nhóm ngành — Vòng 2 mùa 12 giữ 9 nhóm riêng (BTC 14/10/2026). Hệ thống có sẵn cách gộp nhiều nhóm vào chung một danh sách (cụm chọn) nếu BTC quyết định sau này, ví dụ đợt mở rộng sau khi đóng vòng; việc gộp làm bằng SQL có duyệt, nhóm ngành của từng người không đổi.",
      "Trang chọn của mentor tự thay bạn vừa được người khác chọn trong khoảng 20 giây (không cần tải lại trang). Thẻ hiện sẵn: mục tiêu, khó khăn hiện tại, lý do và mong muốn về mentor, chân dung mentor phù hợp; mentor bấm “Xem đầy đủ hồ sơ” để đọc thêm 3 câu hỏi muốn hỏi mentor và hình dung sau 1 năm.",
      "Đổi 15 hồ sơ khác (BTC 15/10/2026): mentor đã bấm “Xem đầy đủ hồ sơ” ở TẤT CẢ hồ sơ trong danh sách mà chưa ưng thì nút “Đổi 15 hồ sơ khác” mới hiện ở cuối danh sách; trước đó trang chỉ hiện “Đã xem chi tiết X/15 hồ sơ”. Bấm đổi thì danh sách nhảy tới 15 bạn còn trống kế tiếp; đổi nhiều lần thì đi hết các bạn trống của nhóm rồi quay lại từ đầu (nhóm 1 đi hết nhóm 1 thì sang nhóm 3). Không có nút quay lại danh sách trước. Máy chủ tự kiểm đã xem hết trước khi đổi; nhóm chỉ còn 15 bạn trống trở xuống thì không có nút vì mentor đã thấy hết.",
      "Thư nhắc (BTC 16/10/2026) dùng đúng đường dẫn riêng đã gửi ở thư mời — không tạo link mới, không đổi mã. Danh sách người nhận tính lại lúc bấm gửi: ai đã chọn mentee trước đó thì không bị nhắc. Mentor đã nhận một bạn ở Vòng 1 mà còn chỗ vẫn được nhắc; mentor đã chọn một bạn ở Vòng 2 thì không, dù còn chỗ thứ hai. Mỗi mentor chỉ được nhắc một lần trong 18 giờ: bấm lại không gửi trùng, sáng hôm sau nhắc tiếp được. Thư giọng thân mật, kèm cách đổi 15 hồ sơ khác và bỏ chọn trong 30 phút; mỗi lần bấm gửi tối đa bằng phần hạn mức thư còn lại.",
      "Tải CSV: Super admin, Admin, Core team có quyền vận hành mùa. File có họ tên và email."
    ],
    updated: "16/10/2026"
  },
  "/matches/ket-qua": {
    title: "Kết quả ghép cặp",
    summary:
      "Chuẩn bị thư thông báo kết quả Matching kèm link hồ sơ người đồng hành: Handbook trên VAM OS và link Kick-off, danh sách mentor giữ lại, độ phủ dữ liệu hồ sơ, xem trước từng thẻ.",
    steps: [
      "Đọc các ô số liệu đầu trang: mỗi người nhận có một trạng thái — Chờ gửi, Cặp mới (< 30 phút), Thiếu email, Giữ lại, Đổi cặp sau khi gửi, Đã gửi. Mọi cặp đang hoạt động đều tính, ở mọi vòng (1, 2, 3 và cặp BTC ghép tay); mentor có nhiều mentee nhận một thư mang đủ link.",
      "Mục “1. Handbook và link Kick-off”: Handbook mentee và mentor là file PDF lưu trên VAM OS (os.alumni-mentoring.edu.vn/tai-lieu/…), thư tự lấy link này — không cần nhập. Khi BTC có file, gửi file PDF cho người phụ trách kỹ thuật để đưa lên; thay bản mới thì link trong thư đã gửi vẫn đúng. Link đăng ký Kick-off: dán link (phải bắt đầu bằng https://) rồi bấm “Lưu link Kick-off”; chưa có thì thư ghi “BTC sẽ cập nhật sau”.",
      "Mục “2. Mentor cần Training 15/11”: dán email các mentor còn phải dự Training 15/11 (mỗi dòng một email), bấm “Thêm vào danh sách giữ lại”. Mỗi email phải khớp đúng một mentor đã duyệt mùa này; có email không khớp thì không email nào được ghi — sửa rồi dán lại. Mentor trong danh sách và mentee của họ không nhận thư thường.",
      "Mục “Thư nhóm mentor cần Training 15/11”: gửi mẫu “MATCHING SAU 15/11” cho đúng các mentor trong danh sách và mentee của họ — mentor chỉ thấy họ tên mentee, mentee chưa thấy mentor, không có link hồ sơ. Cách gửi giống thư thường (gửi thử, gửi liên tục, gửi riêng). Sau 15/11, bấm “Bỏ giữ” với mentor đã dự Training: họ và mentee chuyển sang thư thường và nhận thêm thư có link hồ sơ.",
      "Rà danh sách rồi bấm “Xác nhận danh sách giữ lại” → “Xác nhận danh sách”. Thêm hoặc bỏ giữ bất kỳ ai thì phải xác nhận lại.",
      "Mục “3. Độ phủ dữ liệu hồ sơ”: bấm “Xem độ phủ” để đếm mỗi trường có ở bao nhiêu hồ sơ và xem ai thiếu gì. Trường không có dữ liệu tự ẩn trên thẻ.",
      "Bấm vào tên trong cột “Link hồ sơ trong thư” (hoặc trong danh sách thiếu) để xem trước đúng thẻ người đồng hành sẽ thấy, kể cả SĐT và email.",
      "Khung “Gửi thư kết quả”: bấm “Gửi thử cho tôi (2 thư)” để đọc bản mentee và bản mentor (link hồ sơ trong thư thử không bấm được). Thí điểm: ở cột “Gửi riêng”, gửi cho một cặp quen rồi mở thử hai link khi chưa đăng nhập.",
      "Xem trước thư của một nhóm mentor (cho team support): ở khung “Xem trước thư của một nhóm mentor”, gõ email hoặc họ tên mentor, để trống “Gửi tới” (gửi cho bạn) hoặc gõ email tài khoản VAM OS của người cần xem, bấm “Gửi thử nhóm này”. Hệ thống gửi thư thử của mentor và của từng mentee, đúng chữ và đúng tên — không gửi tới mentor hay mentee thật.",
      `Gửi thật: bấm “Gửi liên tục” → “Xác nhận gửi liên tục”. Trang tự gửi lô này nối lô kia (mỗi lô tối đa 40 thư, trọn từng nhóm mentor — mentor và các mentee của họ cùng lần) tới khi hết người chờ hoặc chạm hạn mức trong ngày; giữ trang mở trong lúc gửi, muốn ngừng thì bấm “Dừng sau lượt này”. Hạn mức chung ${dailyEmailLimitLabel()} (gửi qua ${EMAIL_PROVIDER_NAME}); chạm hạn mức thì ngày sau bấm “Gửi liên tục” thêm một lần. Nút “Gửi một lô” vẫn có khi chỉ muốn gửi một lô.`,
      "Người “Đổi cặp sau khi gửi” hoặc gửi lỗi: bấm “Gửi lại” ở cột “Gửi riêng”. Thư mới mang link mới; link trong thư trước của người đó hết hiệu lực."
    ],
    notes: [
      "Gửi được khi đã có hai file Handbook trên VAM OS và đã xác nhận danh sách giữ lại. Thư dùng nguyên văn hai mẫu MENTEE và MENTOR trong Doc của BTC; thân thư không có SĐT hay email của ai.",
      "Gửi liên tục: người gửi lỗi ở một lượt được bỏ qua ở các lượt sau của cùng lần bấm (gửi lại từng người ở cột “Gửi riêng”); bị nhà cung cấp chặn (429) thì dừng ngay. Đóng trang giữa chừng là dừng sau lượt đang chạy, không mất gì — bấm lại để gửi tiếp.",
      "Hai lần bấm cùng lúc không gửi trùng: mỗi người bị chiếm chỗ trước khi gửi. Một người đã có thư trong sổ thư (lần trước gửi xong mà chưa kịp ghi nhận) thì chỉ được ghi nhận, không gửi lại.",
      "Cặp vừa ghi chưa đủ 30 phút thì chờ: mentor có một cặp mới thì cả thư của mentor đó chờ, để thư không mang danh sách thiếu.",
      "Người đã rút khỏi mùa không nhận thư, và thư của người đồng hành cũng bị giữ cho tới khi BTC kết thúc cặp đó — link tới hồ sơ người đã rút sẽ báo hết hiệu lực.",
      "Link hồ sơ (/ho-so/…) mở được không cần đăng nhập, nhưng chỉ khi cặp còn hoạt động; cặp bị huỷ hoặc đổi người thì link báo hết hiệu lực. SĐT và email chỉ hiện trong hồ sơ gửi cho người đồng hành.",
      "Xem và thao tác: Super admin, Admin, Core team có quyền vận hành mùa."
    ],
    updated: "22/10/2026"
  },
  "/applications/mentee-dac-cach": {
    title: "Mentee đặc cách (Support team)",
    summary:
      "Danh sách các bạn Support team làm mentee mùa này mà không qua phỏng vấn. Ban tổ chức chốt danh sách, gửi thư mời; người nhận bấm xác nhận trên đường dẫn riêng là thành mentee của mùa.",
    steps: [
      "Ở khung “Gợi ý thêm vào danh sách”, tick đúng những bạn thuộc Support team rồi bấm “Thêm … người đã chọn vào danh sách”. Hệ thống gợi ý ba nhóm: có tài khoản vai trò Support team, được gắn tay tư cách mentee mùa này mà chưa có đơn, có đơn mentee được duyệt tay không qua phỏng vấn.",
      "Nhanh hơn, không cần gửi thư: mở hồ sơ của bạn đó (Cộng đồng VAM), ở khung “Support team” tích “Là Support team” rồi bấm “Lưu” — bạn thành mentee của mùa ngay. Bạn nào chưa hiện trong gợi ý cũng làm theo cách này.",
      "Ở khung “Gửi thư mời xác nhận”, bấm “Gửi thử cho tôi” để xem thư, rồi “Gửi thư mời xác nhận” → “Xác nhận gửi”.",
      "Theo dõi cột “Trạng thái”: Chưa gửi thư → Đã gửi thư, chờ xác nhận → Đã xác nhận. Muốn nhắc người chưa xác nhận, bấm gửi lại sau 20 giờ.",
      "Thêm nhầm người: bấm “Gỡ khỏi danh sách” → “Xác nhận gỡ” ở dòng của người đó (chỉ khi họ chưa xác nhận)."
    ],
    notes: [
      "Người đã xác nhận có đơn mentee ở trạng thái đã duyệt và tư cách mentee đang hoạt động, nên được tính ở Vòng 2 như mọi mentee khác. Bạn nào chưa từng nộp đơn mùa này thì hệ thống tạo một đơn đặc cách không có câu trả lời — ở Vòng 2 bạn đó nằm ở “Chưa phân nhóm” cho tới khi ban tổ chức gán nhóm ngành.",
      "Không thêm được người có đơn mentee mùa này đã bị từ chối hoặc đã rút, hay tư cách mentee đã ngừng: đó là quyết định đã có chủ, xử lý ở trang đơn hoặc trang hồ sơ trước.",
      "Xem trang: Super admin, Admin, Core team. Thêm, gỡ, gửi thư: cần thêm quyền vận hành mùa.",
      "Mỗi người một đường dẫn riêng (/xac-nhan-mentee/…). Gỡ khỏi danh sách thì đường dẫn ngừng dùng được; thêm lại thì đường dẫn cũ dùng lại được.",
      "Người được tích “Support team” ở hồ sơ cũng hiện ở đây với trạng thái “Đã xác nhận” (không có thư nào được gửi). Bạn đang “Đã gửi thư, chờ xác nhận” mà được tích ở hồ sơ thì thành mentee luôn; đường dẫn trong thư lúc sau chỉ báo đã xác nhận."
    ],
    updated: "13/10/2026"
  },
  "/forms": {
    title: "Form tùy chỉnh",
    summary:
      "Tạo form như Google Form ngay trong CRM cho từng đợt (vd. tuyển mentee Job Shadowing): tự chọn câu hỏi, bắt buộc hay tùy chọn, định dạng có kiểm (MSSV, CCCD, ngày DD/MM/YYYY…). Bật công khai để có link trên tên miền của CRM; câu trả lời lưu tại đây.",
    steps: [
      "Bấm “Tạo form mới”. Form mới có sẵn ba câu: Họ và tên, Email, Số điện thoại.",
      "Điền tiêu đề, giới thiệu, chọn chương trình; đặt giờ mở/đóng nếu cần (để trống = mở ngay khi công khai, không hạn).",
      "Thêm câu hỏi: chọn loại ở cuối trang rồi bấm “+ Thêm trường”. Mỗi câu: nội dung, mô tả thêm, tích “Bắt buộc trả lời” nếu cần. Câu chọn nhiều: mỗi dòng một lựa chọn. Riêng câu chọn một và danh sách thả xuống: mỗi lựa chọn một dòng, có nút thêm, xoá và ô chọn đích (dán nhiều dòng vào một ô thì tự tách thành nhiều lựa chọn). “Tiêu đề / đoạn giới thiệu” để chia form thành phần.",
      "Cần người điền nộp file (CV, bảng điểm…): dùng loại “Tải file (gửi link)”. Người điền tải file lên Google Drive/OneDrive, bật chia sẻ “Bất kỳ ai có đường liên kết đều xem được” rồi dán link — dưới ô đã có sẵn hướng dẫn này. CRM không lưu file, form luôn nhẹ.",
      "Bảng đánh giá nhiều phát biểu theo cùng một thang (vd. mức độ đồng ý 1–5): dùng loại “Lưới thang đo Likert”. Ghi câu hỏi hoặc hướng dẫn đánh giá ở ô câu hỏi; thêm, sửa, xoá các phát biểu (hàng, tối đa 30) và các mức đánh giá (cột, 2–11 mức), hoặc bấm một thang mẫu (Thang điểm 1–5, Mức độ đồng ý, Mức độ hài lòng). Người điền chọn đúng một mức cho mỗi phát biểu; tích “Bắt buộc trả lời” thì phải chọn đủ mọi phát biểu. Trên điện thoại mỗi phát biểu hiện thành một khối riêng. Trong bảng câu trả lời và CSV, mỗi phát biểu là một cột “Câu hỏi [Phát biểu]”.",
      "Một câu chấm điểm (vd. mức độ hài lòng 1–5, khả năng giới thiệu 0–10): dùng loại “Thang đo tuyến tính”. Chọn điểm bắt đầu (0 hoặc 1) và điểm kết thúc (2–10), ghi nhãn cho hai đầu nếu muốn (vd. “Rất không hài lòng” – “Rất hài lòng”). Người điền chọn đúng một mức trên một hàng ngang, cả trên điện thoại. Bảng câu trả lời và CSV ghi mức đã chọn; file Excel ghi thành số để cộng, lọc, lấy trung bình. Form đã có câu trả lời thì chỉ mở rộng được thang, không thu hẹp.",
      "Form dài: thêm “Ngắt trang” ở chỗ muốn sang trang mới (tiêu đề của ngắt trang là tên trang sau). Người điền bấm “Tiếp” — trang còn thiếu mục bắt buộc hay sai định dạng thì không qua được; “Quay lại” giữ nguyên câu đã điền; ô đồng ý và nút Gửi ở trang cuối.",
      "Muốn gửi thư xác nhận cho người điền: tích “Gửi thư tự động cho người điền”, viết tiêu đề (để trống = “Đã nhận câu trả lời: <tên form>”) và nội dung, bấm “Gửi thử cho tôi” để xem thư, rồi Lưu. Thư đi tới email người điền nhập ở trường Email bắt buộc đầu tiên, ngay sau khi họ bấm Gửi.",
      "Muốn mentor nhận câu trả lời của mentee: tích “Tự động gửi Submission cho Mentor”, viết tiêu đề (để trống = “Câu trả lời của mentee: <tên form>”) và lời nhắn, bấm “Gửi thử cho tôi”, rồi Lưu. Không cần đính kèm gì: hệ thống tự thêm bảng câu trả lời vào cuối thư. Mentee đã có mentor thì thư đi ngay khi gửi form; chưa có thì bản đó “Chờ ghép cặp” và tự gửi sau khi được ghép. Vừa ghép xong muốn gửi ngay: vào “Xem câu trả lời”, bấm “Gửi các bản đang chờ”.",
      "Muốn rẽ nhánh theo câu trả lời: thêm các “Ngắt trang”, rồi ở câu “Chọn một”, “Danh sách thả xuống” hoặc “Có / Không” chọn đích cho từng lựa chọn (một trang phía sau, hoặc kết thúc form). Để trống = đi theo Trang tiếp theo của trang đó.",
      "Muốn đặt đường đi theo trang: ở mỗi “Ngắt trang” có ô “Trang tiếp theo sau khi xong trang này”: chọn một trang phía sau hoặc Kết thúc form. Nhiều nhánh có thể kết thúc riêng hoặc cùng đổ về một trang. Trang đầu form chưa có ngắt trang nên chưa có ô này: bấm “Thêm ngắt trang ở đầu form” khi trình tạo form gợi ý.",
      "Muốn đổi giao diện: chọn “Ảnh banner đầu form”, “Logo đơn vị tổ chức” (và vị trí logo), “Màu chủ đạo”. Chọn xong ảnh phải bấm “Lưu form” thì form mới dùng ảnh đó.",
      "Bấm “Lưu form”, rồi “Xem thử form” để điền thử — bản xem thử kiểm lỗi y như form thật nhưng không ghi gì.",
      "Bấm “Công khai form”, “Sao chép link” và gửi link cho người điền. Hết đợt thì bấm “Đóng form”.",
      "Xem câu trả lời ở “Xem câu trả lời”: mỗi câu hỏi một cột, mới nhất ở trên, có ô tìm, nút “Tải CSV” và nút “Xuất Excel (.xlsx)” (cùng các cột, có sẵn bộ lọc, dòng tiêu đề cố định).",
      "Form đăng ký sự kiện: ở “Đăng ký sự kiện” chọn một sự kiện có sẵn hoặc bấm “+ Tạo sự kiện mới” (tên, ngày giờ, địa điểm, sức chứa), có thể đặt “Giới hạn số đăng ký của form”, rồi Lưu. Người điền vào thẳng danh sách người tham gia của sự kiện và nhận thư kèm vé QR của sự kiện; số đăng ký, check-in, huỷ xem ở trang Sự kiện. Gửi lại cùng email và họ tên thì cập nhật đăng ký cũ (không gửi lại thư); cùng email khác họ tên thì không ghi đè và hiện ở “Cảnh báo” trên trang câu trả lời. Sự kiện thu phí, cần minh chứng hay có bữa ăn thì dùng link đăng ký của sự kiện.",
      "Muốn biết ai đã nộp, ai chưa: ở trang câu trả lời bấm “Đối chiếu với danh sách mentee/mentor”, chọn Mentee hoặc Mentor. Trang so với danh sách chính thức của mùa (cùng danh sách ở trang Mentee/Mentor) và chia ba nhóm: Chưa nộp, Người nộp không có trong danh sách, Đã nộp. “Tải CSV đối chiếu” có cột “Nhóm” để lọc người chưa nộp khi nhắc."
    ],
    notes: [
      "Định dạng được kiểm khi người điền bấm Gửi (trên trình duyệt và lại ở máy chủ): Email đúng dạng; Số điện thoại 10 chữ số bắt đầu bằng 0 (+84 tự đổi về 0); MSSV chỉ chữ số, 8–12 ký tự; CCCD đúng 12 chữ số; Ngày đúng DD/MM/YYYY và là ngày có thật; Link bắt đầu bằng http(s). Thiếu mục bắt buộc hay sai định dạng thì không gửi được, trang báo ngay dưới mục đó.",
      "Mỗi form tự có ô “đồng ý cho xử lý dữ liệu cá nhân” ở cuối — bắt buộc tích mới gửi được.",
      "Lưu nháp: trong lúc người điền gõ, câu trả lời tự lưu nháp trên chính máy (trình duyệt) của họ; nút “Lưu nháp” lưu ngay. Mở lại đúng link trên máy đó thì câu đã điền và trang đang dở hiện lại; gửi xong hoặc bấm “Xoá nháp” thì nháp mất, nháp quá 14 ngày tự bỏ. Nháp không qua máy chủ, nên không mở lại được trên máy khác; ô đồng ý không được lưu, lần nào gửi cũng phải tích lại.",
      "“Mỗi email chỉ gửi một lần” (bật sẵn): dùng trường Email bắt buộc đầu tiên; gửi lần hai bị báo “Email này đã gửi form rồi”, câu trả lời cũ giữ nguyên.",
      "Form đã có câu trả lời: câu hỏi cũ không xoá hay đổi loại được (bấm “Ẩn” để bỏ khỏi form, dữ liệu cũ vẫn xem được); câu chọn chỉ thêm được lựa chọn mới; lưới thang đo chỉ thêm được mức và phát biểu mới (sửa chữ phát biểu cũ vẫn được). Sửa chữ câu hỏi và thêm câu mới vẫn được.",
      `Thư tự động: mỗi form gửi tối đa 300 lá trong 24 giờ, và dừng khi cả hệ thống còn dưới 40 lá trong hạn mức chung ${dailyEmailLimitLabel()} qua ${EMAIL_PROVIDER_NAME} (chừa cho thư mời, xác nhận lịch…). Thư không đi thì câu trả lời vẫn được lưu bình thường. Nội dung là chữ thường, xuống dòng giữ nguyên. Thư đã gửi xem ở Vận hành → Mail → Nhật ký gửi.`,
      "“Tự động gửi Submission cho Mentor” mặc định tắt. Hệ thống nhận ra mentee bằng trường Email bắt buộc đầu tiên, khớp email trên hồ sơ (tên không dùng để nhận diện), rồi tìm cặp đang hoạt động của mùa hiện tại. Form cần trường Email bắt buộc và trường đó phải luôn được hỏi; form gắn sự kiện chưa dùng được tùy chọn này. Câu trả lời đã có trước khi bật không được gửi; câu trong lúc tắt cũng không.",
      "Trạng thái từng bản ở trang câu trả lời, cột “Gửi mentor”: Chờ ghép cặp · Đã gửi · Lỗi · Không nhận ra mentee. Không nhận ra: email không khớp hồ sơ nào, hoặc khớp nhiều hồ sơ, thư không đi; sửa email trên hồ sơ rồi bấm “Gửi các bản đang chờ”. Mentee có hai mentor ở cặp đang hoạt động: hiện Lỗi và không gửi cho ai cho tới khi BTC sửa cặp. Mỗi bản chỉ gửi một lần: đã gửi rồi mà mentee đổi mentor thì mentor mới KHÔNG tự nhận lại bản cũ. Bản đang chờ quét mỗi ngày một lần (10:00); tắt tính năng thì bản đang chờ dừng lại, bật lại thì chúng tiếp tục.",
      "Thư gửi mentor mang toàn bộ câu đang hiện của mentee, kể cả số điện thoại hay CCCD nếu form có hỏi. Câu nào mentor không cần thì đừng hỏi, hoặc ẩn đi. Ai cũng gõ được email người khác vào form công khai: nếu chỉ mentee thật mới được gửi, bật thêm “Chỉ nhận người đã có trên hệ thống”. Thư này chung trần với thư tự động: 300 lá mỗi form trong 24 giờ; chạm trần thì bản chờ tới lượt sau, không mất.",
      "Rẽ nhánh: chỉ nhảy tới các trang nằm sau, không nhảy lùi. Đích theo câu trả lời thắng Trang tiếp theo của trang; không đặt gì thì sang trang kế như cũ. Câu ở trang bị bỏ qua không bắt buộc và không được lưu, kể cả khi người điền đã điền rồi quay lại đổi câu trả lời. Trường Email (và Họ và tên nếu form gắn sự kiện hoặc bật chặn) phải nằm trước hoặc cùng trang với chỗ rẽ nhánh đầu tiên (câu rẽ nhánh, hoặc trang có đặt Trang tiếp theo).",
      "Xoá một Ngắt trang: mọi đích đang trỏ tới trang đó tự bỏ, trình tạo form liệt kê các câu và trang bị mất đích để đặt lại.",
      "Trước khi công khai, hệ thống báo lỗi nếu đích đã mất, đang ẩn, nằm trước, hoặc có trang không ai đi tới được (form đang công khai vẫn lưu được nếu trang đó đã như vậy từ trước). Lựa chọn chưa đặt đích chỉ là cảnh báo, không chặn: nó đi theo đường mặc định.",
      "“Chỉ nhận người đã có trên hệ thống”: email và họ tên phải khớp một mentor hoặc mentee đã được duyệt của mùa hiện tại. Tùy chọn riêng từng form, tắt thì ai cũng gửi được.",
      "Ai dùng được: Super admin, Admin, Core team, Support team — tạo/sửa form, xem câu trả lời và tải CSV/Excel. File có họ tên, email, SĐT, có thể có CCCD: không chia sẻ ra ngoài."
    ],
    updated: "01/11/2026"
  },
  "/events": {
    title: "Sự kiện",
    summary: "Danh sách sự kiện và hoạt động của chương trình (orientation, training, networking, closing…), kèm số đăng ký và tình hình tham gia của từng buổi.",
    steps: [
      "Lọc theo “Mùa”, “Loại sự kiện”, “Đợt tuyển”, “Trạng thái” rồi bấm “Lọc”; “Xoá lọc” để về mặc định (chỉ sự kiện “Đang hoạt động”).",
      "Đọc bảng: cột “Đăng ký” (kèm số “chờ” duyệt), “Tổng SL” và “Đã tham gia / Vắng / Chưa cập nhật”.",
      "Bấm tên sự kiện hoặc “Chi tiết” để lấy “Liên kết đăng ký công khai”, “Mở máy quét điểm danh” hoặc “Tải danh sách (CSV)”.",
      "Bấm “Quản lý tham gia” để cập nhật tình trạng tham gia và điểm danh thủ công.",
      "Bấm “Tạo sự kiện” để tạo buổi mới (tên, loại, mùa, thời gian, địa điểm, cấu hình đăng ký & check-in); bấm “Sửa” để chỉnh một sự kiện có sẵn."
    ],
    notes: [
      "Support team chỉ xem danh sách; “Chi tiết”, “Quản lý tham gia”, “Tạo sự kiện”, “Sửa” dành cho Super admin, Admin, Core team.",
      "Buổi Orientation cho Mentor có thêm dòng “Cũ … · Mới …” ở cột “Đăng ký”: mentor cũ là email trùng người từng làm mentor ở mùa khác.",
      "Sự kiện đã hủy chỉ hiện khi chọn “Trạng thái” là “Đã hủy” hoặc “Tất cả”.",
      "Ở form “Tạo sự kiện” / “Sửa”, mục “Giới hạn số buổi mỗi email được đăng ký trong chuỗi”: để trống là không giới hạn; nhập 1 thì mỗi email chỉ được đăng ký một buổi trong chuỗi, nhập 2 thì hai buổi. Giới hạn luôn tính trên toàn chuỗi, áp chung cho mọi buổi kể cả buổi thêm sau, và không phụ thuộc người ta đăng ký buổi nào trước; sửa giới hạn ở một buổi là đổi cho cả chuỗi. Huỷ đăng ký thì được hoàn lượt. Chỉ áp cho đăng ký qua form công khai, không áp cho vãng lai hay BTC nhập tay. Sự kiện lẻ là chuỗi một buổi: giới hạn có tác dụng khi sự kiện được thêm buổi."
    ],
    updated: "03/11/2026"
  },
  "/data-issues": {
    title: "Rà soát dữ liệu",
    summary: "Liệt kê các vấn đề dữ liệu cần làm sạch, tính trực tiếp từ dữ liệu hiện tại: thiếu SĐT, đơn thiếu tên/email, mentee thiếu trường, mentor thiếu profile link, match lỗi, email trùng.",
    steps: [
      "Xem bảy ô số liệu đầu trang để biết mỗi loại vấn đề còn bao nhiêu dòng.",
      "Bấm tiêu đề từng mục (từ “A. Người dùng thiếu số điện thoại” tới “G. Email trùng”) để mở hoặc thu gọn; số “vấn đề” hiện ở góc phải mỗi mục.",
      "Từ bảng “Cảnh báo dữ liệu cần rà soát” ở trang Tổng quan, bấm “Mở trang” để mở đúng mục đó; bấm “Xem tất cả cảnh báo” để mở lại mọi mục.",
      "Bấm “Xem hồ sơ”, “Xem đơn” hoặc “Xem match” trên từng dòng (ở mục Email trùng thì bấm tên người) để mở bản ghi và sửa ở đó.",
      "Một buổi mentoring thiếu recap: bấm “Thêm recap thủ công” để sang trang tạo recap."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Nút “Thêm recap thủ công” chỉ hiện với Super admin, Admin, Core team.",
      "Trang chỉ để rà soát, chưa sửa trực tiếp được. Sửa xong ở hồ sơ, đơn hoặc match, tải lại trang thì dòng đó không còn trong danh sách.",
      "Các bảng hiện họ tên, email, số điện thoại thật; số liệu tính trong phạm vi chương trình bạn được cấp."
    ],
    updated: "02/10/2026"
  },
  "/admin": {
    title: "Quản trị",
    summary: "Trang “Quy trình điều chỉnh dữ liệu”: rà soát recap có vấn đề, giao và theo dõi việc follow-up, sửa hoặc ẩn recap gần đây mà không cần sửa CSV/DB thủ công.",
    steps: [
      "Tab “Rà soát dữ liệu”: xem các thẻ số (Recap chưa khớp match, Thiếu mentee, Thiếu mentor, Ngày không hợp lệ, Recap trùng lặp) và “Danh sách dữ liệu cần kiểm tra”.",
      "Với một vấn đề chưa có việc, điền “Owner email” rồi bấm “Tạo action”; khi đã có việc, ghi “Ghi chú xử lý” rồi bấm “Xử lý xong”.",
      "Bấm “Mở correction cũ” hoặc “Mở recap” để xem bản ghi gốc; cần thêm recap thủ công thì bấm “Mở trang Tạo mentoring recap”.",
      "Ở “Edit / soft delete recap gần đây”, mở một recap, sửa các ô, ghi “Lý do điều chỉnh” rồi bấm “Lưu recap”; muốn ẩn thì ghi “Lý do ẩn bản ghi” và bấm “Ẩn bản ghi”.",
      "Tab “Hỗ trợ follow-up”: tạo việc ở “Tạo follow-up thủ công”; ở từng việc chọn “Trạng thái”, sửa “Email người phụ trách”, ghi “Thêm ghi chú” rồi bấm “Lưu”."
    ],
    notes: [
      "Dùng được: Super admin, Admin, Core team, kèm quyền vận hành (operations) trong phạm vi chương trình. Nút “Tài khoản” sang trang quản lý người dùng chỉ hiện cho Super admin.",
      "“Danh sách dữ liệu cần kiểm tra” chỉ hiện 30 vấn đề đang mở đầu tiên; phần recap gần đây hiện 10 recap; “Lịch sử việc cần xử lý” hiện 20 việc mới nhất."
    ],
    updated: "02/10/2026"
  },
  "/admin/renewals": {
    title: "Gia hạn mentor S12",
    summary: "Tạo link gia hạn cá nhân cho mentor Season 12, theo dõi phản hồi, đối chiếu thay đổi hồ sơ mentor đề xuất và xác nhận hoàn tất gia hạn.",
    steps: [
      "Nhiều mentor: ở “Tạo link gia hạn hàng loạt”, gõ “Tìm mentor”, tick chọn, đặt “Hiệu lực (ngày)”, bấm “Tạo link cho … mentor” rồi “Xác nhận tạo … link”.",
      "Một mentor: ở “Tạo link gia hạn cá nhân”, chọn “Mentor”, đặt “Hiệu lực (ngày)” rồi bấm “Tạo link”.",
      "Ngay sau khi tạo, bấm “Sao chép link đầy đủ”, “Sao chép” hoặc “Tải CSV” để lấy link, rồi tự gửi cho mentor qua Gmail/Zalo.",
      "Ở “Danh sách invite”, lọc bằng “Tìm mentor”, “Trạng thái”, “Nguồn” rồi bấm “Lọc” (“Xóa lọc” để bỏ). Dùng “Thu hồi” hoặc “Tạo lại” khi cần đổi link.",
      "Mentor đã “Từ chối” rồi đổi ý: lọc “Trạng thái” = Từ chối, bấm “Mở lại link gia hạn” trên dòng của mentor đó, rồi sao chép link mới gửi lại. Lời từ chối cũ vẫn giữ làm lịch sử.",
      "Mentor đã “Đồng ý”: đọc “Thay đổi hồ sơ chờ xác nhận” và cam kết, rồi bấm “Xác nhận & hoàn tất” để duyệt gia hạn."
    ],
    notes: [
      "Trên menu: Tuyển Mentor/Mentee → Tuyển Mentor → Gia hạn mentor S12 (trước 06/10/2026 nằm ở “Quản trị”).",
      "Dùng được: Super admin, Admin, Core team có quyền vận hành (operations) mùa UEHM-S12. Mỗi lượt hàng loạt tối đa 25 mentor.",
      "Hệ thống không tự gửi email. Link chỉ hiển thị một lần: tải lại trang là mất link thô, khi đó phải bấm “Tạo lại” (link cũ bị thu hồi).",
      "Khung đỏ “Cần operator xử lý membership” báo phản hồi từ chối chưa được đối soát tự động. Mentor cũ chưa có trong danh sách thì dùng “Import / thêm legacy mentor”.",
      "Từ 13/10/2026 mentor gia hạn bằng một nút: chọn số mentee nhận mùa này (mặc định 1) rồi bấm Gia hạn; bấm nút là đồng ý cam kết mentor và việc lưu dữ liệu. Hồ sơ mùa trước được giữ nguyên nên thường không có thay đổi nào chờ xác nhận, trừ số mentee hoặc khi mentor tự mở phần cập nhật hồ sơ. Mentor muốn nhận nhiều hơn 3 mentee thì Core team sửa số mentee tối đa trên hồ sơ của mentor."
    ],
    updated: "13/10/2026"
  },
  "/admin/seasons-forms": {
    title: "Mùa & Form đăng ký",
    summary: "Điều khiển trạng thái công khai của form đăng ký Mentor và Mentee Season 12 (ĐÓNG, PILOT, MỞ CÔNG KHAI). Thay đổi có hiệu lực ngay, không cần deploy lại.",
    steps: [
      "Xem thẻ “Mentor” và “Mentee”: dòng “Trạng thái” hiện trạng thái đang áp dụng và ai thay đổi lần cuối.",
      "Bấm “Sao chép link” hoặc “Mở trang” để lấy hoặc kiểm tra link form công khai.",
      "Đổi trạng thái: bấm “Đóng”, “Pilot (cần token)” hoặc “Mở công khai” rồi xác nhận ở hộp thoại. Nút của trạng thái đang áp dụng ghi “· hiện tại”.",
      "Sửa lời giới thiệu, hạn nộp, người liên hệ: bấm “Sửa chữ trên form →”. Đặt điểm cộng theo ngày nộp: bấm “Đặt điểm cộng →”.",
      "Xem “Lịch sử thay đổi” để biết ai đã mở/đóng form và vào lúc nào."
    ],
    notes: [
      "Mở được trang: Super admin, Admin, Core team. Chỉ Super admin hoặc Admin có quyền vận hành mùa UEHM-S12 mới đổi được trạng thái form; Core team chỉ xem nhưng vẫn sửa được chữ trên form.",
      "Đóng form: đơn mới bị từ chối ngay, kể cả người đang điền dở; đơn đã nộp không bị ảnh hưởng. PILOT: chỉ người có link kèm token mới nộp được.",
      "Gặp báo “Trạng thái đã được thay đổi bởi người khác” thì tải lại trang rồi làm lại. Sửa chữ không đổi được ô cần điền và câu cam kết."
    ],
    updated: "02/10/2026"
  },
  "/team": {
    title: "Phân công & Trách nhiệm",
    summary: "Tổng hợp phân công của Core team và Support team: ai phụ trách khu vực, vai trò, team và phạm vi nào, trạng thái ra sao. Trang chỉ để xem, không sửa phân công ở đây.",
    steps: [
      "Xem các ô “Tổng phân công”, “Đang hoạt động”, “Core team”, “Support team” (đếm theo bộ lọc đang áp dụng).",
      "Gõ vào ô “Tìm kiếm (tên / email / team / ghi chú)”, chọn “Nhóm”, “Khu vực phụ trách”, “Trạng thái” rồi bấm “Lọc”; bấm “Xoá lọc” để về danh sách đầy đủ.",
      "Cần xem theo mùa: gõ mã mùa vào ô tìm kiếm, vì phạm vi phụ trách được ghi dạng chữ tự do.",
      "Đọc bảng “Core team” và “Support team”: cột “Khu vực / Vai trò”, “Team / Phạm vi”, “Trạng thái”, “Ghi chú”.",
      "Bấm “Xem hồ sơ” để mở hồ sơ đầy đủ của người đó."
    ],
    notes: [
      "Mở được: Super admin, Admin, Core team, Support team. Trên menu, mục này nằm trong nhóm “Quản trị” nên chỉ Super admin, Admin, Core team thấy.",
      "Dòng có nhóm gốc không phải Core team/Support team hiện ở mục “Phân công khác / chưa phân loại nhóm” và cần được rà soát, cập nhật."
    ],
    updated: "02/10/2026"
  },
  "/admin/users": {
    title: "Quản lý người dùng",
    summary: "Quản lý tài khoản ban tổ chức cấp dưới mình: sửa vai trò, trạng thái và phạm vi program/season, gửi link đặt mật khẩu, tạm khóa, ngừng quyền hoặc xoá hẳn tài khoản.",
    steps: [
      "Chọn chương trình và season ở bộ chọn phạm vi phía trên (“Chọn chương trình”, “Chọn season”); chưa chọn thì biểu mẫu tạo tài khoản và sửa phạm vi bị khoá.",
      "Super admin và Admin: điền “Thêm user quản trị” (Email, Họ tên, Vai trò, Season, Program, Phân quyền) rồi bấm “Tạo / mời người dùng”; người dùng nhận thư để tự đặt mật khẩu. Thêm một người vào Core team là tạo tài khoản cấp Core team cho họ, hoặc bấm “Sửa” rồi đổi Vai trò của một tài khoản đã có.",
      "Ở “Danh sách người dùng”, bấm “Sửa” ở dòng cần đổi, chỉnh Họ tên, Vai trò, Trạng thái, Program, Season, scope_level, scope_status rồi bấm “Lưu thay đổi”.",
      "Bấm “Gửi link đặt mật khẩu” khi người dùng chưa nhận thư hoặc quên mật khẩu; “Tạm khóa” / “Kích hoạt lại” để đổi trạng thái; “Xóa quyền admin” để ngừng quyền.",
      "Xoá hẳn: bấm “Xoá hẳn tài khoản”, gõ lại email ở “Gõ lại email để xác nhận”, ghi “Lý do xoá” rồi bấm “Xoá hẳn”."
    ],
    notes: [
      "Mở được: Super admin (quản Admin trở xuống), Admin (quản Core team trở xuống), Core team (quản Support team, Reviewer, Viewer). Chỉ sửa cấp thấp hơn mình, không tự thao tác trên tài khoản của mình.",
      "Menu hiện mục này cho Super admin và Admin; Core team vào bằng đường dẫn /admin/users. Tạo tài khoản: Super admin (mọi cấp) và Admin (Core team, Support team, Reviewer, Viewer). “Đồng bộ Auth”, “Import CSV an toàn” và nhật ký quyền chỉ dành cho Super admin.",
      "Ô “Vai trò” chỉ mời những cấp bạn đặt được. Phân quyền (scope) không vượt cấp của tài khoản: Core team và Support team tối đa “Operations”, Reviewer tối đa “Review”, Viewer chỉ “Read” — chỉ Super admin cấp được cao hơn.",
      "Xoá hẳn không hoàn lại được; tài khoản đã chấm bài hoặc có nhật ký thao tác sẽ bị từ chối, khi đó dùng “Xóa quyền admin”. Không khóa hay hạ quyền được Super admin cuối cùng."
    ],
    updated: "02/10/2026"
  }
};
