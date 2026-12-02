/**
 * About LuminaAI markdown content. Inlined to avoid raw-loader dependency
 * (Turbopack cannot resolve raw-loader for .md imports).
 */
import { BRAND } from "@/config/brand";
import { APP_VERSION } from "@/version";

export const aboutMarkdown = `# ${BRAND.name} ${APP_VERSION}

${BRAND.name} (${BRAND.tagline}) is an autonomous **super agent harness** that orchestrates **sub-agents**, **memory**, and **sandboxes** to research, code, and execute complex multi-step workflows.

---

## Core Capabilities

* **Skills & Tools**: Extensible modular skill library with progressive loading.
* **Sub-Agents**: Parallel and sequential delegation across isolated agent contexts.
* **Sandbox & File System**: Safely execute commands and manipulate files in isolated environments.
* **Context Engineering**: Automated context summarization and workspace artifact management.
* **Long-Term Memory**: Persistent user profile, preferences, and conversation continuity.

---

## License

${BRAND.name} is distributed under the **MIT License**.
`;
