// Runs in a real VS Code extension host with an isolated temporary profile.
const vscode = require("vscode");
const assert = require("node:assert/strict");
const { writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const command = vscode.commands.executeCommand;
const sleep = ms => new Promise(done => setTimeout(done, ms));

async function waitFor(test) {
  for (let i = 0; i < 100; i++) {
    if (test()) return;
    await sleep(50);
  }
  assert.fail("diagnostic state did not update");
}

exports.run = async function () {
  const extension = vscode.extensions.getExtension("ali-raed.elyn-language");
  assert.ok(extension, "ELYN extension was not loaded");
  const sample = await vscode.workspace.openTextDocument(resolve(__dirname, "../../examples/welcome.elyn"));
  assert.equal(sample.languageId, "elyn");
  await vscode.window.showTextDocument(sample);
  await extension.activate();
  assert.equal(await command("elyn.check"), true);
  const output = await command("elyn.preview");
  assert.equal(output, "Hello from ELYN!\nThe answer is\n42\n");
  const at = sample.positionAt(sample.getText().indexOf("sum(6)") + 1);
  const defs = await command("vscode.executeDefinitionProvider", sample.uri, at);
  assert.equal(defs[0].range.start.line, 8);
  const hovers = await command("vscode.executeHoverProvider", sample.uri, at);
  assert.match(hovers[0]?.contents[0]?.value ?? "", /sum\(limit: i32\)/);
  const completions = await command("vscode.executeCompletionItemProvider", sample.uri, at);
  assert.ok(completions.items.some(item => item.label === "sum"));
  const outline = await command("vscode.executeDocumentSymbolProvider", sample.uri);
  assert.deepEqual(outline.map(s => s.name), ["main", "sum"]);
  const scratch = await vscode.workspace.openTextDocument({ language: "elyn", content: "fn main() -> i32 { return missing; }" });
  const editor = await vscode.window.showTextDocument(scratch);
  const errors = () => vscode.languages.getDiagnostics(scratch.uri).filter(d => d.source === "ELYN");
  await waitFor(() => errors().length === 1);
  assert.match(errors()[0].message, /unknown local/);
  assert.equal(scratch.getText(errors()[0].range), "missing");
  await editor.edit(edit => edit.replace(errors()[0].range, "21 * 2"));
  await waitFor(() => errors().length === 0);
  assert.equal(await command("elyn.preview"), "42\n");
  await command("elyn.llvm");
  assert.match(vscode.window.activeTextEditor.document.getText(), /mul i32 21, 2/);
  await command("elyn.new");
  assert.equal(vscode.window.activeTextEditor.document.languageId, "elyn");
  assert.equal(await command("elyn.preview"), "Hello from ELYN!\n");
  writeFileSync(process.env.ELYN_EDITOR_REPORT, "VS Code " + vscode.version +
    ": association, diagnostics, unsaved fixes, hover, completions, F12, outline, LLVM, new file and preview passed.\n" + output);
};
