/** Give the animated raster its own compositor layer so it can repaint independently of the SVG art. */
export function ScenePlate({ src, viewBox }: { src: string; viewBox: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 size-full transform-gpu select-none"
    >
      <image href={src} width="1600" height="900" preserveAspectRatio="none" />
    </svg>
  );
}
