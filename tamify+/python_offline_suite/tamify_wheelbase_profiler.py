import time
from dataclasses import dataclass, field
from typing import List


@dataclass
class PageRecoveryEvent:
    slow_page_idx: int
    stall_duration_ms: float
    recovery_ms: float          # N_rec: time until next page finishes after slow page clears
    exceeded_budget: bool


@dataclass
class TamifyPipelineProfiler:
    slow_page_threshold_ms: float = 450.0   # "Bump" threshold (e.g., dense table/skewed scan)
    max_recovery_budget_ms: float = 120.0   # N_rec budget (skid buffer should absorb refill)
    _in_stall: bool = False
    _last_stall_duration_ms: float = 0.0
    _last_slow_page: int = -1
    _total_work_ms: float = 0.0
    _total_recovery_penalty_ms: float = 0.0
    events: List[PageRecoveryEvent] = field(default_factory=list)

    def record_page(self, page_idx: int, stage_latency_ms: float, queue_wait_ms: float):
        """
        Call after each page finishes OCR + Tau-Marutham formatting.
        queue_wait_ms: idle wait time the OCR worker spent waiting for the next page tensor.
        """
        self._total_work_ms += stage_latency_ms

        if self._in_stall:
            # First normal page after a heavy bump: queue_wait_ms measures the "refill" bubble
            recovery_ms = queue_wait_ms
            self._total_recovery_penalty_ms += recovery_ms
            self.events.append(
                PageRecoveryEvent(
                    slow_page_idx=self._last_slow_page,
                    stall_duration_ms=self._last_stall_duration_ms,
                    recovery_ms=recovery_ms,
                    exceeded_budget=recovery_ms > self.max_recovery_budget_ms,
                )
            )
            self._in_stall = False

        if stage_latency_ms > self.slow_page_threshold_ms:
            self._in_stall = True
            self._last_stall_duration_ms = stage_latency_ms
            self._last_slow_page = page_idx

    def summary(self) -> dict:
        total_time = self._total_work_ms + self._total_recovery_penalty_ms
        eta_pct = (100.0 * self._total_work_ms / total_time) if total_time > 0 else 100.0
        worst_rec = max((e.recovery_ms for e in self.events), default=0.0)
        return {
            "efficiency_eta_pct": round(eta_pct, 2),
            "worst_recovery_ms": round(worst_rec, 2),
            "stall_events": len(self.events),
            "budget_violations": sum(1 for e in self.events if e.exceeded_budget),
        }