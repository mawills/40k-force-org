import { useEffect, useState } from "react";

// Step 1 placeholder: confirms the SPA boots and can reach the Axum API through
// the Vite proxy. React Flow canvas, nodes, modals, and editing land in later
// steps of docs/PLAN.md.
export default function App() {
  const [health, setHealth] = useState<string>("checking…");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setHealth(d.status ?? "unknown"))
      .catch(() => setHealth("unreachable"));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
      <h1>Space Wolves Force Org</h1>
      <p>
        Backend health: <strong>{health}</strong>
      </p>
    </main>
  );
}
