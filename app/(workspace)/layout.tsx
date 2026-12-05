/** Workspace entry point (W1). The shell itself is a client component inside the page. */
export default function WorkspaceLayout({ children }: LayoutProps<"/">) {
  return <div className="flex min-h-dvh flex-1 flex-col">{children}</div>;
}
