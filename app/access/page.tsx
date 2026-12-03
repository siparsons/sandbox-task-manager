import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessCookieName,
  hasPreviewAccess,
  previewAccess,
} from "@/server/preview-access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Private preview – Health Protection Workspace",
};

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const config = previewAccess();
  if (hasPreviewAccess((await cookies()).get(accessCookieName)?.value, config))
    redirect("/");
  const { error } = await searchParams;
  const message =
    error === "rate"
      ? "Too many attempts. Wait a minute, then try again."
      : error === "password"
        ? "Enter the correct preview password."
        : "";
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="service-header">
        <Link href="/" className="service-brand">
          <span className="brand-mark">HP</span>
          <span>
            Health Protection
            <span className="service-brand__sub">Workspace</span>
          </span>
        </Link>
      </header>
      <main id="main-content" className="preview-access">
        <span className="govuk-caption-l">Health Protection Workspace</span>
        <h1 className="govuk-heading-l">Private preview</h1>
        {config.mode === "unavailable" ? (
          <p className="govuk-body">
            The preview is temporarily unavailable. Please try again later.
          </p>
        ) : (
          <>
            <p className="govuk-body">
              Enter the password shared with your team to open the
              demonstration.
            </p>
            {message && (
              <div
                className="govuk-error-summary"
                role="alert"
                aria-labelledby="access-error-title"
              >
                <h2
                  id="access-error-title"
                  className="govuk-error-summary__title"
                >
                  There is a problem
                </h2>
                <div className="govuk-error-summary__body">
                  <ul className="govuk-list govuk-error-summary__list">
                    <li>
                      <a href="#password">{message}</a>
                    </li>
                  </ul>
                </div>
              </div>
            )}
            <form action="/api/access" method="post">
              <div
                className={`govuk-form-group${message ? " govuk-form-group--error" : ""}`}
              >
                <label
                  className="govuk-label govuk-label--s"
                  htmlFor="password"
                >
                  Preview password
                </label>
                <div id="password-hint" className="govuk-hint">
                  Ask the person who shared the link if you do not have the
                  password.
                </div>
                {message && (
                  <p id="password-error" className="govuk-error-message">
                    <span className="govuk-visually-hidden">Error: </span>
                    {message}
                  </p>
                )}
                <input
                  className={`govuk-input${message ? " govuk-input--error" : ""}`}
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={256}
                  aria-describedby={`password-hint${message ? " password-error" : ""}`}
                  aria-invalid={message ? true : undefined}
                />
              </div>
              <button className="govuk-button" type="submit">
                Open preview
              </button>
            </form>
          </>
        )}
      </main>
    </>
  );
}
