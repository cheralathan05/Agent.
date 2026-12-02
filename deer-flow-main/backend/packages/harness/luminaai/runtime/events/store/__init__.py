from luminaai.runtime.events.store.base import RunEventStore, RunEventStoreNotCommittedError
from luminaai.runtime.events.store.memory import MemoryRunEventStore


def make_run_event_store(config=None) -> RunEventStore:
    """Create a RunEventStore based on run_events.backend configuration."""
    if config is None or config.backend == "memory":
        return MemoryRunEventStore()
    if config.backend == "db":
        from luminaai.persistence.engine import get_session_factory

        sf = get_session_factory()
        if sf is None:
            if getattr(config, "producer_fencing", "off") == "strict":
                raise RuntimeError("Strict producer fencing requires a persistent PostgreSQL RunStore")
            # database.backend=memory but run_events.backend=db -> fallback
            return MemoryRunEventStore()
        from luminaai.runtime.events.store.db import DbRunEventStore

        return DbRunEventStore(sf, max_trace_content=config.max_trace_content, producer_fencing=getattr(config, "producer_fencing", "off"), producer_cutover_id=getattr(config, "producer_cutover_id", None))
    if config.backend == "jsonl":
        from luminaai.runtime.events.store.jsonl import JsonlRunEventStore

        return JsonlRunEventStore()
    raise ValueError(f"Unknown run_events backend: {config.backend!r}")


__all__ = ["MemoryRunEventStore", "RunEventStore", "RunEventStoreNotCommittedError", "make_run_event_store"]
