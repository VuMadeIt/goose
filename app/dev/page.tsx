export default function DevIndex() {
  return (
    <div className="max-w-xl space-y-2 text-sm">
      <p>Each lane has a dev route that runs entirely on <code>shared/fixtures</code>. No database, keys or network needed.</p>
      <p>Owners replace the placeholder UI on their route as they build.</p>
    </div>
  );
}
