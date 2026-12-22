"use client";

import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { CharacterCount } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, CheckSquare, Code, Download, Highlighter, ImageIcon, Italic,
  Link as LinkIcon, List, ListOrdered, Minus, Printer, Quote, Redo2, RemoveFormatting, Search, Strikethrough,
  Subscript as SubIcon, Superscript as SuperIcon, Table as TableIcon, Underline as UnderlineIcon, Undo2,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { safeColor } from "@/lib/presence";
import { useDialog } from "./Dialog";

type Props = { doc: Y.Doc; awareness: Awareness; canWrite: boolean; title: string; onEditor: (e: Editor | null) => void };

const FONTS = ["Default", "Arial", "Georgia", "Times New Roman", "Courier New", "Verdana", "Trebuchet MS"];
const SIZES = ["10", "12", "14", "16", "18", "24", "32", "48"];

function Btn({ label, on, active, children, disabled }: { label: string; on: () => void; active?: boolean; children: ReactNode; disabled?: boolean }) {
  return (
    <button className="tool" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={on}>
      {children}
    </button>
  );
}

/** Safe external URL, or null. */
const safeUrl = (v: string) => {
  try {
    const u = new URL(/^[a-z]+:/i.test(v) ? v : `https://${v}`);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

function replaceAll(editor: Editor, find: string, repl: string) {
  const { tr } = editor.state;
  const hits: [number, number][] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const lower = node.text.toLowerCase();
    for (let i = lower.indexOf(find.toLowerCase()); i >= 0; i = lower.indexOf(find.toLowerCase(), i + find.length))
      hits.push([pos + i, pos + i + find.length]);
  });
  hits.reverse().forEach(([from, to]) => (repl ? tr.insertText(repl, from, to) : tr.delete(from, to)));
  editor.view.dispatch(tr);
  return hits.length;
}

export default function DocEditor({ doc, awareness, canWrite, title, onEditor }: Props) {
  const dialog = useDialog();
  const [message, setMessage] = useState("");
  const extensions = useMemo(
    () => [
      StarterKit.configure({ undoRedo: false, link: { openOnClick: false } }),
      Collaboration.configure({ document: doc }),
      CollaborationCaret.configure({
        provider: { awareness },
        user: awareness.getLocalState()?.user,
        render: (user) => {
          const caret = document.createElement("span");
          const color = safeColor(user.color);
          caret.className = "caret";
          caret.style.borderColor = color;
          const label = document.createElement("div");
          label.className = "caret-label";
          label.style.background = color;
          label.textContent = String(user.name ?? "").toLowerCase();
          caret.append(label);
          return caret;
        },
      }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Subscript,
      Superscript,
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit,
      Image,
      CharacterCount,
    ],
    [doc, awareness],
  );
  const editor = useEditor({ extensions, editable: canWrite, immediatelyRender: false }, [extensions, canWrite]);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e && {
        bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"),
        sub: e.isActive("subscript"), sup: e.isActive("superscript"), code: e.isActive("codeBlock"), quote: e.isActive("blockquote"),
        bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), task: e.isActive("taskList"), link: e.isActive("link"),
        left: e.isActive({ textAlign: "left" }), center: e.isActive({ textAlign: "center" }), right: e.isActive({ textAlign: "right" }),
        justify: e.isActive({ textAlign: "justify" }), inTable: e.isActive("table"),
        block: e.isActive("heading", { level: 1 }) ? "1" : e.isActive("heading", { level: 2 }) ? "2" : e.isActive("heading", { level: 3 }) ? "3" : "p",
        font: (e.getAttributes("textStyle").fontFamily as string | undefined) ?? "Default",
        size: String(e.getAttributes("textStyle").fontSize ?? "").replace("px", ""),
        color: safeColor(e.getAttributes("textStyle").color, "#111827"),
        words: e.storage.characterCount?.words() ?? 0,
        chars: e.storage.characterCount?.characters() ?? 0,
        canUndo: e.can().undo?.() ?? false,
      },
  });

  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor, onEditor]);

  if (!editor) return null;
  const c = () => editor.chain().focus();

  const link = async () => {
    const url = await dialog.ask({ title: "Add link", label: "Web address", initial: editor.getAttributes("link").href ?? "https://", confirm: "Apply" });
    if (url === null) return;
    const href = url ? safeUrl(url) : "";
    if (href === null) return setMessage("That is not a valid web address.");
    if (href) c().extendMarkRange("link").setLink({ href }).run();
    else c().unsetLink().run();
  };
  const image = async () => {
    const url = await dialog.ask({ title: "Insert image", label: "Image address (https://…)", initial: "https://", confirm: "Insert" });
    const src = url && safeUrl(url);
    if (src?.startsWith("http")) c().setImage({ src }).run();
    else if (url) setMessage("Enter a web address for the image.");
  };
  const find = async () => {
    const text = await dialog.ask({ title: "Find and replace", label: "Find", confirm: "Next" });
    if (!text) return;
    const repl = await dialog.ask({ title: `Replace "${text}" with`, label: "Replace with (blank deletes)", confirm: "Replace all" });
    if (repl === null) return;
    setMessage(`${replaceAll(editor, text, repl)} replaced.`);
  };
  const exportFile = (kind: "html" | "doc") => {
    const body = `<!doctype html><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title>${editor.getHTML()}`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: kind === "doc" ? "application/msword" : "text/html" }));
    a.download = `${title}.${kind === "doc" ? "doc" : "html"}`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="editor">
      {canWrite && s && (
        <div className="toolbar ribbon">
          <Btn label="Undo" on={() => c().undo().run()}><Undo2 size={16} /></Btn>
          <Btn label="Redo" on={() => c().redo().run()}><Redo2 size={16} /></Btn>
          <span className="divider" />
          <select aria-label="Style" value={s.block} onChange={(e) => (e.target.value === "p" ? c().setParagraph().run() : c().setHeading({ level: Number(e.target.value) as 1 | 2 | 3 }).run())}>
            <option value="p">Normal</option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option>
          </select>
          <select aria-label="Font" value={s.font} onChange={(e) => (e.target.value === "Default" ? c().unsetFontFamily().run() : c().setFontFamily(e.target.value).run())}>
            {FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
          <select aria-label="Font size" value={SIZES.includes(s.size) ? s.size : ""} onChange={(e) => (e.target.value ? c().setFontSize(`${e.target.value}px`).run() : c().unsetFontSize().run())}>
            <option value="">Size</option>{SIZES.map((z) => <option key={z}>{z}</option>)}
          </select>
          <span className="divider" />
          <Btn label="Bold" active={s.bold} on={() => c().toggleBold().run()}><Bold size={16} /></Btn>
          <Btn label="Italic" active={s.italic} on={() => c().toggleItalic().run()}><Italic size={16} /></Btn>
          <Btn label="Underline" active={s.underline} on={() => c().toggleUnderline().run()}><UnderlineIcon size={16} /></Btn>
          <Btn label="Strikethrough" active={s.strike} on={() => c().toggleStrike().run()}><Strikethrough size={16} /></Btn>
          <Btn label="Subscript" active={s.sub} on={() => c().toggleSubscript().run()}><SubIcon size={16} /></Btn>
          <Btn label="Superscript" active={s.sup} on={() => c().toggleSuperscript().run()}><SuperIcon size={16} /></Btn>
          <label className="tool" title="Text colour"><span className="colorbar" style={{ borderColor: s.color }}>A</span>
            <input type="color" aria-label="Text colour" value={s.color} onChange={(e) => c().setColor(e.target.value).run()} /></label>
          <label className="tool" title="Highlight colour"><Highlighter size={16} />
            <input type="color" aria-label="Highlight colour" defaultValue="#fde047" onChange={(e) => c().setHighlight({ color: e.target.value }).run()} /></label>
          <Btn label="Clear formatting" on={() => c().unsetAllMarks().clearNodes().run()}><RemoveFormatting size={16} /></Btn>
          <span className="divider" />
          <Btn label="Align left" active={s.left} on={() => c().setTextAlign("left").run()}><AlignLeft size={16} /></Btn>
          <Btn label="Align centre" active={s.center} on={() => c().setTextAlign("center").run()}><AlignCenter size={16} /></Btn>
          <Btn label="Align right" active={s.right} on={() => c().setTextAlign("right").run()}><AlignRight size={16} /></Btn>
          <Btn label="Justify" active={s.justify} on={() => c().setTextAlign("justify").run()}><AlignJustify size={16} /></Btn>
          <span className="divider" />
          <Btn label="Bulleted list" active={s.bullet} on={() => c().toggleBulletList().run()}><List size={16} /></Btn>
          <Btn label="Numbered list" active={s.ordered} on={() => c().toggleOrderedList().run()}><ListOrdered size={16} /></Btn>
          <Btn label="Checklist" active={s.task} on={() => c().toggleTaskList().run()}><CheckSquare size={16} /></Btn>
          <Btn label="Quote" active={s.quote} on={() => c().toggleBlockquote().run()}><Quote size={16} /></Btn>
          <Btn label="Code block" active={s.code} on={() => c().toggleCodeBlock().run()}><Code size={16} /></Btn>
          <Btn label="Horizontal line" on={() => c().setHorizontalRule().run()}><Minus size={16} /></Btn>
          <span className="divider" />
          <Btn label="Link" active={s.link} on={() => void link()}><LinkIcon size={16} /></Btn>
          <Btn label="Image" on={() => void image()}><ImageIcon size={16} /></Btn>
          <Btn label="Insert table" on={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon size={16} /></Btn>
          {s.inTable && (
            <>
              <Btn label="Add row" on={() => c().addRowAfter().run()}>+row</Btn>
              <Btn label="Add column" on={() => c().addColumnAfter().run()}>+col</Btn>
              <Btn label="Delete row" on={() => c().deleteRow().run()}>−row</Btn>
              <Btn label="Delete column" on={() => c().deleteColumn().run()}>−col</Btn>
              <Btn label="Delete table" on={() => c().deleteTable().run()}>×tbl</Btn>
            </>
          )}
          <span className="divider" />
          <Btn label="Find and replace" on={() => void find()}><Search size={16} /></Btn>
        </div>
      )}
      <div className="toolbar ribbon">
        <Btn label="Print or save as PDF" on={() => window.print()}><Printer size={16} /> PDF</Btn>
        <Btn label="Download Word file" on={() => exportFile("doc")}><Download size={16} /> Word</Btn>
        <Btn label="Download HTML" on={() => exportFile("html")}><Download size={16} /> HTML</Btn>
        {message && <span className="muted" role="status">{message}</span>}
      </div>
      <EditorContent editor={editor} className="page" />
      <p className="muted counts">{s?.words ?? 0} words · {s?.chars ?? 0} characters</p>
    </div>
  );
}
