import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { CatalogPage } from "./pages/Catalog/CatalogPage";
import { ServiceViewPage } from "./pages/ServiceView/ServiceViewPage";
import { ArchitecturePage } from "./pages/Architecture/ArchitecturePage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ArchitecturePage />} />
        <Route path="/services" element={<CatalogPage />} />
        <Route path="/service/:serviceId" element={<ServiceViewPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
