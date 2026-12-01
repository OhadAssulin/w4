export function TypingLine({ names }: { names: string[] }) {
  if (names.length === 0) {
    return <p className="mt-[9px] text-center text-[12px] text-muted">End-to-end encrypted · Synced to your devices</p>;
  }
  const label = names.length === 1 ? `${names[0]} is typing` : names.length === 2 ? `${names[0]} and ${names[1]} are typing` : "Several people are typing";
  return (
    <p className="mt-[9px] flex items-center justify-center gap-1.5 text-[12px] text-accent" aria-live="polite">
      <span className="flex gap-0.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="typing-dot h-1 w-1 rounded-full bg-accent" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </span>
      {label}
    </p>
  );
}
