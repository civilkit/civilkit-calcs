import * as monaco from 'monaco-editor';
import {
    isOperatorTriggerChar,
    isInsideStringOrComment,
    findOperatorReplacement,
} from 'calcpad-frontend/text/operators';

/** Is the line inside a `#python` or `#matlab` block (an opener above it with no `#end` between)? */
function insideCodeBlock(model: monaco.editor.ITextModel, lineNumber: number): boolean {
    for (let n = lineNumber - 1; n >= 1; n--) {
        const t = model.getLineContent(n);
        if (/^\s*#end\s+(python|matlab)\s*$/i.test(t)) return false;
        if (/^\s*#(python|matlab)\s*$/i.test(t)) return true;
    }
    return false;
}

/**
 * Replace C-style operator sequences with Unicode equivalents:
 * `==` → `≡`, `!=` → `≠`, `>=` → `≥`, `<=` → `≤`, `&&` → `∧`, `||` → `∨`, etc.
 */
export function attachOperatorReplacer(
    editor: monaco.editor.IStandaloneCodeEditor,
): monaco.IDisposable {
    let suppress = false;

    return editor.onDidChangeModelContent(e => {
        if (suppress) return;
        if (e.changes.length !== 1) return;

        const change = e.changes[0];
        if (change.text.length !== 1) return;
        if (!isOperatorTriggerChar(change.text)) return;

        const model = editor.getModel();
        if (!model) return;

        const lineNumber = change.range.startLineNumber;
        const lineText = model.getLineContent(lineNumber);
        const insertCol = change.range.startColumn; // 1-based

        if (isInsideStringOrComment(lineText, insertCol - 1)) return;
        // The code of a #python or #matlab block is not Calcpad: `==`, `!=` and `&&` stay as typed.
        if (insideCodeBlock(model, lineNumber)) return;

        const replacement = findOperatorReplacement(lineText, insertCol);
        if (!replacement) return;

        suppress = true;
        try {
            editor.executeEdits('calcpad-operator-replace', [{
                range: new monaco.Range(
                    lineNumber, replacement.startPos + 1,
                    lineNumber, replacement.endPos + 1,
                ),
                text: replacement.replacement,
                forceMoveMarkers: true,
            }]);
        } finally {
            suppress = false;
        }
    });
}
