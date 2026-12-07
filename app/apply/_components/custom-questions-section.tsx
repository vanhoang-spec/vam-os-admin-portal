"use client";

import { customQuestionFieldName, type FormQuestion } from "@/lib/application-form-questions-core";
import { CheckboxGroupField, FormSection, RadioGroupField, TextAreaField, TextField } from "./form-primitives";

/** Câu hỏi bổ sung admin đặt ở /admin/seasons-forms/questions (VAM00047). */
export function CustomQuestionsSection({ questions }: { questions?: readonly FormQuestion[] }) {
  if (!questions || questions.length === 0) return null;
  return (
    <FormSection title="Câu hỏi bổ sung">
      {questions.map((question) => {
        const name = customQuestionFieldName(question.id);
        const helpText = question.description || undefined;
        const options = question.options.map((option) => ({ value: option, label: option }));
        switch (question.fieldType) {
          case "long_text":
            return <TextAreaField key={question.id} name={name} label={question.label} required={question.required} helpText={helpText} rows={4} />;
          case "single_choice":
            return <RadioGroupField key={question.id} name={name} label={question.label} required={question.required} helpText={helpText} options={options} />;
          case "multi_choice":
            return <CheckboxGroupField key={question.id} name={name} label={question.label} required={question.required} helpText={helpText} options={options} />;
          default:
            return <TextField key={question.id} name={name} label={question.label} required={question.required} helpText={helpText} />;
        }
      })}
    </FormSection>
  );
}
