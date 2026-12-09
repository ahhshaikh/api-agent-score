import { AUTHOR_NAME, AUTHOR_URL, SCORING_ESSAY_URL, SOURCE_URL } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-6 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>
          Made by{" "}
          <a
            href={AUTHOR_URL}
            target="_blank"
            rel="noopener"
            className="text-foreground underline underline-offset-4"
          >
            {AUTHOR_NAME}
          </a>
          .
        </p>
        <nav aria-label="About this tool" className="flex flex-wrap gap-x-5 gap-y-1">
          <a
            href={SCORING_ESSAY_URL}
            target="_blank"
            rel="noopener"
            className="hover:text-foreground"
          >
            How the score works
          </a>
          <a href={SOURCE_URL} target="_blank" rel="noopener" className="hover:text-foreground">
            Source on GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
