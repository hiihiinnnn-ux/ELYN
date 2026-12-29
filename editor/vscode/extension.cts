import vscode = require("vscode");
import { existsSync } from "node:fs";
import { isAbsolute, join, parse } from "node:path";
import type { SymbolInfo } from "./language.js";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const { check, compile } = await import("../../compiler/index.js");
  const { DiagnosticError } = await import("../../compiler/diagnostics.js");
  const { preview } = await import("../../compiler/preview.js");
  const { buildExecutable, runNative } = await import("../../compiler/hosted.js");
  const { symbols, definition, keywords } = await import("./language.js");
  const { window, workspace, languages, commands } = vscode;
  const problems = languages.createDiagnosticCollection("elyn");
  const output = window.createOutputChannel("ELYN");
  const pending = new Map<string, NodeJS.Timeout>();
  function cancel(doc: vscode.TextDocument): void {
    const key = doc.uri.toString();
    clearTimeout(pending.get(key));
    pending.delete(key);
  }
  function validate(doc: vscode.TextDocument): boolean {
    cancel(doc);
    if (doc.languageId !== "elyn" || doc.isClosed) return false;
    try {
      check(doc.getText(), doc.fileName);
      problems.delete(doc.uri);
      return true;
    } catch (error) {
      if (!(error instanceof DiagnosticError)) throw error;
      const point = doc.positionAt(error.position.offset);
      const span = doc.getWordRangeAtPosition(point) ?? new vscode.Range(point, doc.positionAt(error.position.offset + 1));
      const problem = new vscode.Diagnostic(span, error.detail, vscode.DiagnosticSeverity.Error);
      problem.source = "ELYN";
      problems.set(doc.uri, [problem]);
      return false;
    }
  }
  function locate(doc: vscode.TextDocument, position: vscode.Position): SymbolInfo | undefined {
    const range = doc.getWordRangeAtPosition(position, /[a-zA-Z_]\w*/);
    return range && definition(doc.getText(), doc.offsetAt(range.start));
  }
  const selection = (doc: vscode.TextDocument, symbol: SymbolInfo) =>
    new vscode.Range(doc.positionAt(symbol.offset), doc.positionAt(symbol.offset + symbol.name.length));

  context.subscriptions.push(problems, output,
    { dispose: () => { for (const timer of pending.values()) clearTimeout(timer); pending.clear(); } },
    workspace.onDidOpenTextDocument(validate),
    workspace.onDidChangeTextDocument(({ document }) => {
      if (document.languageId !== "elyn") return;
      cancel(document);
      pending.set(document.uri.toString(), setTimeout(() => validate(document), 160));
    }),
    workspace.onDidCloseTextDocument(doc => { cancel(doc); problems.delete(doc.uri); }),
    languages.registerHoverProvider("elyn", {
      provideHover(doc, pos) {
        const found = locate(doc, pos);
        return found && new vscode.Hover(new vscode.MarkdownString().appendCodeblock(found.detail, "elyn"));
      }
    }),
    languages.registerDefinitionProvider("elyn", {
      provideDefinition(doc, pos) {
        const found = locate(doc, pos);
        return found && new vscode.Location(doc.uri, selection(doc, found));
      }
    }),
    languages.registerDocumentSymbolProvider("elyn", {
      provideDocumentSymbols(doc) {
        return symbols(doc.getText()).filter(s => s.kind === "function").map(s =>
          new vscode.DocumentSymbol(s.name, s.detail, vscode.SymbolKind.Function, selection(doc, s), selection(doc, s)));
      }
    }),
    languages.registerCompletionItemProvider("elyn", {
      provideCompletionItems(doc, pos) {
        const offset = doc.offsetAt(pos);
        const items = symbols(doc.getText()).filter(s => s.start <= offset && offset <= s.end).map(s => {
          const item = new vscode.CompletionItem(s.name, s.kind === "function"
            ? vscode.CompletionItemKind.Function : vscode.CompletionItemKind.Variable);
          item.detail = s.detail;
          return item;
        });
        return items.concat(keywords.map(k => new vscode.CompletionItem(k, vscode.CompletionItemKind.Keyword)));
      }
    }),
    commands.registerCommand("elyn.new", async () => {
      const content = "fn main() -> i32 {\n    println(\"Hello from ELYN!\");\n    return 0;\n}\n";
      return window.showTextDocument(await workspace.openTextDocument({ language: "elyn", content }));
    })
  );
  workspace.textDocuments.forEach(validate);

  function bin(doc: vscode.TextDocument): string | undefined {
    const configured = workspace.getConfiguration("elyn").get<string>("llvmBin");
    if (configured && !isAbsolute(configured)) throw new Error("Set elyn.llvmBin to an absolute folder path.");
    if (configured || process.env.ELYN_LLVM_BIN) return configured || process.env.ELYN_LLVM_BIN;
    const folder = workspace.getWorkspaceFolder(doc.uri);
    if (folder?.uri.scheme !== "file") return undefined;
    const path = join(folder.uri.fsPath, ".tools", process.platform === "win32"
      ? "clang+llvm-21.1.8-x86_64-pc-windows-msvc" : "llvm-21.1.8-linux-x64", "bin");
    return existsSync(path) ? path : undefined;
  }

  for (const action of ["check", "preview", "llvm", "runNative", "build"]) {
    context.subscriptions.push(commands.registerCommand("elyn." + action, async () => {
      const doc = window.activeTextEditor?.document;
      try {
        if (!doc || doc.languageId !== "elyn") throw new Error("Open an .elyn file or use ELYN: New Program.");
        if (!validate(doc)) {
          await commands.executeCommand("workbench.actions.view.problems");
          return;
        }
        if (action === "check") {
          window.setStatusBarMessage("$(check) ELYN checked " + parse(doc.fileName).base, 4000);
          return true;
        }
        const source = doc.getText();
        if (action === "llvm") {
          const content = compile(source, doc.fileName);
          return window.showTextDocument(await workspace.openTextDocument({ content }), vscode.ViewColumn.Beside);
        }
        const native = action !== "preview";
        if (native && !workspace.isTrusted) throw new Error("Native commands require a trusted workspace.");
        if (action === "build") {
          const { dir, name } = parse(doc.fileName);
          const path = name + (process.platform === "win32" ? ".exe" : ".out");
          const target = await window.showSaveDialog({ saveLabel: "Build ELYN executable",
            ...(doc.isUntitled ? {} : { defaultUri: vscode.Uri.file(join(dir, path)) }) });
          if (!target) return;
          if (target.scheme !== "file" || target.fsPath.toLowerCase().endsWith(".elyn"))
            throw new Error("Choose a local executable path outside your .elyn sources.");
          await buildExecutable(compile(source, doc.fileName), target.fsPath, bin(doc));
          void window.showInformationMessage("ELYN built " + target.fsPath);
          return target.fsPath;
        }
        output.clear();
        output.show(true);
        output.appendLine((native ? "Native" : "Preview") + " · " + parse(doc.fileName).base);
        const text = native ? await runNative(compile(source, doc.fileName), bin(doc)) : preview(check(source, doc.fileName));
        output.append(text);
        return text;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        output.appendLine(message);
        output.show(true);
        void window.showErrorMessage("ELYN: " + message);
        return;
      }
    }));
  }
}
