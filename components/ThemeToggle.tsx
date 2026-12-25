"use client";

// The theme lives on <html data-theme>, set before first paint by the script in app/layout.tsx.
// Both labels are rendered and CSS shows the right one, so server and client HTML always match.
export function ThemeToggle({ className = "" }: { className?: string }) {
  function flip() {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  }
  return (
    <button type="button" onClick={flip} aria-label="Switch between light and dark theme" className={className}>
      <span className="theme-to-light">☀ Light mode</span>
      <span className="theme-to-dark">☾ Dark mode</span>
    </button>
  );
}
