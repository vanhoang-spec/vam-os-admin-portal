import Link from "next/link";
import { Card, ErrorBox, PageHeader } from "@/components/ui";
import { FORM_QUESTION_ROLES } from "@/lib/application-form-questions-core";
import { readFormQuestionsForAdmin } from "@/lib/application-form-questions";
import { QuestionEditor } from "./question-editor";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Câu hỏi trên form đăng ký — VAM OS"
};

const TITLE = "Câu hỏi trên form đăng ký";

const ROLE_TITLE = { mentor: "Form mentor", mentee: "Form mentee" } as const;

export default async function ApplicationFormQuestionsPage() {
  // readFormQuestionsForAdmin chạy cổng quyền (admin + full_access) trước khi đọc gì.
  const result = await readFormQuestionsForAdmin();
  if (!result.ok) {
    return (
      <>
        <PageHeader title={TITLE} />
        <ErrorBox message={result.message} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        description={`Câu hỏi bổ sung hiện ở cuối form mentor / mentee của đợt ${result.intakeBatchCode}, trước phần cam kết. Thay đổi chỉ áp cho đơn nộp từ lúc lưu; đơn đã nộp giữ nguyên câu hỏi và câu trả lời như lúc nộp.`}
      />
      <p className="mb-4 text-sm text-slate-600">
        Các câu cố định (họ tên, email, SĐT, trường, cam kết…) bị khoá vì hệ thống chấm điểm, ghép cặp và xuất file
        dùng chúng; chữ quanh form sửa ở{" "}
        <Link href="/admin/seasons-forms/form-texts" className="text-vam-green underline">
          Chữ trên form
        </Link>
        .
      </p>
      {FORM_QUESTION_ROLES.map((role) => {
        const questions = result.questions.filter((q) => q.role === role);
        return (
          <Card key={role} className="mb-6">
            <h2 className="text-lg font-semibold text-vam-ink">{ROLE_TITLE[role]}</h2>
            <div className="mt-3 grid gap-4">
              {questions.length === 0 ? <p className="text-sm text-slate-500">Chưa có câu hỏi bổ sung.</p> : null}
              {questions.map((question, index) => (
                <QuestionEditor
                  key={question.id}
                  role={role}
                  question={question}
                  isFirst={index === 0}
                  isLast={index === questions.length - 1}
                />
              ))}
              <details className="rounded-md border border-dashed border-vam-line p-3">
                <summary className="cursor-pointer text-sm font-medium text-vam-green">+ Thêm câu hỏi</summary>
                <div className="mt-3">
                  <QuestionEditor role={role} question={null} isFirst isLast />
                </div>
              </details>
            </div>
          </Card>
        );
      })}
    </>
  );
}
