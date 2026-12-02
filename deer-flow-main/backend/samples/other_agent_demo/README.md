# LuminaMem portability demo (other-agent integration)

`backends/luminamem/` is a **self-contained, portable** memory backend. It has
exactly **one** `from luminaai` line -- the ABC contract
(`from luminaai.agents.memory.manager import MemoryManager` in `lumina_mem.py`).
Everything else is relative imports within the folder. So another agent can
adopt LuminaMem in three steps, with **zero lumina-ai code**.

## Three steps

1. **Vendor the host contract** -- copy `agents/memory/manager.py` (the `MemoryManager`
   ABC + `get_memory_manager()` factory + `_scan_backends()`) into your agent's
   tree. It is small and host-neutral (9 abstract methods + a drop-in factory).
   (A minimal ABC is enough if you instantiate `LuminaMem` directly.)

2. **Drop the backend** -- copy the `backends/luminamem/` folder into your agent's
   `backends/`. Change exactly **one line** in `lumina_mem.py`:
   ```python
   # from
   from luminaai.agents.memory.manager import MemoryManager
   # to (your agent's vendored contract)
   from <your_agent>.memory.manager import MemoryManager
   ```
   Nothing else in the folder needs editing (all other imports are relative).

3. **Configure** -- drop a `luminamem_manager.yaml` (see below) and call
   `get_memory_manager()` (or construct `LuminaMem(backend_config=...)` directly).

LuminaMem runs with **zero `backend_config`** (defaults: storage at
`$LUMINAMEM_DATA_DIR` / `~/.luminamem/`, no LLM so non-LLM ops work; set `model` to
enable memory extraction). See `luminamem_manager.yaml`.

## Proof

`tests/test_luminamem_self_contained.py::test_portability_vendor_to_other_agent`
copies `backends/luminamem/` into a temp package, repoints the one ABC import to
a minimal vendored `manager.py`, imports it, and runs an `import_memory` ->
`get_context` round-trip -- with **zero lumina-ai dependency at runtime**.

## Sample config

`luminamem_manager.yaml`:
```yaml
manager_class: luminamem
backend_config:
  storage_path: ~/.myagent/memory      # empty = $LUMINAMEM_DATA_DIR / ~/.luminamem/
  model:                               # memory-update LLM (empty = no LLM)
    provider: openai                   # any langchain init_chat_model provider
    model: gpt-4o-mini
    api_key: ${OPENAI_API_KEY}
    base_url: https://api.openai.com/v1
  debounce_seconds: 30
  max_facts: 100
  # callbacks / should_keep_hidden_message: programmatic (cannot come from
  # YAML); the host factory injects them via from_config. Set programmatically
  # only if overriding the host defaults.
```
