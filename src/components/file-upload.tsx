"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, UploadCloud } from "lucide-react";

type UploadResponse = {
  file?: { id: string; name: string; note: string; chars: number };
  error?: string;
};

export function FileUpload({ projects }: { projects: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose a file first.");
      return;
    }

    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const res = await fetch("/api/files", { method: "POST", body: data });
      const json: UploadResponse = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Upload failed. Try again.");
        return;
      }
      if (json.file) {
        setNote(`${json.file.name}: ${json.file.note}`);
      }
      form.reset();
      router.refresh();
    } catch {
      setError("Upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-3">
      <div className="flex items-center gap-2">
        <UploadCloud size={18} className="text-chwix-deep" />
        <h2 className="font-display text-lg">Upload a file</h2>
      </div>
      <p className="text-xs text-muted dark:text-night-muted">
        Up to 12 MB per file. Text is extracted automatically so agents can read it.
      </p>
      <div>
        <label htmlFor="file-input" className="label">
          File
        </label>
        <input
          id="file-input"
          name="file"
          type="file"
          className="input"
          disabled={busy}
          required
        />
      </div>
      <div>
        <label htmlFor="file-project" className="label">
          Project (optional)
        </label>
        <select id="file-project" name="projectId" className="input" defaultValue="">
          <option value="">No project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />}
        {busy ? "Uploading…" : "Upload"}
      </button>

      {error ? (
        <p className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>
      ) : null}
      {note ? (
        <p className="flex items-start gap-1.5 text-[13px] text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
          <span>{note}</span>
        </p>
      ) : null}
    </form>
  );
}