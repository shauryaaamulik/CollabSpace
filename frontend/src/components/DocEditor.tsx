"use client";

import Collaboration from "@tiptap/extension-collaboration";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect } from "react";
import type * as Y from "yjs";

type Props = { doc: Y.Doc; canWrite: boolean; onEditor: (e: Editor | null) => void };

const tools: [string, string, (e: Editor) => void, (e: Editor) => boolean][] = [
  ["B", "Bold", (e) => e.chain().focus().toggleBold().run(), (e) => e.isActive("bold")],
  ["I", "Italic", (e) => e.chain().focus().toggleItalic().run(), (e) => e.isActive("italic")],
  ["H1", "Heading 1", (e) => e.chain().focus().toggleHeading({ level: 1 }).run(), (e) => e.isActive("heading", { level: 1 })],
  ["H2", "Heading 2", (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), (e) => e.isActive("heading", { level: 2 })],
  ["• List", "Bulleted list", (e) => e.chain().focus().toggleBulletList().run(), (e) => e.isActive("bulletList")],
  ["1. List", "Numbered list", (e) => e.chain().focus().toggleOrderedList().run(), (e) => e.isActive("orderedList")],
  ["Code", "Code block", (e) => e.chain().focus().toggleCodeBlock().run(), (e) => e.isActive("codeBlock")],
];

export default function DocEditor({ doc, canWrite, onEditor }: Props) {
  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ undoRedo: false }), Collaboration.configure({ document: doc })],
      editable: canWrite,
      immediatelyRender: false,
    },
    [doc, canWrite],
  );
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? tools.map(([, , , isActive]) => isActive(e)) : []),
  });

  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor, onEditor]);

  if (!editor) return null;
  return (
    <div>
      {canWrite && (
        <div className="row toolbar">
          {tools.map(([label, name, run], i) => (
            <button key={label} title={name} aria-pressed={active?.[i]} onClick={() => run(editor)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <EditorContent editor={editor} className="page" />
    </div>
  );
}
