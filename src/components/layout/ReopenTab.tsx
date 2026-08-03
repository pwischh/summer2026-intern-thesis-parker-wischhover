"use client";

interface Props {
  companyName: string;
  onReopen: () => void;
}

export default function ReopenTab({ companyName, onReopen }: Props) {
  return (
    <button
      onClick={onReopen}
      aria-label={`Reopen ${companyName} panel`}
      className="absolute top-[84px] right-0 bg-white border border-rim-faint rounded-[0_12px_12px_0] shadow-reopen-tab px-3 py-5 cursor-pointer text-md font-semibold text-ink tracking-[0.04em] z-[25]"
      style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
    >
      {companyName}
    </button>
  );
}
