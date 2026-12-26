import { useForm } from "@tanstack/react-form";

import { FormFieldError } from "../../../components/forms/FormFieldError";
import type { ProjectLink, ProjectLinkInput } from "../../../data/projectOverviewRepository";
import {
  linkCategories,
  linkCategoryLabels,
  type ProjectLinkFormValue,
  projectLinkFormSchema,
} from "../model/projectOverview";

import * as styles from "./ProjectOverviewPanel.css";

type ProjectLinkFormProps = {
  link?: ProjectLink;
  onClose: () => void;
  onSave: (input: ProjectLinkInput) => Promise<unknown>;
};

/** リンクの追加と編集で共通の入力欄です。保存に失敗したときは入力内容を残します。 */
export function ProjectLinkForm({ link, onClose, onSave }: ProjectLinkFormProps) {
  const defaultValues: ProjectLinkFormValue = {
    category: link?.category ?? "design",
    note: link?.note ?? "",
    title: link?.title ?? "",
    url: link?.url ?? "",
  };
  const form = useForm({
    defaultValues,
    onSubmit: async ({ value }) => {
      const parsed = projectLinkFormSchema.parse(value);
      const saved = await onSave({ ...parsed, note: parsed.note || null }).then(
        () => true,
        () => false,
      );
      if (saved) {
        onClose();
      }
    },
    validators: { onSubmit: projectLinkFormSchema },
  });

  return (
    <form
      aria-label={link ? `${link.title}を編集` : "リンクを追加"}
      className={styles.linkForm}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="title">
        {(field) => (
          <label className={styles.field}>
            名前
            <input
              aria-invalid={field.state.meta.errors.length > 0}
              autoFocus
              onChange={(event) => field.handleChange(event.target.value)}
              placeholder="例: 基本設計書"
              value={field.state.value}
            />
            <FormFieldError errors={field.state.meta.errors} />
          </label>
        )}
      </form.Field>
      <form.Field name="category">
        {(field) => (
          <label className={styles.field}>
            分類
            <select
              onChange={(event) =>
                field.handleChange(event.target.value as ProjectLinkFormValue["category"])
              }
              value={field.state.value}
            >
              {linkCategories.map((category) => (
                <option key={category} value={category}>
                  {linkCategoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
        )}
      </form.Field>
      <form.Field name="url">
        {(field) => (
          <label className={`${styles.field} ${styles.wideField}`}>
            URL
            <input
              aria-invalid={field.state.meta.errors.length > 0}
              inputMode="url"
              onChange={(event) => field.handleChange(event.target.value)}
              placeholder="https://"
              value={field.state.value}
            />
            <FormFieldError errors={field.state.meta.errors} />
          </label>
        )}
      </form.Field>
      <form.Field name="note">
        {(field) => (
          <label className={`${styles.field} ${styles.wideField}`}>
            メモ（任意）
            <input
              aria-invalid={field.state.meta.errors.length > 0}
              onChange={(event) => field.handleChange(event.target.value)}
              placeholder="例: 最新版はmainブランチ"
              value={field.state.value}
            />
            <FormFieldError errors={field.state.meta.errors} />
          </label>
        )}
      </form.Field>
      <div className={`${styles.actions} ${styles.wideField}`}>
        <span className={styles.hint}>パスワードやAPIキーは書かないでください</span>
        <button className="subtle-action" onClick={onClose} type="button">
          キャンセル
        </button>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(submitting) => (
            <button className="primary-button" disabled={submitting} type="submit">
              {link ? "変更を保存" : "追加する"}
            </button>
          )}
        </form.Subscribe>
      </div>
    </form>
  );
}
