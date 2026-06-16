import { BrowserRouter, Routes, Route } from "react-router-dom";
import Viewer from "./Viewer";
import Editor from "./Editor";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Viewer />} />
        <Route path="/edit" element={<Editor />} />
      </Routes>
    </BrowserRouter>
  );
}
