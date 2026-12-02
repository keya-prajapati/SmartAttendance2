import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme";

export default function ThemeToggle() {
  const [theme, setTheme] = useTheme();

  return (
    <div className="theme-toggle" role="group" aria-label="Choose color theme">
      <button type="button" className={theme === "light" ? "active" : ""} aria-pressed={theme === "light"} onClick={() => setTheme("light")}>
        <Sun size={15} aria-hidden="true" /> <span>Light</span>
      </button>
      <button type="button" className={theme === "dark" ? "active" : ""} aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>
        <Moon size={15} aria-hidden="true" /> <span>Dark</span>
      </button>
    </div>
  );
}
