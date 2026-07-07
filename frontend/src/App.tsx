import { BrowserRouter, Routes, Route } from "react-router-dom";
import Viewer from "./Viewer";
import Editor from "./Editor";

// The read-only static build has no backend, so the content editor is dropped.
const STATIC = import.meta.env.VITE_STATIC;
// BASE_URL is the deploy subpath ("/space-wolves-force-org/" on GitHub Pages,
// "/" in dev). React Router wants a basename without a trailing slash.
const basename = import.meta.env.BASE_URL.replace(/\/$/, "") || "/";

export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route path="/" element={<Viewer />} />
        {!STATIC && <Route path="/edit" element={<Editor />} />}
      </Routes>
    </BrowserRouter>
  );
}
