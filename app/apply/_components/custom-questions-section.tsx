"use client";

import { findBuiltinField } from "@/lib/application-form-catalog";
import type { FormQuestion } from "@/lib/application-form-questions-core";
import { CustomQuestionField, FormSection } from "./form-primitives";

/**
 * Câu hỏi bổ sung không neo vào câu nào (VAM00047). Câu neo vào một câu không còn trên
 * form cũng rơi xuống đây — thà hiện cuối form còn hơn biến mất mà server vẫn đòi trả lời.
 */
export function CustomQuestionsSection({ questions }: { questions?: readonly FormQuestion[] }) {
  const rest = (questions ?? []).filter(
    (question) => !(question.anchorField && findBuiltinField(question.role, question.anchorField)?.anchor)
  );
  if (rest.length === 0) return null;
  return (
    <FormSection title="Câu hỏi bổ sung">
      {rest.map((question) => (
        <CustomQuestionField key={question.id} question={question} />
      ))}
    </FormSection>
  );
}
