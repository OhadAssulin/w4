import { Check, MessageCircle } from "lucide-react";

export function HeroHeading() {
  return (
    <h1 className="text-[66px] leading-[80px] font-bold max-[700px]:text-[48px] max-[700px]:leading-[56px] tracking-[-0.058em] text-[#302c3c]">
      Your people.
      <br />
      Your agents.
      <br />
      <span className="font-serif text-[76px] font-normal italic max-[700px]:text-[56px] tracking-[-0.035em] text-[#ab89ad]">One place.</span>
    </h1>
  );
}

const POINTS = ["Your own external agent", "Persistent shared applications", "Explicit, conversation-scoped access"];

export function HeroCard() {
  return (
    <div className="relative h-[450px] w-[503px]">
      <div
        className="absolute inset-0 rounded-[150px_150px_36px_36px] opacity-90"
        style={{ background: "linear-gradient(160deg, #f4e7ec 0%, #f6ece8 45%, #ece8f3 100%)" }}
      />
      <div className="absolute top-[91px] left-[35px] w-[433px] rounded-[22px] bg-white/85 px-8 pt-8 pb-9 shadow-[0_18px_50px_-30px_rgba(90,60,110,0.35)] backdrop-blur-sm">
        <MessageCircle size={24} strokeWidth={1.7} className="text-[#ae92b1]" />
        <h2 className="mt-6 text-[23px] font-semibold tracking-[-0.03em] text-[#302c3c]">Start with a real conversation.</h2>
        <p className="mt-6 text-[14px] leading-[23px] text-[#918695]">
          People and agents share the same activity. Apps keep their state with the conversation.
        </p>
        <ul className="mt-4 space-y-3.5">
          {POINTS.map((p) => (
            <li key={p} className="flex items-center gap-3 text-[12px] text-[#8d8494]">
              <Check size={14} className="text-[#96889c]" />
              {p}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
