import React from "react";
import { createRoot } from "react-dom/client";
import { Brokerage } from "../src/pages/Brokerage";
import "../src/styles.css";

createRoot(document.getElementById("root")!).render(
  <main className="page">
    <p className="brokerage-note">
      İZOLE TEST · Örnek veriler · Sunucu bağlantısı yok
    </p>
    <Brokerage />
  </main>,
);
