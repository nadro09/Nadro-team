"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PencilLine, Plus, X } from "lucide-react";
import {
  createKnowledgeDocument,
  updateKnowledgeDocument,
} from "@/app/(app)/knowledge/actions";

const CATEGORIES = ["brand", "services", "sales", "pricing", "general"] as const;

export type KnowledgeDoc = {
  id: string;
  title: string;
  category: string;
  content: string;
  tags: string[];
};

export function KnowledgeEditor({ doc }: { doc?: KnowledgeDoc }) {
  const router = useRouter();
  const isEdit = Boolean(doc);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (doc) formData.set("id", doc.id);

    setBusy(true);
    setError(null);
    try {
      const result = isEdit
        ? await updateKnowledgeDocument(formData)
        : await createKnowledgeDocument(formData);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setOpen(false);
      form.reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={isEdit ? "btn btn-quiet" : "btn btn-primary"}
      >
        {isEdit ? <PencilLine size={14} /> : <Plus size={15} />}
        {isEdit ? "Edit" : "Add document"}
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base">
          {isEdit ? "Edit document" : "New document"}
        </h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn btn-quiet"
          aria-label="Close editor"
        >
          <X size={14} />
        </button>
      </div>
      <div>
        <label htmlFor={`title-${doc?.id ?? "new"}`} className="label">
          Title
        </label>
        <input
          id={`title-${doc?.id ?? "new"}`}
          name="title"
          className="input"
          defaultValue={doc?.title ?? ""}
          placeholder="Service pricing 2025"
          required
          maxLength={160}
        />
      </div>
      <div>
        <label htmlFor={`category-${doc?.id ?? "new"}`} className="label">
          Category
        </label>
        <select
          id={`category-${doc?.id ?? "new"}`}
          name="category"
          className="input"
          defaultValue={doc?.category ?? "general"}
        >
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`content-${doc?.id ?? "new"}`} className="label">
          Content
        </label>
        <textarea
          id={`content-${doc?.id ?? "new"}`}
          name="content"
          rows={isEdit ? 6 : 4}
          className="input"
          defaultValue={doc?.content ?? ""}
          placeholder="Facts, prices, policies, guarantees…"
          required
          maxLength={20000}
        />
      </div>
      <div>
        <label htmlFor={`tags-${doc?.id ?? "new"}`} className="label">
          Tags (comma separated)
        </label>
        <input
          id={`tags-${doc?.id ?? "new"}`}
          name="tags"
          className="input"
          defaultValue={doc?.tags.join(", ") ?? ""}
          placeholder="retainer, seo, monthly"
        />
      </div>
      <div className="flex items-center gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : null}
          {isEdit ? "Save changes" : "Add document"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">
          Cancel
        </button>
      </div>
      {error ? (
        <p className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>
      ) : null}
    </form>
  );
}