export function LastUpdated({ isoDate, label }: { isoDate: string; label?: string }) {
  const formatted = new Date(isoDate).toLocaleDateString("en-SG", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return (
    <p className="text-xs text-muted-foreground">
      {label ?? "Last updated"}: {formatted}
    </p>
  );
}
