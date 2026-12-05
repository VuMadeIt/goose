/**
 * The goose portrait standing in for a person (W1). The goose is always the same; each name gets
 * its own stable background colour so people are easy to tell apart without initials.
 */
const BACKS = ["#a9c1d9", "#f2b99a", "#dda7a9", "#b6aecf", "#78a9ad", "#a3b99a", "#e8c97e", "#e5a05e", "#527c8d", "#c98a8c"];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function GooseAvatar({ name, className = "size-10" }: { name: string; className?: string }) {
  const back = BACKS[hash(name.trim().toLowerCase() || "goose") % BACKS.length]!;
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className={`${className} shrink-0 rounded-full ring-2 ring-[#fbf6ec]`}>
      <circle cx="20" cy="20" r="20" fill={back} />
      <path d="M 12 40 Q 10 26 17 18 Q 18 9 24 9 Q 29 9 29 15 Q 29 21 24 26 Q 22 31 26 40 Z" fill="#fbf7f0" />
      <path d="M 28 13.5 L 34 15 L 28 17 Z" fill="#e5a05e" />
      <circle cx="25.2" cy="13.6" r="1.3" fill="#34464a" />
      <path d="M 14 34 Q 17 30 22 31" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
