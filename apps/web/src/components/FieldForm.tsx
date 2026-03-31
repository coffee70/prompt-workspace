import { Controller, useFieldArray, type Control, type UseFormRegister } from "react-hook-form";
import type { TemplateField } from "@prompt-workspace/shared";

type FieldFormProps = {
  fields: TemplateField[];
  register: UseFormRegister<Record<string, unknown>>;
  control: Control<Record<string, unknown>>;
};

export function FieldForm({ fields, register, control }: FieldFormProps) {
  return (
    <div className="field-form">
      {fields.map((field) => (
        <FieldInput key={field.key} field={field} register={register} control={control} />
      ))}
    </div>
  );
}

function FieldInput({
  field,
  register,
  control,
}: {
  field: TemplateField;
  register: UseFormRegister<Record<string, unknown>>;
  control: Control<Record<string, unknown>>;
}) {
  if (field.type === "textarea") {
    return (
      <label className="field">
        <span className="field-label">
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <textarea className="field-textarea" rows={6} {...register(field.key)} />
      </label>
    );
  }

  if (field.type === "boolean") {
    return (
      <label className="field checkbox-field">
        <input type="checkbox" {...register(field.key)} />
        <span className="field-label">{field.label}</span>
      </label>
    );
  }

  if (field.type === "select") {
    return (
      <label className="field">
        <span className="field-label">
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <select className="field-input" {...register(field.key)}>
          <option value="">Select…</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === "list") {
    return <ListField fieldKey={field.key} label={field.label} control={control} />;
  }

  return (
    <label className="field">
      <span className="field-label">
        {field.label}
        {field.required ? " *" : ""}
      </span>
      <input className="field-input" type="text" {...register(field.key)} />
    </label>
  );
}

function ListField({
  fieldKey,
  label,
  control,
}: {
  fieldKey: string;
  label: string;
  control: Control<Record<string, unknown>>;
}) {
  const { fields, append, remove } = useFieldArray({
    control,
    name: fieldKey as never,
  });

  return (
    <div className="field">
      <div className="field-list-header">
        <span className="field-label">{label}</span>
        <button className="secondary-button" onClick={() => append("")} type="button">
          Add
        </button>
      </div>
      <div className="list-items">
        {fields.length === 0 ? <div className="list-empty">No items</div> : null}
        {fields.map((item, index) => (
          <div className="list-item" key={item.id}>
            <Controller
              control={control}
              name={`${fieldKey}.${index}` as never}
              render={({ field }) => <input className="field-input" type="text" {...field} />}
            />
            <button className="danger-button" onClick={() => remove(index)} type="button">
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
