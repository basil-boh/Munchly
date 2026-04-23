export function LegalDraftNotice() {
  return (
    <aside
      className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
      role="note"
    >
      <p className="font-semibold">Draft — not legal advice</p>
      <p className="mt-1 text-amber-900/90">
        Munchly will replace this page with counsel-reviewed text before relying on it for
        launch. Do not treat this as binding legal documentation.
      </p>
    </aside>
  );
}
