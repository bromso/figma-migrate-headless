// https://www.figma.com/plugin-docs/manifest/
export default {
  name: "Migrate to Headless",
  id: "1222852692367737510", // keep the existing id until a real one is registered
  api: "1.0.0",
  main: "plugin.js",
  ui: "index.html",
  capabilities: [],
  enableProposedApi: false,
  editorType: ["figma"], // FigJam removed; this plugin needs Figma's components/variables
  documentAccess: "dynamic-page",
};
