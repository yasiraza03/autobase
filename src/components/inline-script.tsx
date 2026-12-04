"use client";

/**
 * An inline <script> that runs during HTML parsing on full page loads, and is
 * inert (text/plain) when React renders it on the client, which avoids
 * React's dev warning about rendering script tags.
 */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
