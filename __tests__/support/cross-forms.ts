/** Câu hỏi của hai form Cross Mentoring trên production ngày 24/12/2026 (chỉ cấu trúc) và câu trả lời mẫu. */
import { CROSS_DEFAULT_FIELDS } from "@/lib/cross-mentoring-core";
import type { CustomFormAnswers, CustomFormField, CustomFormFieldType } from "@/lib/custom-form-core";

const q = (id: string, type: CustomFormFieldType, label: string, options: string[] = [], required = type !== "page_break"): CustomFormField => ({
  id, type, label, help: "", required, hidden: false, options
});
const INDUSTRIES = [...CROSS_DEFAULT_FIELDS];

export const MENTEE_FIELDS: CustomFormField[] = [
  q("f_w0mnm75q", "page_break", "Phần 1. Thông tin liên hệ"),
  q("f_y6ut8ahj", "short_text", "Họ và tên"),
  q("f_wwzyyv6c", "email", "Email"),
  q("f_gzhhbq1o", "phone", "Số điện thoại / Zalo"),
  q("f_ychcb6ek", "single_choice", "Bạn đang là sinh viên năm mấy ?", ["Năm 1", "Năm 2", "Năm 3", "Năm 4"]),
  q("f_ptrb9j0x", "short_text", "Code Mentee của bạn ?"),
  q("f_1ygzdx3r", "short_text", "Họ tên Mentor chính hiện tại ?"),
  q("f_k8kr5v93", "page_break", "Phần 2. Nhu cầu hỗ trợ"),
  q("f_m25l4odm", "single_choice", "Nhóm ngành bạn quan tâm ?", INDUSTRIES),
  q("f_vhvzrima", "short_text", "Vị trí hoặc lĩnh vực cụ thể ?"),
  q("f_s34afl0z", "multi_choice", "Chủ đề bạn cần hỗ trợ ?", ["Định hướng nghề nghiệp", "CV và phỏng vấn", "Khác"]),
  q("f_d55c2kyu", "short_text", "Nếu chọn “Khác”, ghi rõ chủ đề", [], false),
  q("f_02ydtqif", "long_text", "Mô tả cụ thể vấn đề bạn đang gặp ?"),
  q("f_w8n68mua", "short_text", "Sau buổi trao đổi, bạn mong muốn đạt được điều gì?"),
  q("f_p7ameeu0", "single_choice", "Mức độ hiện tại của bạn với chủ đề này ?", ["Mới bắt đầu tìm hiểu", "Đã tìm hiểu cơ bản"]),
  q("f_e8nn5l1i", "single_choice", "Bạn đã trao đổi nhu cầu này với Mentor chính chưa?", ["Rồi, nhưng chủ đề nằm ngoài chuyên môn của Mentor", "Chưa trao đổi"]),
  q("f_5h3i0yi5", "single_choice", "Hình thức bạn ưu tiên ?", ["Online", "Offline", "Linh hoạt"]),
  q("f_kq5tcved", "page_break", "Phần 3. Xác nhận"),
  q("f_qjgicegq", "multi_choice", "Xác nhận thông tin bắt buộc", ["Tôi đồng ý"])
];

export const MENTOR_FIELDS: CustomFormField[] = [
  q("f_qksxgmz8", "short_text", "Họ và tên"),
  q("f_wwldjfgz", "single_choice", "Giới tính", ["Nam", "Nữ"]),
  q("f_5yz2iu7x", "email", "Email"),
  q("f_4h4gdmj8", "phone", "Số điện thoại"),
  q("f_gmquss03", "short_text", "Đơn vị công tác"),
  q("f_sumabw1m", "short_text", "Chức danh"),
  q("f_zxk8m97x", "number", "Số năm kinh nghiệm"),
  q("f_sk1oh1b9", "multi_choice", "Nhóm ngành Anh/Chị có thể hỗ trợ", [...INDUSTRIES, "Khác"]),
  q("f_92lvyasx", "short_text", 'Nếu chọn "Khác", Anh/Chị vui lòng ghi rõ ngành', [], false),
  q("f_iyi5yt6c", "short_text", "Lĩnh vực chuyên sâu"),
  q("f_hivb3zkf", "long_text", "Chủ đề Anh/Chị có thể hỗ trợ"),
  q("f_sl2r2utz", "single_choice", "Số nhóm tối đa có thể nhận", ["1 nhóm/tháng", "2 nhóm/tháng"]),
  q("f_kprr87nt", "single_choice", "Hình thức trao đổi", ["Online", "Offline", "Linh hoạt"])
];

export const menteeAnswers = (over: CustomFormAnswers = {}): CustomFormAnswers => ({
  f_y6ut8ahj: "Nguyễn An", f_wwzyyv6c: "an.nguyen@example.test", f_gzhhbq1o: "0900000001", f_ychcb6ek: "Năm 2", f_ptrb9j0x: "MT-01",
  f_1ygzdx3r: "Trần Bình", f_m25l4odm: "Marketing – Truyền thông", f_vhvzrima: "Brand", f_s34afl0z: ["CV và phỏng vấn", "Khác"],
  f_d55c2kyu: "Portfolio", f_02ydtqif: "Chưa rõ hướng", f_w8n68mua: "Có lộ trình", f_p7ameeu0: "Mới bắt đầu tìm hiểu",
  f_e8nn5l1i: "Chưa trao đổi", f_5h3i0yi5: "Online", f_qjgicegq: ["Tôi đồng ý"], ...over
});

export const mentorAnswers = (over: CustomFormAnswers = {}): CustomFormAnswers => ({
  f_qksxgmz8: "Nguyễn An", f_wwldjfgz: "Nữ", f_5yz2iu7x: "an.nguyen@example.test", f_4h4gdmj8: "0900000001", f_gmquss03: "Công ty A",
  f_sumabw1m: "Trưởng phòng", f_zxk8m97x: "8", f_sk1oh1b9: ["Nhân sự", "Khác"], f_92lvyasx: "Giáo dục", f_iyi5yt6c: "Tuyển dụng",
  f_hivb3zkf: "Phỏng vấn", f_sl2r2utz: "1 nhóm/tháng", f_kprr87nt: "Linh hoạt", ...over
});
