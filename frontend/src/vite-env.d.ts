/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Set (to "1") only for the read-only static build; unset in dev. Gates the
  // data source (baked org.json vs the live API), the content editor route, and
  // the Viewer's layout-editing controls.
  readonly VITE_STATIC?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
