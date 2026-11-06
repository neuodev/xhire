/**
 * The technical interview's editors, both CodeMirror: the candidate's code and the repository's
 * files. Only ever imported with import(), so they come as a chunk of their own, fetched apart from
 * the page while it says "Loading the editor…" (technical.tsx), rather than holding up the page.
 */

export { CodeEditor } from "@/components/call/code";
export { RepositoryViewer } from "@/components/call/repository/viewer";
