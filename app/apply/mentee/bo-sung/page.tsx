import { FormRichText } from "@/components/form-rich-text";
import { getApplicationFormTexts } from "@/lib/application-form-texts";
import {
  getActiveFormQuestions,
  getBuiltinOptionOverrides,
  getBuiltinWording
} from "@/lib/application-form-questions-read";
import { supplementaryQuestionRole } from "@/lib/supplementary-form-variant-read";
import { readSupplementaryMenteeState } from "@/lib/supplementary-intake";
import { ClosedFormView } from "../../_components/gate-views";
import { ApplyMenteeForm } from "../apply-mentee-form";

export const metadata = {
  title: "Đăng ký mentee (đợt bổ sung) — UEH Mentoring Season 12",
  description: "Đơn đăng ký mentee đợt tuyển bổ sung UEH Mentoring Season 12."
};

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * VAM00054: link đăng ký bổ sung. Đợt 2: câu hỏi riêng nếu admin đã tách form bổ sung; mở / đóng
 * độc lập (Mùa & Form đăng ký). Đọc hỏng = đóng.
 */
export default async function ApplyMenteeSupplementaryPage() {
  const gate = await readSupplementaryMenteeState();
  if (gate.state !== "open") {
    return <ClosedFormView reason="Đợt đăng ký bổ sung chưa được mở hoặc đã đóng. Vui lòng chờ thông báo chính thức từ Ban Tổ chức." />;
  }

  const texts = await getApplicationFormTexts();
  // Đợt 2: đã tách riêng thì đọc câu hỏi của form bổ sung; chưa tách / đọc hỏng = dùng chung form chính.
  const questionRole = await supplementaryQuestionRole();
  const customQuestions = await getActiveFormQuestions(questionRole);
  const wording = await getBuiltinWording(questionRole);
  const optionOverrides = await getBuiltinOptionOverrides(questionRole);

  return (
    <>
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-vam-green">{texts["mentee.header.eyebrow"]}</p>
        <h1 className="mt-1 text-2xl font-semibold text-vam-ink sm:text-3xl">{texts["mentee.header.title"]}</h1>
        <p className="mt-2 inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
          Đợt tuyển bổ sung · chỉ dành cho bạn chưa từng là mentee
        </p>
        <FormRichText
          text={texts["mentee.header.intro"]}
          className="mt-2 space-y-2 text-sm leading-6 text-slate-600"
          strongClassName="font-semibold"
        />
        <FormRichText
          text={texts["mentee.header.note"]}
          className="mt-2 space-y-2 text-xs leading-5 text-slate-500"
          strongClassName="font-semibold"
        />
      </header>

      <section className="mb-6 rounded-lg border border-vam-line bg-white p-5 shadow-soft sm:p-6">
        <div className="max-w-3xl">
          <h2 className="text-base font-semibold text-vam-ink sm:text-lg">{texts["mentee.profile.heading"]}</h2>
          <FormRichText text={texts["mentee.profile.body"]} className="mt-3 space-y-4 text-sm leading-6 text-slate-600" />
        </div>
      </section>

      <ApplyMenteeForm
        applyToken={null}
        texts={texts}
        customQuestions={customQuestions}
        wording={wording}
        optionOverrides={optionOverrides}
        supplementary
      />
    </>
  );
}
