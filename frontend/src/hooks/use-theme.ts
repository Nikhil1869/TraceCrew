import { useState } from "react";

export function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"));
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try { localStorage.setItem("tracecrew-theme", next); } catch { /* storage can be blocked */ }
    setTheme(next);
  };
  return { theme, toggle };
}
