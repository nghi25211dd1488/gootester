// Kick off /api/app/boot immediately at script evaluation time (matches Worker Link preload header)
import "./lib/boot";

import React from "react";
import ReactDOM from "react-dom/client";
import { ConsoleApp } from "./ConsoleApp";

const rootEl = document.getElementById("root");
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <ConsoleApp />
    </React.StrictMode>
  );
}
