import Link from "next/link";

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <svg viewBox="0 0 24 24" className="size-6 text-brand" fill="none" aria-hidden="true">
        <path
          d="M8 7h8a5 5 0 0 1 0 10h-3M16 17H8A5 5 0 0 1 8 7h3"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      LendLoop
    </Link>
  );
}
