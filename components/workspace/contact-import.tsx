"use client";

import { useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import type { Task, WorkspaceData } from "@/domain/model";
import {
  suggestMapping,
  validateImport,
  type ColumnMapping,
} from "@/domain/contact-import";
import { ErrorMessage, Field } from "./ui";

interface Props {
  task: Task;
  data: WorkspaceData;
  allowed: boolean;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
  refresh: () => Promise<void>;
  announce: (message: string) => void;
  contacts: () => void;
}
export function ContactImport({
  task,
  data,
  allowed,
  api,
  refresh,
  announce,
  contacts,
}: Props) {
  const [rows, setRows] = useState<unknown[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    name: -1,
    email: -1,
    phone: -1,
    organisation: -1,
  });
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState<File | null>(null);
  const [attach, setAttach] = useState(true);
  const existing = data.contacts.filter(
    (contact) => contact.incidentId === task.incidentId,
  );
  const preview = validateImport(rows, mapping);
  const valid = preview.filter((row) => !row.errors.length);
  const invalid = preview.filter((row) => row.errors.length);
  async function read(file: File) {
    setBusy(true);
    setError("");
    setRows([]);
    setHeaders([]);
    setOriginal(null);
    try {
      if (file.size > 5 * 1024 * 1024)
        throw new Error("Choose a file smaller than 5 MB.");
      let cells: unknown[][];
      if (/\.csv$/i.test(file.name)) {
        const { default: Papa } = await import("papaparse");
        const result = Papa.parse<string[]>(await file.text(), {
          skipEmptyLines: "greedy",
        });
        if (result.errors.length)
          throw new Error(
            `The CSV could not be read: ${result.errors[0].message}`,
          );
        cells = result.data;
      } else if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        cells = await readSheet(file, 1);
      } else throw new Error("Choose a CSV or XLSX spreadsheet.");
      if (cells.length < 2)
        throw new Error(
          "The file needs a header row and at least one contact.",
        );
      if (cells.length > 1001)
        throw new Error("Import up to 1,000 contacts at a time.");
      const header = cells[0].map((value) => String(value ?? ""));
      setHeaders(header);
      setMapping(suggestMapping(header));
      setRows(cells.slice(1));
      setFileName(file.name);
      setOriginal(file);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The file could not be read.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function commit(useExisting: boolean) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        task: Task;
        added: number;
        reused: number;
        unresolved: number;
      }>(`/api/tasks/${task.id}/contacts`, {
        method: "POST",
        body: JSON.stringify({
          version: task.version,
          useExisting,
          contacts: useExisting
            ? []
            : valid.map(({ name, email, phone, organisation }) => ({
                name,
                email,
                phone,
                organisation,
              })),
          unresolved: useExisting ? 0 : invalid.length,
        }),
      });
      if (!useExisting && original && attach) {
        const form = new FormData();
        form.set("file", original);
        form.set("version", String(result.task.version));
        try {
          await api(`/api/tasks/${task.id}/attachments`, {
            method: "POST",
            body: form,
          });
        } catch {
          setError(
            "Contacts were saved, but the source file could not be attached. You can add it in Attachments.",
          );
        }
      }
      await refresh();
      setRows([]);
      setHeaders([]);
      announce(
        useExisting
          ? `${existing.length} existing contacts linked to this task.`
          : `${result.added} contacts imported; ${result.reused} existing records reused; ${result.unresolved} rows need attention.`,
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The import could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="work-panel">
      <div className="section-heading">
        <h2>Contact list</h2>
        <button className="text-button" onClick={contacts}>
          Manage incident contacts
        </button>
      </div>
      <div className="contact-summary">
        <FileSpreadsheet size={30} aria-hidden="true" />
        <div>
          <strong>{existing.length} contacts in this incident</strong>
          <p>
            {task.contactsImported
              ? `${task.contactsImported} linked to this task · ${task.importIssues} rows unresolved`
              : "Import a spreadsheet or use the existing incident list."}
          </p>
        </div>
      </div>
      <ErrorMessage message={error} />
      {allowed && (
        <>
          <div className="upload-zone">
            <Upload size={25} aria-hidden="true" />
            <Field
              label="Import contact details"
              hint="CSV or XLSX, up to 5 MB and 1,000 contacts. First row must contain column headings."
            >
              <input
                type="file"
                accept=".csv,.xlsx"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void read(file);
                }}
              />
            </Field>
            <a href="/contact-template.csv" download>
              Download contact-list template (CSV)
            </a>
          </div>
          {existing.length > 0 && (
            <button
              className="button button--secondary"
              disabled={busy}
              onClick={() => void commit(true)}
            >
              Use existing {existing.length} contacts
            </button>
          )}
        </>
      )}
      {headers.length > 0 && (
        <div className="import-preview">
          <h3>Check columns · {fileName}</h3>
          <div className="form-grid">
            {(["name", "email", "phone", "organisation"] as const).map(
              (key) => (
                <Field
                  key={key}
                  label={
                    key === "name"
                      ? "Full name"
                      : key[0].toUpperCase() + key.slice(1)
                  }
                >
                  <select
                    value={mapping[key]}
                    onChange={(event) =>
                      setMapping({
                        ...mapping,
                        [key]: Number(event.target.value),
                      })
                    }
                  >
                    <option value={-1}>Not provided</option>
                    {headers.map((header, index) => (
                      <option value={index} key={index}>
                        {header || `Column ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </Field>
              ),
            )}
          </div>
          <p>
            <strong>{valid.length} ready to import</strong> · {invalid.length}{" "}
            rows need attention
          </p>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Scrollable results table"
          >
            <table className="govuk-table">
              <caption className="sr-only">
                Contact import preview, first ten rows
              </caption>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Check</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 10).map((row) => (
                  <tr key={row.row}>
                    <td>{row.row}</td>
                    <td>{row.name || "Missing"}</td>
                    <td>{row.email || row.phone}</td>
                    <td>
                      {row.errors.length ? (
                        <span className="overdue">{row.errors.join("; ")}</span>
                      ) : (
                        "Ready"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {invalid.length > 0 && (
            <div className="inset">
              Correct the flagged rows in the source file and upload it again.
              You can import the valid rows now; the task will remain incomplete
              until unresolved rows have been addressed.
            </div>
          )}
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={attach}
              onChange={(event) => setAttach(event.target.checked)}
            />
            Keep the source spreadsheet as a task attachment
          </label>
          <button
            className="button"
            disabled={busy || !valid.length}
            onClick={() => void commit(false)}
          >
            {busy ? "Importing…" : `Import ${valid.length} valid contacts`}
          </button>
        </div>
      )}
      <p className="hint">
        Importing or completing this task does not send surveys. Monitoring is
        simulated separately in the Bot team view.
      </p>
    </section>
  );
}
