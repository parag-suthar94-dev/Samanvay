"use client";

import React, { useEffect, useRef } from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Redo2,
  RotateCcw,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";

interface Props {
  blocks: string[];
  onChange: (nextBlocks: string[]) => void;
  onResetOriginal?: () => void;
  hasEdits?: boolean;
}

function serializeEditorDomToBlocks(root: HTMLElement): string[] {
  const out: string[] = [];
  const children = Array.from(root.childNodes);
  for (const node of children) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      out.push((node as HTMLElement).outerHTML);
    } else if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || "";
      if (txt.trim()) {
        const div = document.createElement("p");
        div.style.margin = "0 0 6pt 0";
        div.textContent = txt;
        out.push(div.outerHTML);
      }
    }
  }
  return out.length > 0 ? out : ["<p>&nbsp;</p>"];
}

export default function ImportedHtmlEditor({
  blocks,
  onChange,
  onResetOriginal,
  hasEdits = false,
}: Props) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedSigRef = useRef<string>("");

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const incomingSig = blocks.join("\n<!--BLK-->\n");
    if (incomingSig === lastEmittedSigRef.current) return;
    lastEmittedSigRef.current = incomingSig;
    el.innerHTML = blocks.join("\n");
  }, [blocks]);

  const syncOut = () => {
    const el = editorRef.current;
    if (!el) return;
    const next = serializeEditorDomToBlocks(el);
    lastEmittedSigRef.current = next.join("\n<!--BLK-->\n");
    onChange(next);
  };

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
    syncOut();
  };

  return (
    <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-2xs space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div>
          <div className="text-xs font-bold text-slate-900">
            Rich Source Content Editor (Preserves Original Formatting)
          </div>
          <p className="text-[11px] text-slate-500">
            Edit wording, tables, colors, or alignments directly — your live A4
            letterhead below updates and paginates automatically.
          </p>
        </div>

        {hasEdits && onResetOriginal && (
          <button
            type="button"
            onClick={onResetOriginal}
            className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset to Uploaded Source</span>
          </button>
        )}
      </div>

      {/* Formatting Toolbar */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-50 border border-slate-200 p-1.5">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("undo");
          }}
          title="Undo"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("redo");
          }}
          title="Redo"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-200 mx-0.5" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("bold");
          }}
          title="Bold"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("italic");
          }}
          title="Italic"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("underline");
          }}
          title="Underline"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("strikeThrough");
          }}
          title="Strikethrough"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-200 mx-0.5" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("justifyLeft");
          }}
          title="Align Left"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <AlignLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("justifyCenter");
          }}
          title="Align Center"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <AlignCenter className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("justifyRight");
          }}
          title="Align Right"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <AlignRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("justifyFull");
          }}
          title="Justify"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <AlignJustify className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-200 mx-0.5" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("insertUnorderedList");
          }}
          title="Bullet List"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            exec("insertOrderedList");
          }}
          title="Numbered List"
          className="p-1.5 rounded-lg hover:bg-white text-slate-700 cursor-pointer"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-200 mx-0.5" />

        <label
          title="Text Color"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
        >
          <span>Text</span>
          <input
            type="color"
            defaultValue="#0f172a"
            onChange={(e) => exec("foreColor", e.target.value)}
            className="w-4 h-4 rounded border-0 p-0 bg-transparent cursor-pointer"
          />
        </label>

        <label
          title="Highlight Color"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
        >
          <Highlighter className="w-3.5 h-3.5 text-amber-600" />
          <input
            type="color"
            defaultValue="#fef08a"
            onChange={(e) => exec("hiliteColor", e.target.value)}
            className="w-4 h-4 rounded border-0 p-0 bg-transparent cursor-pointer"
          />
        </label>
      </div>

      {/* WYSIWYG Editable Surface */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={syncOut}
        className="min-h-[260px] max-h-[460px] overflow-y-auto rounded-xl border border-slate-300 bg-white p-4 text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
      />
    </div>
  );
}
