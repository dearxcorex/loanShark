import { useEffect, useState } from "react";
import { api } from "./api";

type Health = { state: "loading" } | { state: "ok" } | { state: "error"; message: string };

export function App() {
  const [health, setHealth] = useState<Health>({ state: "loading" });

  useEffect(() => {
    api.health.get().then(({ data, error }) => {
      if (data?.status === "ok" && data.db === "ok") setHealth({ state: "ok" });
      else setHealth({ state: "error", message: error ? String(error.status) : "unexpected response" });
    });
  }, []);

  return (
    <main>
      <h1>LoanShark</h1>
      {health.state === "loading" && <p>กำลังตรวจสอบ…</p>}
      {health.state === "ok" && <p>API OK</p>}
      {health.state === "error" && <p>API error: {health.message}</p>}
    </main>
  );
}
