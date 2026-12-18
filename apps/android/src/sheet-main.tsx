import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SaveSheet } from "./sheet";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SaveSheet />
  </StrictMode>,
);
