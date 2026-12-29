import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

import "./index.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("Service worker registration failed.", error);
    });
  }, { once: true });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <React.Suspense
      fallback={(
        <main aria-live="polite" className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
          <div className="rounded-2xl bg-white px-8 py-7 text-center shadow-lg">
            <div aria-hidden="true" className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-green-100 border-t-green-600" />
            <p className="font-medium text-slate-700">Loading your Vitals &amp; Vitality experience…</p>
          </div>
        </main>
      )}
    >
      <App />
    </React.Suspense>
  </React.StrictMode>
);