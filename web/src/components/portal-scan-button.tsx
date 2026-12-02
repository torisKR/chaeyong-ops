"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { usePipeline } from "@/components/pipeline/pipeline-provider";

export function PortalScanButton() {
  const router = useRouter(),
    { refetch } = usePipeline();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const running = useRef(false);
  async function refresh() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setMessage("설정된 채용 포털에서 공고를 수집하고 있습니다.");
    try {
      const r = await fetch("/api/portal-scan", { method: "POST" }),
        j = await r.json();
      if (!r.ok) throw Error(j.error || "공고 수집 실패");
      setMessage(
        `${j.scanned}개 검색에서 공고 ${j.found}건 확인 · 새 공고 ${j.added}건 추가${j.partial ? " · 일부 검색 실패" : ""}`,
      );
      if (j.partial)
        setError(
          j.errors
            .map(
              (e: { company: string; error: string }) =>
                `${e.company}: ${e.error}`,
            )
            .join(" / "),
        );
      refetch();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "공고를 수집하지 못했습니다.");
      setMessage("");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={refresh}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-brand/40 bg-brand-soft px-5 py-2.5 text-sm font-medium text-brand disabled:opacity-60"
      >
        <RefreshCw
          className={`size-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`}
        />
        {busy ? "공고 수집 중…" : "포털 공고 새로고침"}
      </button>
      <p
        role="status"
        aria-live="polite"
        className="max-w-md text-xs text-muted"
      >
        {message ||
          "등록된 포털과 검색 조건으로 공고함을 갱신합니다. AI 호출 없음."}
      </p>
      {error && (
        <p
          role="alert"
          className="max-w-md break-words text-xs text-red-600 dark:text-red-300"
        >
          {error}
        </p>
      )}
    </div>
  );
}
