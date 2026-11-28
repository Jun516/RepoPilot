import typescriptWasm from 'tree-sitter-wasms/out/tree-sitter-typescript.wasm?url'
import javascriptWasm from 'tree-sitter-wasms/out/tree-sitter-javascript.wasm?url'
import pythonWasm from 'tree-sitter-wasms/out/tree-sitter-python.wasm?url'

export const callGraphWasmUrls = {
  typescript: typescriptWasm,
  javascript: javascriptWasm,
  python: pythonWasm,
}

export {
  adaptBrowserCallGraph,
  analyzeBrowserCallGraph,
  callGraphFingerprint,
  evaluateCallGraphGate,
} from '../../../../packages/callgraph/src/browser'
export { functionNodeId } from '../../../../packages/callgraph/src/index'
