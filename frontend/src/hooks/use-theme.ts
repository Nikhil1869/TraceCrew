import { useEffect, useState } from "react";

export function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try { return localStorage.getItem("tracecrew-theme") === "light" ? "light" : "dark"; }
    catch { return "dark"; }
  });
  useEffect(() => { document.documentElement.classList.toggle("dark", theme === "dark"); }, [theme]);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("tracecrew-theme", next); } catch { /* storage can be blocked */ }
    setTheme(next);
  };
  return { theme, toggle };
}
