/**
 * Danh mục các câu CÓ SẴN trên /apply/mentor và /apply/mentee, đúng thứ tự hiện (VAM00051).
 *
 * `locked`: câu hệ thống dùng làm định danh, điều kiện, cam kết, sức chứa — không sửa gì.
 * Câu không khoá chỉ sửa được CHỮ (câu hỏi, mô tả); mã trường và giá trị lựa chọn giữ nguyên
 * vì chấm điểm, ghép cặp và xuất file đọc theo chúng.
 * `anchor`: chèn được câu hỏi bổ sung ngay sau câu này.
 *
 * Chữ mặc định ở đây phải trùng chữ trong form — __tests__/application-form-catalog.test.tsx canh.
 */
import type { FormQuestionRole } from "@/lib/application-form-questions-core";

export type BuiltinField = {
  key: string;
  section: string;
  label: string;
  description: string;
  locked: boolean;
  anchor: boolean;
};

const BASE_FIELDS = {
  mentor: [
    { key: "consent_data_storage", section: "1. Đồng ý & quyền riêng tư", label: "Tôi đồng ý cho VAM OS lưu trữ và xử lý dữ liệu cá nhân của tôi cho mục đích chương trình mentoring.", description: "", locked: true, anchor: false },
    { key: "consent_contact_methods", section: "1. Đồng ý & quyền riêng tư", label: "Tôi đồng ý nhận thông tin chương trình qua các kênh sau", description: "", locked: true, anchor: true },
    { key: "full_name", section: "2. Thông tin định danh", label: "Họ và tên (đầy đủ)", description: "", locked: true, anchor: true },
    { key: "preferred_name", section: "2. Thông tin định danh", label: "Tên thường gọi (nếu khác họ tên)", description: "", locked: false, anchor: true },
    { key: "gender", section: "2. Thông tin định danh", label: "Giới tính", description: "", locked: true, anchor: true },
    { key: "year_of_birth", section: "2. Thông tin định danh", label: "Năm sinh", description: "", locked: false, anchor: true },
    { key: "current_city", section: "2. Thông tin định danh", label: "Thành phố hiện tại", description: "", locked: false, anchor: true },
    { key: "email_primary", section: "3. Liên hệ", label: "Email", description: "", locked: true, anchor: true },
    { key: "phone_primary", section: "3. Liên hệ", label: "Số điện thoại", description: "", locked: true, anchor: true },
    { key: "linkedin_url", section: "3. Liên hệ", label: "LinkedIn URL", description: "", locked: false, anchor: true },
    { key: "company_current", section: "4. Nghề nghiệp & chuyên môn", label: "Công ty hiện tại", description: "", locked: false, anchor: true },
    { key: "title_current", section: "4. Nghề nghiệp & chuyên môn", label: "Chức danh hiện tại", description: "", locked: false, anchor: true },
    { key: "years_of_experience", section: "4. Nghề nghiệp & chuyên môn", label: "Số năm kinh nghiệm", description: "", locked: false, anchor: true },
    { key: "industry_primary", section: "4. Nghề nghiệp & chuyên môn", label: "Ngành nghề chính (chọn 1)", description: "", locked: false, anchor: true },
    { key: "function_primary", section: "4. Nghề nghiệp & chuyên môn", label: "Chức năng / chuyên môn chính (chọn 1)", description: "", locked: false, anchor: true },
    { key: "secondary_industries_functions", section: "4. Nghề nghiệp & chuyên môn", label: "Ngành / chức năng phụ (nếu có)", description: "Chỉ chọn nếu có thêm chuyên môn phụ — không bắt buộc, chọn bao nhiêu cũng được.", locked: false, anchor: true },
    { key: "highest_degree", section: "4. Nghề nghiệp & chuyên môn", label: "Bằng cấp cao nhất", description: "", locked: false, anchor: true },
    { key: "university", section: "4. Nghề nghiệp & chuyên môn", label: "Anh/chị tốt nghiệp trường đại học nào?", description: "", locked: true, anchor: true },
    { key: "prior_vam_involvement", section: "5. Kinh nghiệm mentoring & sẵn sàng", label: "Anh/chị đã từng làm mentor trong chương trình nào của VAM/UEH chưa?", description: "", locked: false, anchor: true },
    { key: "first_vam_season", section: "5. Kinh nghiệm mentoring & sẵn sàng", label: "Năm đầu tiên anh/chị tham gia các chương trình trong Vietnam Alumni Mentoring (nếu có)", description: "", locked: false, anchor: true },
    { key: "sme_mentoring_experience", section: "5. Kinh nghiệm mentoring & sẵn sàng", label: "Anh/chị đã từng mentor cho doanh nghiệp SMEs hoặc startup chưa?", description: "", locked: false, anchor: true },
    { key: "motivation_text", section: "5. Kinh nghiệm mentoring & sẵn sàng", label: "Lý do anh/chị muốn tham gia làm mentor", description: "Đây là phần BTC sẽ đọc kỹ khi review.", locked: false, anchor: true },
    { key: "can_attend_orientation", section: "5. Kinh nghiệm mentoring & sẵn sàng", label: "Anh/chị sẵn sàng tham gia buổi orientation cho mentor mới không?", description: "", locked: false, anchor: true },
    { key: "open_to_intro_call", section: "5. Kinh nghiệm mentoring & sẵn sàng", label: "Sẵn sàng có 1 buổi intro call ngắn (15-30 phút) với core team trước khi chính thức?", description: "", locked: false, anchor: true },
    { key: "mentoring_capacity_total", section: "6. Khả năng & cam kết", label: "Số mentee tối đa anh/chị có thể nhận trong mùa này", description: "", locked: true, anchor: true },
    { key: "meeting_frequency", section: "6. Khả năng & cam kết", label: "Tần suất gặp mentee anh/chị có thể cam kết", description: "", locked: false, anchor: true },
    { key: "meeting_format_preference", section: "6. Khả năng & cam kết", label: "Hình thức gặp mentee", description: "Hiện chương trình chỉ nhận hình thức Offline (gặp trực tiếp).", locked: true, anchor: true },
    { key: "preferred_mentee_persona", section: "6. Khả năng & cam kết", label: "Đối tượng mentee anh/chị ưu tiên hỗ trợ (nếu có)", description: "Mô tả ngắn gọn nếu có hình dung cụ thể (VD: sinh viên năm 3-4 quan tâm Marketing B2B).", locked: false, anchor: true },
    { key: "preferred_language", section: "6. Khả năng & cam kết", label: "Ngôn ngữ mentoring", description: "", locked: false, anchor: true },
    { key: "programs_willing_to_join", section: "6. Khả năng & cam kết", label: "Chương trình anh/chị sẵn sàng tham gia (chọn 1 hoặc nhiều)", description: "", locked: true, anchor: true },
    { key: "activities_willing_to_support", section: "6. Khả năng & cam kết", label: "Ngoài mentoring 1:1, anh/chị có thể hỗ trợ hoạt động nào?", description: "", locked: false, anchor: true },
    { key: "mentoring_topics", section: "6. Khả năng & cam kết", label: "Chủ đề / lĩnh vực mentor có thể hỗ trợ thêm", description: "Không bắt buộc. Anh/chị có thể chia sẻ các chủ đề hoặc hình thức hỗ trợ thêm, ví dụ: training/chia sẻ chuyên đề, career sharing, company visit, kết nối cơ hội thực tập, hoặc các lĩnh vực chuyên môn khác.", locked: false, anchor: true },
    { key: "bio_or_cv_url", section: "7. Tài liệu kèm theo (tuỳ chọn)", label: "Link CV / Bio (Google Drive, LinkedIn, Notion, blog...)", description: "Có thể bổ sung sau khi được duyệt — không bắt buộc.", locked: false, anchor: true },
    { key: "profile_picture_url", section: "7. Tài liệu kèm theo (tuỳ chọn)", label: "Ảnh profile (link Drive / Imgur...)", description: "", locked: false, anchor: true },
    { key: "referrer_or_source", section: "8. Khác", label: "Anh/chị biết đến chương trình qua đâu?", description: "", locked: false, anchor: true },
    { key: "additional_notes", section: "8. Khác", label: "Câu hỏi / ghi chú gửi core team", description: "", locked: false, anchor: true },
    { key: "mentor_total_work_years", section: "Xác nhận điều kiện và cam kết tham gia", label: "Tổng số năm kinh nghiệm làm việc", description: "", locked: true, anchor: false },
    { key: "mentor_people_management_years", section: "Xác nhận điều kiện và cam kết tham gia", label: "Tổng số năm kinh nghiệm quản lý con người/đội ngũ", description: "Quản lý con người/đội ngũ nghĩa là từng trực tiếp chịu trách nhiệm dẫn dắt, đánh giá, phát triển hoặc quản lý nhân sự. Nếu chỉ có chức danh nhưng chưa từng trực tiếp dẫn dắt, đánh giá hoặc phát triển nhân sự trực thuộc thì chưa được tính là kinh nghiệm quản lý đội ngũ.", locked: true, anchor: false },
    { key: "mentor_largest_team_size", section: "Xác nhận điều kiện và cam kết tham gia", label: "Quy mô đội ngũ lớn nhất đã trực tiếp quản lý", description: "", locked: true, anchor: false },
    { key: "mentor_reference", section: "Xác nhận điều kiện và cam kết tham gia", label: "Người giới thiệu/người tham chiếu", description: "Có thể ghi tên + tổ chức + mối quan hệ nếu phù hợp.", locked: true, anchor: false }
  ],
  mentee: [
    { key: "consent_data_storage", section: "1. Đồng ý & quyền riêng tư", label: "Tôi đồng ý cho VAM OS lưu trữ và xử lý dữ liệu cá nhân của tôi cho mục đích chương trình.", description: "", locked: true, anchor: false },
    { key: "email_notification_consent", section: "1. Đồng ý & quyền riêng tư", label: "Tôi đồng ý nhận thông báo từ chương trình qua các kênh sau", description: "", locked: true, anchor: true },
    { key: "full_name", section: "2. Thông tin định danh", label: "Họ và tên", description: "", locked: true, anchor: true },
    { key: "gender", section: "2. Thông tin định danh", label: "Giới tính", description: "", locked: true, anchor: true },
    { key: "year_of_birth", section: "2. Thông tin định danh", label: "Năm sinh", description: "", locked: false, anchor: true },
    { key: "email_primary", section: "3. Liên hệ", label: "Email", description: "", locked: true, anchor: true },
    { key: "phone_primary", section: "3. Liên hệ", label: "Số điện thoại", description: "", locked: true, anchor: true },
    { key: "social_contact", section: "3. Liên hệ", label: "Facebook hoặc Zalo (nếu có)", description: "", locked: false, anchor: true },
    { key: "university", section: "4. Học vấn", label: "Trường đại học", description: "", locked: true, anchor: true },
    { key: "school_or_faculty", section: "4. Học vấn", label: "Khoa / viện (nếu là UEH)", description: "", locked: false, anchor: true },
    { key: "major", section: "4. Học vấn", label: "Ngành học", description: "", locked: false, anchor: true },
    { key: "class_cohort", section: "4. Học vấn", label: "Khoá (VD: K48)", description: "", locked: false, anchor: true },
    { key: "year_of_study", section: "4. Học vấn", label: "Năm học hiện tại", description: "", locked: false, anchor: true },
    { key: "mssv", section: "4. Học vấn", label: "MSSV (nếu là UEH)", description: "Không bắt buộc. Nếu điền, vui lòng gõ đầy đủ mã số sinh viên, không viết tắt.", locked: true, anchor: true },
    { key: "gpa_4", section: "4. Học vấn", label: "GPA hệ 4 (nếu sẵn sàng chia sẻ)", description: "Optional — không bắt buộc và không phải tiêu chí xét chính.", locked: false, anchor: true },
    { key: "target_industry", section: "5. Mục tiêu & định hướng", label: "Ngành nghề bạn muốn theo đuổi", description: "", locked: false, anchor: true },
    { key: "target_function", section: "5. Mục tiêu & định hướng", label: "Chức năng / vị trí công việc bạn quan tâm", description: "", locked: false, anchor: true },
    { key: "one_year_vision_text", section: "5. Mục tiêu & định hướng", label: "Mô tả \"phiên bản tốt nhất của bạn sau 1 năm\"", description: "Nói rõ bạn muốn đạt gì trong 1 năm tới.", locked: false, anchor: true },
    { key: "mentoring_goals_text", section: "6. Kỳ vọng từ mentoring", label: "Mục tiêu cụ thể bạn muốn đạt được qua mentoring (3-6 tháng)", description: "Tránh viết chung chung.", locked: false, anchor: true },
    { key: "top_3_questions_for_mentor", section: "6. Kỳ vọng từ mentoring", label: "3 câu hỏi cụ thể bạn muốn hỏi mentor", description: "VD: 1) Làm sao để... 2) Mentor đã trải qua... 3) Lời khuyên về...", locked: false, anchor: true },
    { key: "current_difficulty_text", section: "6. Kỳ vọng từ mentoring", label: "Khó khăn cụ thể bạn đang cần mentor hỗ trợ", description: "Nêu tình huống cụ thể, điều bạn đã thử và điều bạn mong Mentor hỗ trợ.", locked: false, anchor: true },
    { key: "target_soft_skills", section: "6. Kỳ vọng từ mentoring", label: "Soft skills bạn muốn phát triển (chọn tối đa 3)", description: "", locked: false, anchor: true },
    { key: "meeting_format_preference", section: "6. Kỳ vọng từ mentoring", label: "Hình thức mentoring bạn ưu tiên", description: "", locked: false, anchor: true },
    { key: "mentor_gender_preference", section: "6. Kỳ vọng từ mentoring", label: "Bạn có ưu tiên giới tính mentor không?", description: "", locked: false, anchor: true },
    { key: "training_topics_interest", section: "6. Kỳ vọng từ mentoring", label: "Chủ đề training / workshop bạn quan tâm", description: "BTC dùng tín hiệu này để tổ chức workshop, không phải tiêu chí xét hồ sơ.", locked: false, anchor: true },
    { key: "why_uem_text", section: "7. Tự sự & cam kết", label: "Vì sao bạn chọn UEH Mentoring?", description: "Chia sẻ điều bạn thực sự kỳ vọng ở hành trình mentoring này.", locked: false, anchor: true },
    { key: "mentoring_plan_text", section: "7. Tự sự & cam kết", label: "Kế hoạch của bạn để tận dụng mentoring", description: "Nêu cách bạn sẽ chuẩn bị, hành động và theo dõi tiến bộ giữa các buổi mentoring.", locked: false, anchor: true },
    { key: "if_not_effective_text", section: "7. Tự sự & cam kết", label: "Nếu mentoring không hiệu quả như mong đợi, bạn sẽ làm gì?", description: "Hãy mô tả cách bạn sẽ chủ động xử lý trước khi nghĩ đến việc dừng mentoring.", locked: false, anchor: true },
    { key: "profile_or_cv_url", section: "7. Tự sự & cam kết", label: "CV / LinkedIn / portfolio / profile (không bắt buộc)", description: "Không bắt buộc — khuyến khích nếu bạn muốn BTC và Mentor hiểu thêm về trải nghiệm, hoạt động hoặc dự án của bạn.", locked: false, anchor: true },
    { key: "commitment_understanding", section: "7. Tự sự & cam kết", label: "Tôi đã đọc và cam kết tham gia tối thiểu 6 tháng + hoàn thành recap trong 48 giờ sau mỗi buổi gặp + đến kickoff.", description: "", locked: true, anchor: false },
    { key: "available_for_interview", section: "8. Sẵn sàng tham gia", label: "Bạn sẵn sàng phỏng vấn 30 phút (nếu được mời) trong đợt nào?", description: "", locked: false, anchor: true },
    { key: "available_for_kickoff", section: "8. Sẵn sàng tham gia", label: "Bạn sẵn sàng tham gia kickoff event của chương trình không?", description: "", locked: false, anchor: true },
    { key: "referrer_or_source", section: "8. Sẵn sàng tham gia", label: "Bạn biết đến chương trình qua đâu?", description: "", locked: false, anchor: true },
    { key: "additional_notes", section: "8. Sẵn sàng tham gia", label: "Câu hỏi / ghi chú gửi core team", description: "", locked: false, anchor: true }
  ],
} satisfies Record<"mentor" | "mentee", readonly BuiltinField[]>;

/** VAM00054 đợt 2: form bổ sung dùng đúng danh mục câu có sẵn (và câu khoá) của form mentee. */
export const BUILTIN_FIELDS: Readonly<Record<FormQuestionRole, readonly BuiltinField[]>> = {
  ...BASE_FIELDS,
  mentee_bo_sung: BASE_FIELDS.mentee
};

export function findBuiltinField(role: FormQuestionRole, key: string): BuiltinField | undefined {
  return BUILTIN_FIELDS[role].find((field) => field.key === key);
}
