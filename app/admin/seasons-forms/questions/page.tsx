import { Fragment } from "react";
import Link from "next/link";
import { Card, ErrorBox, PageHeader } from "@/components/ui";
import { FORM_QUESTION_ROLES } from "@/lib/application-form-questions-core";
import { readFormQuestionsForAdmin } from "@/lib/application-form-questions";
import { BUILTIN_FIELDS } from "@/lib/application-form-catalog";
import { QuestionEditor } from "./question-editor";
import { editorRows, optionEditPolicy } from "@/lib/application-form-option-edits-core";
import { CopyFromMainForm, SyncPanel } from "./supplementary-sync-panel";
import { WordingEditor, type WordingEditorOptions } from "./wording-editor";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Câu hỏi trên form đăng ký — VAM OS"
};

const TITLE = "Câu hỏi trên form đăng ký";

const ROLE_TITLE = { mentor: "Form mentor", mentee: "Form mentee", mentee_bo_sung: "Form mentee bổ sung (link /apply/mentee/bo-sung)" } as const;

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
        description={`Toàn bộ form mentor / mentee của đợt ${result.intakeBatchCode} theo đúng thứ tự hiện. Thay đổi chỉ áp cho đơn nộp từ lúc lưu; câu trả lời đã nộp giữ nguyên.`}
      />
      <p className="mb-4 text-sm text-slate-600">
        🔒 là câu khoá (họ tên, email, SĐT, trường, cam kết…). Câu còn lại sửa được câu chữ và mô tả; câu có lựa chọn
        còn sửa được lựa chọn trả lời (sửa chữ, đổi thứ tự, ẩn, thêm mới). Mã lựa chọn có sẵn giữ nguyên vì hệ thống chấm
        điểm, ghép cặp và xuất file dùng chúng — khi xem đơn và xuất file vẫn hiện tên câu / tên lựa chọn gốc, nên đừng
        đổi sang ý khác. Câu hỏi thêm mới chèn được vào giữa form. Chữ quanh form sửa ở{" "}
        <Link href="/admin/seasons-forms/form-texts" className="text-vam-green underline">
          Chữ trên form
        </Link>
        .
      </p>
      {FORM_QUESTION_ROLES.map((role) => {
        const sync = result.supplementary;
        if (role === "mentee_bo_sung" && !(sync.ok && sync.available && sync.initialized)) {
          return (
            <Card key={role} className="mb-6" id="form-bo-sung">
              <h2 className="text-lg font-semibold text-vam-ink">{ROLE_TITLE[role]}</h2>
              <div className="mt-3">
                {!sync.ok ? (
                  <ErrorBox message={sync.message} />
                ) : !sync.available ? (
                  <p className="text-sm text-slate-600">
                    Link bổ sung đang dùng chung câu hỏi với form mentee chính. Tách riêng cần migration
                    20261217200000 (chưa được chạy).
                  </p>
                ) : (
                  <CopyFromMainForm initialized={false} />
                )}
              </div>
            </Card>
          );
        }
        const pending = sync.ok && sync.available && sync.initialized ? sync.plan : [];
        const questions = result.questions.filter((q) => q.role === role);
        const fields = BUILTIN_FIELDS[role];
        const anchored = (key: string | null) =>
          questions.filter((q) => {
            const anchor = fields.some((f) => f.anchor && f.key === q.anchorField) ? q.anchorField : null;
            return anchor === key;
          });
        const optionsFor = (key: string): WordingEditorOptions | undefined => {
          const policy = optionEditPolicy(role, key);
          if (!policy) return undefined;
          const stored = result.storedOptions?.[role][key];
          return {
            policy,
            rows: editorRows(role, key, stored),
            customized: stored !== undefined,
            unavailable: result.storedOptions === null
          };
        };
        const editors = (list: typeof questions) =>
          list.map((question, index) => (
            <div key={`${question.id}-${question.anchorField}`} className="border-l-4 border-vam-green pl-2">
              <QuestionEditor role={role} question={question} isFirst={index === 0} isLast={index === list.length - 1} />
            </div>
          ));
        return (
          <Card key={role} className="mb-6" id={role === "mentee_bo_sung" ? "form-bo-sung" : undefined}>
            <h2 className="text-lg font-semibold text-vam-ink">{ROLE_TITLE[role]}</h2>
            {role === "mentee" && pending.length > 0 ? (
              <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                Có {pending.length} thay đổi của form này chưa đồng bộ sang form bổ sung —{" "}
                <a href="#form-bo-sung" className="underline">xem và xác nhận</a>.
              </p>
            ) : null}
            {role === "mentee_bo_sung" ? (
              <div className="mt-3 grid gap-3">
                <p className="text-sm text-slate-600">
                  Form bổ sung sửa độc lập với form chính. Câu khoá vẫn khoá như form chính.
                </p>
                <SyncPanel plan={pending} />
              </div>
            ) : null}
            <div className="mt-3 grid gap-2">
              {fields.map((field, index) => (
                <Fragment key={field.key}>
                  {field.section !== fields[index - 1]?.section ? (
                    <h3 className="mt-3 text-sm font-semibold text-vam-ink">{field.section}</h3>
                  ) : null}
                  <WordingEditor
                    role={role}
                    field={field}
                    current={result.wording[role][field.key]}
                    options={optionsFor(field.key)}
                  />
                  {editors(anchored(field.key))}
                </Fragment>
              ))}
              {anchored(null).length > 0 ? <h3 className="mt-3 text-sm font-semibold text-vam-ink">Câu hỏi bổ sung</h3> : null}
              {editors(anchored(null))}
              <details className="rounded-md border border-dashed border-vam-line p-3">
                <summary className="cursor-pointer text-sm font-medium text-vam-green">+ Thêm câu hỏi</summary>
                <div className="mt-3">
                  <QuestionEditor role={role} question={null} isFirst isLast />
                </div>
              </details>
              {role === "mentee_bo_sung" ? <CopyFromMainForm initialized /> : null}
            </div>
          </Card>
        );
      })}
    </>
  );
}
