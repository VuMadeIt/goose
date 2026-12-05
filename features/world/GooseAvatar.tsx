/**
 * A little painted goose portrait standing in for a person (W1). Each name gets its own stable
 * background colour, head tilt and accessory, so people are easy to tell apart without initials.
 */
const BACKS = ["#f2b99a", "#dda7a9", "#b6aecf", "#78a9ad", "#a3b99a", "#e8c97e", "#a9c1d9", "#d9b8a0"];
const ACCENTS = ["#527c8d", "#e5a05e", "#718b70", "#b05f6d", "#7a6aa8", "#3e7176"];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function GooseAvatar({ name, className = "size-10" }: { name: string; className?: string }) {
  const h = hash(name.trim().toLowerCase() || "goose");
  const back = BACKS[h % BACKS.length]!;
  const accent = ACCENTS[(h >>> 4) % ACCENTS.length]!;
  const extra = (h >>> 9) % 5; // 0 none, 1 scarf, 2 flower, 3 beanie, 4 bow
  const flip = (h >>> 13) % 2 === 1;
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className={`${className} shrink-0 rounded-full ring-2 ring-[#fbf6ec]`}>
      <circle cx="20" cy="20" r="20" fill={back} />
      <circle cx="12" cy="10" r="9" fill="#fff" opacity="0.18" />
      <g transform={flip ? "translate(40 0) scale(-1 1)" : undefined}>
        <path d="M 12 40 Q 10 26 17 18 Q 18 9 24 9 Q 29 9 29 15 Q 29 21 24 26 Q 22 31 26 40 Z" fill="#fbf7f0" />
        <path d="M 28 13.5 L 34 15 L 28 17 Z" fill="#e5a05e" />
        <circle cx="25.2" cy="13.6" r="1.3" fill="#34464a" />
        <circle cx="23" cy="17" r="1.6" fill="#f2b99a" opacity="0.55" />
        {extra === 1 && <path d="M 14.5 28 Q 19 31 24.5 28.5 L 24 31.5 Q 19 34 14 31 Z M 17 31 L 15.5 37 L 18.5 36 Z" fill={accent} />}
        {extra === 2 && (
          <g transform="translate(19 9.5)">
            {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-2.2" rx="1.5" ry="2.2" fill="#fff1c9" transform={`rotate(${a})`} />)}
            <circle r="1.3" fill="#e5a05e" />
          </g>
        )}
        {extra === 3 && (
          <>
            <path d="M 18 12 Q 18 4.5 24 4.5 Q 30 4.5 30 12 Z" fill={accent} />
            <rect x="17.4" y="10.6" width="13.2" height="2.6" rx="1.3" fill="#fbf6ec" opacity="0.85" />
            <circle cx="24" cy="4" r="1.8" fill="#fbf6ec" />
          </>
        )}
        {extra === 4 && <path d="M 16 23 L 12.5 20.5 L 12.5 26 Z M 16 23 L 19.5 20.5 L 19.5 26 Z" fill={accent} />}
      </g>
    </svg>
  );
}
